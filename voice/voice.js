/* ------------------------------------------------------------------------------------------
 * voice/voice.js — the agent's voice (text to speech) and the shopkeeper's mic (speech to text).
 *
 *   GT.Voice.speak(text, 'ta-IN')  -> Promise, resolves when done (or skipped)
 *   GT.Voice.listen('ta-IN')       -> Promise<{ text, confidence }>
 *   GT.Voice.stop()                -> stop talking (the shopkeeper starts speaking = barge-in)
 *   GT.Voice.canListen()           -> is there any way to hear the user in this browser?
 *
 * Speaking, in order of preference:
 *   1. Sarvam's Indian voice through our Worker, when the Worker is set up (sounds human)
 *   2. the browser's own voice for that language (free, instant), a FEMALE voice when there is one
 *      (the agent speaks as a woman: "bol rahi hoon"), slightly slower than normal. Chrome's own
 *      Google voice (e.g. "Google हिन्दी") is preferred: it reads Indian scripts reliably.
 *      Self-check: a voice that "finishes" a sentence far faster than it could be said has skipped
 *      the letters (Chrome on newer Macs: the Hindi voice Lekha says nothing in Devanagari). That
 *      voice is then left out and the sentence is said again by the next one; when no voice is
 *      left, Hindi/Marathi are said in Latin letters ("main bol rahi hoon"), which it can read.
 * Before the browser speaks, voice/speech_text.js rewrites the line for the voice: brand names in the
 * language's own script, no punctuation read out, one sentence at a time.
 *   3. a voice of a language with the same script: Marathi -> Hindi voice (both Devanagari),
 *      Assamese -> Bengali voice (the Assamese letter ৰ is swapped for র so it can be read)
 *   4. nothing — the line is still on screen, the call goes on
 * (A Mac has Hindi, Bengali, Tamil, Telugu, Kannada voices; Gujarati, Malayalam and Odia need Sarvam.)
 *
 * Listening:
 *   1. the browser's speech recognition (Chrome, Edge, Safari)
 *   2. if the browser has none or it fails: record the mic and send it to Sarvam through the Worker
 *
 * Every step has a time limit, so a stuck voice or mic can never freeze the call.
 * ------------------------------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const GT = (root.GT = root.GT || {});
  const synth = root.speechSynthesis;
  const Rec = root.SpeechRecognition || root.webkitSpeechRecognition;
  const worker = () => ((GT.config && GT.config.worker) || '').replace(/\/$/, '');

  // Same-script stand-ins when the browser has no voice / recogniser for a language.
  const SPEAK_FALLBACK = { 'mr-IN': { locale: 'hi-IN', fix: (t) => t }, 'as-IN': { locale: 'bn-IN', fix: (t) => t.replace(/ৰ/g, 'র') } };
  const LISTEN_FALLBACK = { 'as-IN': 'bn-IN' };

  let audio = null;        // the <audio> element playing a Worker voice, so stop() can cut it
  let recognizer = null;   // the running browser recogniser, so stopListening() can end it
  let recorder = null;     // the running MediaRecorder (Worker speech-to-text)

  const timeout = (ms, value) => new Promise((res) => setTimeout(() => res(value), ms));

  // ===================== speaking =====================

  // Browsers load their voice list late; wait for it once (at most 1.5 s).
  let voicesReady = null;
  function voices() {
    if (!synth) return Promise.resolve([]);
    if (!voicesReady) {
      voicesReady = synth.getVoices().length ? Promise.resolve()
        : Promise.race([new Promise((res) => synth.addEventListener('voiceschanged', res, { once: true })), timeout(1500)]);
    }
    return voicesReady.then(() => synth.getVoices());
  }

  // Voice names that are female / male on Mac, Windows (Edge), Chrome and Android.
  const FEMALE = /lekha|veena|isha|kalpana|swara|neerja|heera|aditi|raveena|piya|vani|geeta|soumya|sangeeta|shruti|pallavi|ananya|kavya|tanishaa|female|google/i;
  const MALE = /rishi|hemant|prabhat|ravi|madhur|valluvar|mohan|gagan|pradeep|bashkar|sameer|aarav|kunal|male\b/i;

  // Voices found to skip the letters (see the self-check in speakLines), by name, and per
  // language the voice that then says Hindi/Marathi in Latin letters.
  const silent = new Set();
  const latinVoice = {};
  let utterance = null;    // the sentence being spoken; kept so Chrome cannot drop it before "end"

  // Browser voices for 'ta-IN', best first: same language, female, Chrome's Google voice,
  // "natural"/online quality. Voices found silent are left out. Empty when there are none.
  async function browserVoices(locale) {
    const all = await voices();
    const norm = (l) => (l || '').replace('_', '-').toLowerCase();
    const want = norm(locale), lang = want.split('-')[0];
    const scored = [];
    for (const v of all) {
      const l = norm(v.lang);
      if (l.split('-')[0] !== lang || silent.has(v.name)) continue;
      let score = l === want ? 20 : 10;
      if (FEMALE.test(v.name) && !/\bmale\b/i.test(v.name)) score += 10;
      if (MALE.test(v.name)) score -= 10;
      if (/google/i.test(v.name) && !v.localService) score += 6;
      if (/natural|neural|online|enhanced|premium/i.test(v.name)) score += 4;
      scored.push([score, v]);
    }
    return scored.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  }
  const browserVoice = async (locale) => (await browserVoices(locale))[0] || null;

  // Line -> sentences ready for the voice (see voice/speech_text.js). Spoken one at a time:
  // that gives a natural pause, and Chrome silently stops very long utterances.
  function sentences(text, locale, opts) {
    return GT.SpeechText ? GT.SpeechText.forVoice(text, locale, opts) : [text];
  }

  // Did the voice skip the sentence? Real speech takes ~60 ms or more per letter; a voice that
  // cannot read the script "ends" in a few ms. Only letters of Indian scripts count (Latin and
  // digits are read by every voice), and only sentences long enough to judge.
  function skipped(text, ms) {
    const letters = (text.match(/[\u0900-\u0dff]/g) || []).length;
    return letters >= 4 && ms < letters * 40;
  }

  // Speak one sentence with a browser voice. Resolves on end, on error, or after a time limit
  // worked out from the length (some browsers never fire "end").
  // Resolves with how long it took (ms).
  function sayWithBrowser(text, voice) {
    const t0 = Date.now();
    return Promise.race([
      new Promise((res) => {
        const u = new SpeechSynthesisUtterance(text);
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = 0.95;            // a little slower: calmer, easier to follow on a busy shop floor
        u.onend = u.onerror = () => res(Date.now() - t0);
        utterance = u;
        synth.speak(u);
      }),
      timeout(3000 + text.length * 120, 1e9),
    ]);
  }

  /* Say a line sentence by sentence with the best browser voice for the locale, with the
   * self-check: a sentence a voice skipped is said again by the next voice, and when none is
   * left, in Latin letters by the first one (Hindi/Marathi only). Returns false when the browser
   * has no voice at all for the locale. `alive()` is false once the line was stopped/replaced. */
  async function speakLines(text, locale, alive) {
    const lang = locale.slice(0, 2);
    let cands = await browserVoices(locale);
    let latin = !cands.length && !!latinVoice[lang];       // found earlier in this visit
    if (!cands.length && !latin) return false;
    let list = sentences(text, locale, latin ? { latin: true } : undefined);
    for (let i = 0; i < list.length && alive(); i++) {
      const v = latin ? latinVoice[lang] : cands[0];
      const ms = await sayWithBrowser(list[i], v);
      if (!alive() || latin || !skipped(list[i], ms)) continue;
      silent.add(v.name);                                   // this voice cannot read this script
      cands = await browserVoices(locale);
      if (!cands.length) {
        if (lang !== 'hi' && lang !== 'mr') return true;    // nothing else can say it; the line is on screen
        latinVoice[lang] = v;                               // no voice left: Latin letters from now on
        latin = true;
        const l2 = sentences(text, locale, { latin: true });
        if (l2.length !== list.length) { list = l2; i = -1; continue; }
        list = l2;
      }
      i--;                                                  // say this sentence again
    }
    return true;
  }

  // Sarvam voice through the Worker: POST /tts {text, lang} -> {audio: base64, mime}. 8 s limit.
  async function sayWithWorker(text, locale) {
    if (!worker()) return false;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch(worker() + '/tts', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, lang: locale }), signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!r.ok) return false;
      const { audio: b64, mime } = await r.json();
      if (!b64) return false;
      audio = new Audio(`data:${mime || 'audio/mpeg'};base64,` + b64);
      await new Promise((res) => { audio.onended = audio.onerror = res; audio.play().catch(res); });
      return true;
    } catch (e) {
      return false;
    }
  }

  // Is Sarvam's voice available? Asked once from the Worker's /health (4 s limit).
  let sarvamReady = null;
  function sarvamOn() {
    if (!worker()) return Promise.resolve(false);
    if (!sarvamReady) {
      sarvamReady = Promise.race([fetch(worker() + '/health').then((r) => r.json()).then((j) => !!j.tts), timeout(4000, false)])
        .catch(() => false);
    }
    return sarvamReady;
  }

  let speakId = 0;   // a newer speak() call cancels an older one still running
  async function speak(text, locale) {
    stop();
    const id = ++speakId;
    if (!text) return { spoken: false };

    // 1. Sarvam (human-sounding Indian voice) when the Worker has it; Sarvam reads punctuation
    //    as pauses, so it gets the line as it is.
    if ((await sarvamOn()) && id === speakId && (await sayWithWorker(text, locale))) return { spoken: true, by: 'sarvam' };
    if (id !== speakId) return { spoken: false };
    const alive = () => id === speakId;     // false once stopped or replaced by a newer line
    // 2. The browser's own voice for the language.
    if (synth && (await speakLines(text, locale, alive))) return { spoken: true, by: 'browser' };
    // 3. A voice of a language with the same script (Marathi -> Hindi, Assamese -> Bengali).
    const fb = SPEAK_FALLBACK[locale];
    if (fb && synth && alive() && (await speakLines(fb.fix(text), fb.locale, alive))) return { spoken: true, by: 'browser-' + fb.locale.slice(0, 2) };
    return { spoken: false, reason: 'no voice for ' + locale };
  }

  // Stop talking now (used when the shopkeeper presses the mic, or a new line starts).
  function stop() {
    speakId++;
    if (synth) synth.cancel();
    if (audio) { audio.pause(); audio = null; }
  }

  // Which way this page will speak a language: shown on screen so testers know what to expect.
  async function voiceFor(locale) {
    if (await sarvamOn()) return 'sarvam';
    const v = await browserVoice(locale);
    if (v) return 'browser (' + v.name + ')';
    const lv = latinVoice[locale.slice(0, 2)];
    if (lv) return 'browser (' + lv.name + ', Latin letters)';
    const fb = SPEAK_FALLBACK[locale];
    if (fb && ((await browserVoice(fb.locale)) || latinVoice[fb.locale.slice(0, 2)])) return 'browser-' + fb.locale.slice(0, 2);
    return 'none';
  }

  // ===================== listening =====================

  // Browser speech recognition, one sentence. Rejects with the browser's error code.
  function listenBrowser(locale) {
    return new Promise((resolve, reject) => {
      const r = new Rec();
      recognizer = r;
      r.lang = locale;
      r.interimResults = false;
      r.maxAlternatives = 1;
      let done = false;
      const finish = (fn, v) => { if (!done) { done = true; recognizer = null; clearTimeout(t); fn(v); } };
      const t = setTimeout(() => { r.abort(); finish(reject, 'timeout'); }, 12000);   // nobody spoke
      r.onresult = (e) => {
        const best = e.results[0][0];
        // confidence 0 means the browser did not give one: leave it unknown, not "low"
        finish(resolve, { text: best.transcript, confidence: best.confidence > 0 ? best.confidence : undefined, by: 'browser' });
      };
      r.onerror = (e) => finish(reject, e.error || 'error');
      r.onend = () => finish(reject, 'no-speech');
      r.start();
    });
  }

  // Record the mic (until stopListening() or 8 s) and send it to Sarvam via the Worker.
  // POST /stt?lang=ta-IN with the audio as the body -> {text, lang}
  async function listenWorker(locale) {
    if (!worker() || !root.MediaRecorder || !navigator.mediaDevices) throw 'no-worker';
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const stopped = new Promise((res) => { recorder.onstop = res; });
    recorder.start();
    const t = setTimeout(() => recorder && recorder.state === 'recording' && recorder.stop(), 8000);
    await stopped;
    clearTimeout(t);
    stream.getTracks().forEach((tr) => tr.stop());
    recorder = null;
    const blob = new Blob(chunks, { type: chunks[0] ? chunks[0].type : 'audio/webm' });
    const r = await Promise.race([
      fetch(worker() + '/stt?lang=' + encodeURIComponent(locale), { method: 'POST', headers: { 'content-type': blob.type }, body: blob }),
      timeout(10000, null),
    ]);
    if (!r || !r.ok) throw 'stt-failed';
    const j = await r.json();
    return { text: j.text || '', confidence: j.confidence > 0 ? j.confidence : undefined, by: 'sarvam' };
  }

  /* Hear one sentence. Tries the browser in the call language, then a close language
   * (Assamese -> Bengali), then the Worker. "Nobody spoke" is not retried. */
  async function listen(locale) {
    stop();   // barge-in: the agent stops talking when the shopkeeper starts
    if (Rec) {
      try {
        return await listenBrowser(locale);
      } catch (err) {
        if (err === 'no-speech' || err === 'timeout' || err === 'aborted') throw err;
        if (err === 'language-not-supported' && LISTEN_FALLBACK[locale]) {
          try { return await listenBrowser(LISTEN_FALLBACK[locale]); } catch (e) { /* fall through to the Worker */ }
        }
        if (err === 'not-allowed') throw err;   // mic blocked: the user must allow it
      }
    }
    return listenWorker(locale);
  }

  // End listening early (second press on the mic button).
  function stopListening() {
    if (recognizer) recognizer.stop();
    if (recorder && recorder.state === 'recording') recorder.stop();
  }

  const canListen = () => !!Rec || (!!worker() && !!root.MediaRecorder);

  GT.Voice = { speak, stop, listen, stopListening, canListen, voiceFor };
})(typeof self !== 'undefined' ? self : this);
