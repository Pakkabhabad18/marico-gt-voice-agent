/* config.js — the one setting the live page needs.
 *
 * worker: address of our Cloudflare Worker (worker/worker.js). It holds the API keys and gives the
 * page three things: /llm (AI understanding), /tts (Sarvam voice), /stt (Sarvam speech-to-text).
 * This address is not a secret — the keys stay inside the Worker and never reach the browser.
 * Leave it empty and the page still works fully: rules for understanding, the browser's own
 * voice and speech recognition. */
window.GT = window.GT || {};
window.GT.config = {
  worker: '',
};
