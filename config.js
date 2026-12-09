/* config.js — the one setting the live page needs.
 *
 * worker: address of our Cloudflare Worker (worker/worker.js). It holds the API keys and gives the
 * page: /llm (AI understanding), /tts (Sarvam voice), /tts-stream (Gemini voice, the backup),
 * /stt (Sarvam speech-to-text). Only https://pakkabhabad18.github.io may use it (ALLOWED_ORIGINS).
 * This address is not a secret — the keys stay inside the Worker and never reach the browser.
 * Leave it empty and the page still works fully: rules for understanding, the browser's own
 * voice and speech recognition. */
window.GT = window.GT || {};
window.GT.config = {
  worker: 'https://gt-voice-agent.pakkabhabad18.workers.dev',
};
