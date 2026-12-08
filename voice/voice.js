/* ------------------------------------------------------------------------------------------
 * voice/voice.js — the agent's voice (text to speech) and the shopkeeper's mic (speech to text).
 *
 *   GT.Voice.speak(text, 'ta-IN')  -> Promise, resolves when done (or skipped)
 *   GT.Voice.listen('ta-IN')       -> Promise<{ text, confidence }>
 *   GT.Voice.stop()                -> stop talking (the shopkeeper starts speaking = barge-in)
 *   GT.Voice.canListen()           -> is there any way to hear the user in this browser?
 *
 * Speaking, in order of preference:
 *   1. the browser's own voice for that language (free, instant; Chrome has most Indian languages)
 *   2. Sarvam's Indian voices through our Worker (for languages the browser has no voice for, e.g. Odia)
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

  // Best browser voice for 'ta-IN': exact match first, then any voice of that language ('ta-…').
  async function browserVoice(locale) {
    const all = await voices();
    const norm = (l) => (l || '').replace('_', '-').toLowerCase();
    const want = norm(locale), lang = want.split('-')[0];
    return all.find((v) => norm(v.lang) === want) || all.find((v) => norm(v.lang).split('-')[0] === lang) || null;
  }

  // Long lines are spoken sentence by sentence: Chrome silently stops very long utterances.
  function sentences(text) {
    return text.match(/[^.?!।॥]+[.?!।॥]?/g)?.map((s) => s.trim()).filter(Boolean) || [text];
  }

  // Speak one sentence with a browser voice. Resolves on end, on error, or after a time limit
  // worked out from the length (some browsers never fire "end").
  function sayWithBrowser(text, voice) {
    return Promise.race([
      new Promise((res) => {
        const u = new SpeechSynthesisUtterance(text);
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = 1;
        u.onend = u.onerror = () => res(true);
        synth.speak(u);
      }),
      timeout(3000 + text.length * 120, true),
    ]);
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

  let speakId = 0;   // a newer speak() call cancels an older one still running
  async function speak(text, locale) {
    stop();
    const id = ++speakId;
    if (!text) return { spoken: false };

    const v = synth && (await browserVoice(locale));
    if (v) {
      for (const s of sentences(text)) {
        if (id !== speakId) break;          // stopped or replaced
        await sayWithBrowser(s, v);
      }
      return { spoken: true, by: 'browser' };
    }
    if (await sayWithWorker(text, locale)) return { spoken: true, by: 'sarvam' };
    const fb = SPEAK_FALLBACK[locale];
    const fv = fb && synth && (await browserVoice(fb.locale));
    if (fv) {
      for (const s of sentences(fb.fix(text))) { if (id !== speakId) break; await sayWithBrowser(s, fv); }
      return { spoken: true, by: 'browser-' + fb.locale.slice(0, 2) };
    }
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
    if (await browserVoice(locale)) return 'browser';
    if (worker()) return 'sarvam';
    const fb = SPEAK_FALLBACK[locale];
    if (fb && (await browserVoice(fb.locale))) return 'browser-' + fb.locale.slice(0, 2);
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
