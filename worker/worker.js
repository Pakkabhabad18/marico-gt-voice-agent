/* ------------------------------------------------------------------------------------------
 * worker/worker.js — our small server on Cloudflare Workers (free plan).
 *
 * Why it exists: the page is public on GitHub Pages, so it must never contain an API key.
 * The keys are stored in Cloudflare as secrets; the page calls this Worker, the Worker adds the
 * key and calls the AI / voice service, and only the result goes back to the page.
 *
 * Routes:
 *   GET  /health  -> {llm, tts, stt}: which services have a key (true/false, never the key)
 *   POST /llm     {system, user}  -> {content, provider, ms}
 *                 Sarvam sarvam-105b with thinking off (fast, all 10 languages); Gemini if Sarvam fails
 *   POST /tts     {text, lang}    -> {audio (base64 mp3), mime}     Sarvam Bulbul voice
 *   POST /stt?lang=hi-IN  (raw audio in the body) -> {text, lang}  Sarvam Saaras speech-to-text
 *
 * Secrets / settings (Cloudflare dashboard -> the Worker -> Settings -> Variables and Secrets):
 *   SARVAM_API_KEY   (secret)   needed for /llm, /tts, /stt
 *   GEMINI_API_KEY   (secret)   optional backup for /llm
 *   ALLOWED_ORIGINS  (text)     who may call us, e.g. "https://<user>.github.io,http://localhost:8765"
 *   GEMINI_MODEL, TTS_SPEAKER   (text, optional) to change the model / voice without editing code
 *
 * Protection: only allowed websites can call it, request sizes are capped, every outside call has a
 * time limit, and errors never echo the key or the provider's raw message.
 * ------------------------------------------------------------------------------------------ */

const SARVAM = 'https://api.sarvam.ai';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';

// Sarvam's voice has no Assamese; Odia is "od-IN" on their side.
const TTS_LANGS = { 'bn-IN': 1, 'en-IN': 1, 'gu-IN': 1, 'hi-IN': 1, 'kn-IN': 1, 'ml-IN': 1, 'mr-IN': 1, 'od-IN': 1, 'pa-IN': 1, 'ta-IN': 1, 'te-IN': 1 };
const toSarvamLang = (l) => (l === 'or-IN' ? 'od-IN' : l);

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const okOrigin = allowed.includes(origin);
    const cors = okOrigin ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' } : {};
    const json = (obj, status) => new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json', ...cors } });

    if (req.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
    const path = new URL(req.url).pathname;
    if (path === '/health') return json({ ok: true, llm: !!(env.SARVAM_API_KEY || env.GEMINI_API_KEY), tts: !!env.SARVAM_API_KEY, stt: !!env.SARVAM_API_KEY });
    if (!okOrigin) return json({ error: 'origin not allowed' }, 403);   // stops other websites spending our credit

    try {
      if (path === '/llm' && req.method === 'POST') return json(await llm(await req.json(), env));
      if (path === '/tts' && req.method === 'POST') return json(await tts(await req.json(), env));
      if (path === '/stt' && req.method === 'POST') return json(await stt(req, env));
      return json({ error: 'not found' }, 404);
    } catch (e) {
      // Short, safe message only (no keys, no provider details).
      return json({ error: e && e.public ? e.message : 'service unavailable' }, (e && e.status) || 502);
    }
  },
};

function fail(message, status) { const e = new Error(message); e.public = true; e.status = status; return e; }

async function withLimit(url, opts, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); } finally { clearTimeout(t); }
}

// ---------- /llm : Sarvam first, Gemini as backup ----------
async function llm(body, env) {
  const system = String(body.system || ''), user = String(body.user || '');
  // Understanding wants steady answers (0.2); re-saying a line naturally wants a little variety (up to 0.8).
  const temperature = Math.min(0.8, Math.max(0, Number(body.temperature) || 0.2));
  if (!user || system.length + user.length > 12000) throw fail('bad request', 400);
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  const t0 = Date.now();

  if (env.SARVAM_API_KEY) {
    try {
      const r = await withLimit(SARVAM + '/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'api-subscription-key': env.SARVAM_API_KEY },
        // reasoning_effort null = thinking off: about 1 s instead of several
        body: JSON.stringify({ model: 'sarvam-105b', messages, temperature, max_tokens: 400, reasoning_effort: null }),
      }, 6000);
      if (r.ok) {
        const j = await r.json();
        const content = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (content) return { content, provider: 'sarvam', ms: Date.now() - t0 };
      }
    } catch (e) { /* timed out or failed: try Gemini */ }
  }
  if (env.GEMINI_API_KEY) {
    const r = await withLimit(GEMINI, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.GEMINI_API_KEY },
      body: JSON.stringify({ model: env.GEMINI_MODEL || 'gemini-3.1-flash-lite', messages, temperature }),
    }, 9000);
    if (r.ok) {
      const j = await r.json();
      const content = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (content) return { content, provider: 'gemini', ms: Date.now() - t0 };
    }
  }
  throw fail('ai unavailable', 503);
}

// ---------- /tts : Sarvam Bulbul ----------
async function tts(body, env) {
  if (!env.SARVAM_API_KEY) throw fail('no voice key', 503);
  const text = String(body.text || '').slice(0, 1000);
  const lang = toSarvamLang(String(body.lang || ''));
  if (!text) throw fail('bad request', 400);
  if (!TTS_LANGS[lang]) throw fail('language not supported', 422);   // e.g. Assamese: the page uses its own fallback
  const r = await withLimit(SARVAM + '/text-to-speech', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'api-subscription-key': env.SARVAM_API_KEY },
    body: JSON.stringify({ text, language_code: lang, model: 'bulbul:v3', speaker: env.TTS_SPEAKER || 'priya', output_audio_codec: 'mp3', speech_sample_rate: 22050 }),
  }, 8000);
  if (!r.ok) throw fail('voice failed', 502);
  const j = await r.json();
  return { audio: (j.audios || []).join(''), mime: 'audio/mpeg' };
}

// ---------- /stt : Sarvam Saaras ----------
async function stt(req, env) {
  if (!env.SARVAM_API_KEY) throw fail('no speech key', 503);
  const lang = toSarvamLang(new URL(req.url).searchParams.get('lang') || 'unknown');
  const audio = await req.arrayBuffer();
  if (!audio.byteLength || audio.byteLength > 2_000_000) throw fail('bad audio', 400);   // ~ under 30 s
  const type = req.headers.get('content-type') || 'audio/webm';
  const form = new FormData();
  form.append('file', new Blob([audio], { type }), 'speech.' + (type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'webm'));
  form.append('model', 'saaras:v3');
  form.append('language_code', lang);
  const r = await withLimit(SARVAM + '/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': env.SARVAM_API_KEY }, body: form }, 10000);
  if (!r.ok) throw fail('speech failed', 502);
  const j = await r.json();
  return { text: j.transcript || '', lang: j.language_code || null };
}
