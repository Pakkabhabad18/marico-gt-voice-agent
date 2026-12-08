# Worker setup (free Cloudflare account, about 10 minutes)

The Worker keeps the API keys off the public page. The page works without it (rules + browser voice);
with it you also get LLM mode, Sarvam voices for every language, and Sarvam speech-to-text.

1. Sign up at https://dash.cloudflare.com (free plan is enough).
2. **Workers & Pages → Create → Create Worker** → name it `gt-voice-agent` → **Deploy**.
3. **Edit code** → delete the sample → paste all of `worker/worker.js` → **Deploy**.
4. **Settings → Variables and Secrets → Add**:
   - `SARVAM_API_KEY` — type **Secret**
   - `GEMINI_API_KEY` — type **Secret** (optional backup)
   - `ALLOWED_ORIGINS` — type Text, e.g. `https://<your-github-user>.github.io,http://localhost:8765`
5. Open `https://gt-voice-agent.<your-subdomain>.workers.dev/health` — it should show
   `{"ok":true,"llm":true,"tts":true,"stt":true}` (true/false only; keys are never shown).
6. Put that address in `config.js` → `worker: 'https://gt-voice-agent.<your-subdomain>.workers.dev'`.

Optional text variables: `GEMINI_MODEL` (default `gemini-3.1-flash-lite`), `TTS_SPEAKER` (default `priya`).

Cost control: only sites in `ALLOWED_ORIGINS` can use it, inputs are size-capped, and Sarvam
stops at the credit you top up (no surprise bills). Rotate the keys after the challenge.
