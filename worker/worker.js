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
 *   POST /tts     {text, lang}    -> {audio (base64 mp3), mime, provider}   Sarvam Bulbul voice
 *   POST /tts-stream {text, lang} -> Gemini voice as a stream of audio pieces (server-sent events);
 *                 the page uses it when Sarvam cannot speak (credit used up, failing, over the cap)
 *   POST /stt?lang=hi-IN  (raw audio in the body) -> {text, lang}  Sarvam Saaras speech-to-text
 *
 * Never stuck on one paid service:
 *   - Sarvam answering "no credit / too many requests" (402, 403, 429) is skipped for 10 minutes, and
 *     /health says so, so the page goes straight to the next voice instead of waiting each time.
 *   - TTS_DAILY_CHARS (default 150000) caps the Sarvam characters a day, so a demo or a stranger
 *     cannot use up the credit. Counted per Worker instance (plus a KV store named USAGE if bound).
 *   - Each Sarvam voice line is cached by its text and language (Cloudflare cache, 7 days): a line
 *     said again costs nothing.
 *
 * Secrets / settings (Cloudflare dashboard -> the Worker -> Settings -> Variables and Secrets):
 *   SARVAM_API_KEY   (secret)   needed for /llm, /tts, /stt
 *   GEMINI_API_KEY   (secret)   optional backup for /llm
 *   ALLOWED_ORIGINS  (text)     who may call us, e.g. "https://<user>.github.io,http://localhost:8765"
 *   GEMINI_MODEL, GEMINI_TTS_MODEL, GEMINI_VOICE, TTS_SPEAKER, TTS_DAILY_CHARS
 *                    (text, optional) to change the models / voices / cap without editing code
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
    if (path === '/health') {
      const sarvamTts = !!env.SARVAM_API_KEY && !blocked('tts') && (await charsLeft(env)) > 0;
      return json({ ok: true, llm: !!(env.SARVAM_API_KEY || env.GEMINI_API_KEY), tts: sarvamTts, tts2: !!env.GEMINI_API_KEY, stt: !!env.SARVAM_API_KEY });
    }
    if (!okOrigin) return json({ error: 'origin not allowed' }, 403);   // stops other websites spending our credit

    try {
      if (path === '/llm' && req.method === 'POST') return json(await llm(await req.json(), env));
      if (path === '/tts' && req.method === 'POST') return json(await tts(await req.json(), env));
      if (path === '/tts-stream' && req.method === 'POST') return await ttsStream(await req.json(), env, cors);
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

// ---------- staying away from a paid service that has run out ----------
// Sarvam says 402 / 403 / 429 when the credit is used up or we call too often: skip it for 10 minutes.
const blockedUntil = { tts: 0, llm: 0 };
const blocked = (what) => Date.now() < blockedUntil[what];
function noteFailure(what, status) { if (status === 402 || status === 403 || status === 429) blockedUntil[what] = Date.now() + 10 * 60 * 1000; }

// Daily cap on Sarvam voice characters (TTS_DAILY_CHARS). In memory per Worker instance, and in the
// KV store USAGE when one is bound (then the count is shared by all instances).
const usage = { day: '', chars: 0 };
const today = () => new Date().toISOString().slice(0, 10);
async function charsLeft(env) {
  const cap = Number(env.TTS_DAILY_CHARS) || 150000;
  if (usage.day !== today()) { usage.day = today(); usage.chars = 0; }
  let used = usage.chars;
  if (env.USAGE) used = Math.max(used, Number(await env.USAGE.get('tts:' + today())) || 0);
  return cap - used;
}
async function countChars(env, n) {
  usage.chars += n;
  if (env.USAGE) await env.USAGE.put('tts:' + today(), String(usage.chars), { expirationTtl: 2 * 86400 });
}

// ---------- /llm : Sarvam first, Gemini as backup ----------
async function llm(body, env) {
  const system = String(body.system || ''), user = String(body.user || '');
  // Understanding wants steady answers (0.2); re-saying a line naturally wants a little variety (up to 0.8).
  const temperature = Math.min(0.8, Math.max(0, Number(body.temperature) || 0.2));
  if (!user || system.length + user.length > 12000) throw fail('bad request', 400);
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  const t0 = Date.now();

  if (env.SARVAM_API_KEY && !blocked('llm')) {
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
      } else noteFailure('llm', r.status);
    } catch (e) { /* timed out or failed: try Gemini */ }
  }
  if (env.GEMINI_API_KEY) {
    const r = await withLimit(GEMINI, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.GEMINI_API_KEY },
      body: JSON.stringify({ model: env.GEMINI_MODEL || 'gemini-flash-lite-latest', messages, temperature }),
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
  const speaker = env.TTS_SPEAKER || 'priya';

  // Said before? Then it is in the cache and costs nothing.
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request('https://tts.cache/' + (await sha(speaker + '|' + lang + '|' + text)));
  if (cache) { const hit = await cache.match(key); if (hit) return Object.assign(await hit.json(), { cached: true }); }

  if (blocked('tts')) throw fail('voice credit unavailable', 503);
  if ((await charsLeft(env)) < text.length) throw fail('daily voice limit reached', 503);
  const r = await withLimit(SARVAM + '/text-to-speech', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'api-subscription-key': env.SARVAM_API_KEY },
    body: JSON.stringify({ text, language_code: lang, model: 'bulbul:v3', speaker, output_audio_codec: 'mp3', speech_sample_rate: 22050 }),
  }, 8000);
  if (!r.ok) { noteFailure('tts', r.status); throw fail('voice failed', 502); }
  const j = await r.json();
  await countChars(env, text.length);
  const out = { audio: (j.audios || []).join(''), mime: 'audio/mpeg', provider: 'sarvam' };
  if (cache && out.audio) await cache.put(key, new Response(JSON.stringify(out), { headers: { 'cache-control': 'max-age=604800' } }));
  return out;
}

// ---------- /tts-stream : Gemini voice, streamed ----------
// The page's second voice. Google sends the speech in small pieces (raw 16-bit audio, 24 kHz) as
// server-sent events; we pass the stream straight through so the page can start playing after
// about a second instead of waiting for the whole line.
async function ttsStream(body, env, cors) {
  if (!env.GEMINI_API_KEY) throw fail('no voice key', 503);
  const text = String(body.text || '').slice(0, 1000);
  if (!text) throw fail('bad request', 400);
  const model = env.GEMINI_TTS_MODEL || 'gemini-3.1-flash-tts-preview';
  const r = await withLimit(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ parts: [{ text }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: env.GEMINI_VOICE || 'Kore' } } } },
    }),
  }, 8000);
  if (!r.ok || !r.body) throw fail('voice failed', 502);
  return new Response(r.body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', ...cors } });
}

async function sha(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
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
