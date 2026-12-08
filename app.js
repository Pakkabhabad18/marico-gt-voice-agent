/* ------------------------------------------------------------------------------------------
 * app.js — connects the call screen (index.html) to the engine.
 *
 * What happens on the screen:
 *   1. Call list: the planner scores all 100 shops; the most overdue / most valuable come first.
 *      Do-not-call shops stay at the bottom and cannot be called.
 *   2. Pre-call card: for the selected shop, WHY we call and WHAT we will pitch (from the planner).
 *   3. The call: a Conversation (engine/dialogue.js) produces each agent line. The tester plays
 *      the shopkeeper by typing, tapping a sample reply, or speaking into the mic.
 *   4. Right side: the order as the tools built it, every tool call with its result, and the
 *      final summary that would go to the order system.
 *
 * Modes (top right):
 *   Rules — word lists only. Always works, no internet or keys needed.
 *   LLM   — the AI model (through our Cloudflare Worker) reads each sentence.
 *   Auto  — rules first; the AI is asked only when the rules could not understand the sentence.
 * In every mode the numbers (price, stock, quantity limits) come from the data and the tools,
 * never from the AI. If the AI is down or slow, the call carries on with the rules.
 *
 * Voice (GT.Voice) and the AI (GT.LLM) are separate files. This screen uses them only if they are
 * loaded and working, so typing always works even with no microphone and no AI.
 * ------------------------------------------------------------------------------------------ */
(function () {
  'use strict';
  const GT = window.GT;
  const $ = (id) => document.getElementById(id);

  // ---------- engine set-up (all in the browser, no server) ----------
  const LANGS = ['en', 'hi', 'ta', 'te', 'kn', 'ml', 'mr', 'gu', 'bn', 'or', 'as'];
  const packs = {};
  LANGS.forEach((c) => { if (GT.lang[c]) packs[c] = GT.lang[c]; });
  const catalog = new GT.Catalog(window.MARICO_DATA);
  const planner = new GT.Planner(catalog);
  const LANG_CODE = GT.Conversation.LANG_CODE;

  // ---------- screen state ----------
  const S = {
    list: planner.callList(),  // every shop's plan, best first
    selected: null,            // Retailer_ID on the pre-call card
    call: null,                // the running Conversation
    mode: 'auto',
    busy: false,               // true while waiting for a reply (stops double sends)
  };

  /* Sample replies, so a tester who cannot type a script can still run a full call.
   * Hinglish / English ones work in every call (all languages are understood everywhere).
   * Each language also gets a few lines in its own script. */
  const SAMPLES_COMMON = [
    'Haan ji, bol raha hoon', 'Haan, jo bola wahi bhej do', 'Parachute 500 ml 20 piece bhej do',
    'Kitne ka hai?', 'Stock hai kya?', 'Bas itna hi', 'Haan, confirm karo', 'Busy hoon, shaam ko call karo',
    'Abhi stock bhara hai', 'Hindi mein baat karo', 'Speak in English',
  ];
  const SAMPLES_NATIVE = {
    hi: ['हाँ जी', 'पैराशूट 500 एमएल दस पीस भेज दो, बस', 'नहीं', 'हाँ', 'अभी व्यस्त हूँ, शाम को कॉल करो'],
    ta: ['ஆமா சொல்லுங்க', 'பாராசூட் 500 எம்எல் பத்து பீஸ் அனுப்புங்க, அவ்வளவு தான்', 'வேண்டாம்', 'சரி', 'இப்போ பிஸி, மாலை கூப்பிடுங்க'],
    te: ['అవును చెప్పండి', 'పారాచూట్ 500 ఎంఎల్ పది పీస్ పంపండి, అంతే', 'వద్దు', 'సరే', 'ఇప్పుడు బిజీ, సాయంత్రం కాల్ చేయండి'],
    kn: ['ಹೌದು ಹೇಳಿ', 'ಪ್ಯಾರಾಚೂಟ್ 500 ಎಂಎಲ್ ಹತ್ತು ಪೀಸ್ ಕಳಿಸಿ, ಅಷ್ಟೇ', 'ಬೇಡ', 'ಸರಿ', 'ಈಗ ಬಿಸಿ, ಸಂಜೆ ಕಾಲ್ ಮಾಡಿ'],
    ml: ['അതെ പറഞ്ഞോളൂ', 'പാരച്യൂട്ട് 500 എംഎൽ പത്ത് പീസ് അയയ്ക്കൂ, മതി', 'വേണ്ട', 'ശരി', 'ഇപ്പോൾ ബിസി, വൈകുന്നേരം വിളിക്കൂ'],
    mr: ['होय बोला', 'पॅराशूट 500 एमएल दहा पीस पाठवा, एवढंच', 'नको', 'ठीक आहे', 'आता बिझी आहे, संध्याकाळी फोन करा'],
    gu: ['હા બોલો', 'પેરાશૂટ 500 એમએલ દસ પીસ મોકલી દો, બસ', 'ના', 'હા', 'હમણાં બીઝી છું, સાંજે ફોન કરજો'],
    bn: ['হ্যাঁ বলুন', 'প্যারাসুট 500 এমএল দশ পিস পাঠিয়ে দিন, ব্যাস', 'না', 'হ্যাঁ', 'এখন ব্যস্ত, সন্ধ্যায় ফোন করুন'],
    or: ['ହଁ କୁହନ୍ତୁ', 'ପାରାସୁଟ୍ 500 ଏମଏଲ ଦଶ ପିସ୍ ପଠାନ୍ତୁ, ଏତିକି', 'ନାହିଁ', 'ହଁ', 'ଏବେ ବ୍ୟସ୍ତ, ସନ୍ଧ୍ୟାରେ ଫୋନ୍ କରନ୍ତୁ'],
    as: ['হয় কওক', 'পেৰাচুট 500 এমএল দহটা পিচ পঠিয়াই দিয়ক, ইমানেই', 'নালাগে', 'হয়', 'এতিয়া ব্যস্ত, সন্ধিয়া ফোন কৰক'],
  };

  // Small helper: make an element with a class and text (text is never parsed as HTML).
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ================= 1. call list =================
  function renderList() {
    const q = $('search').value.trim().toLowerCase();
    const ol = $('callList');
    ol.textContent = '';
    S.list.forEach((p, i) => {
      const r = p.retailer;
      const hay = `${r.Retailer_Name} ${r.City} ${r.Preferred_Language} ${r.Retailer_ID}`.toLowerCase();
      if (q && !hay.includes(q)) return;
      const li = el('li', (p.skip ? 'skip ' : '') + (r.Retailer_ID === S.selected ? 'sel' : ''));
      li.append(el('span', 'name', `${i + 1}. ${r.Retailer_Name}`));
      li.append(p.skip ? el('span', 'tag bad', 'Do not call') : el('span', 'score', String(p.score)));
      li.append(el('span', 'meta', `${r.Retailer_ID} · ${r.City} · ${r.Preferred_Language} · ${r.Outlet_Type}`));
      li.onclick = () => { if (!callRunning()) select(r.Retailer_ID); };
      ol.append(li);
    });
  }

  // ================= 2. pre-call card =================
  function select(rid) {
    S.selected = rid;
    const p = planner.plan(rid), r = p.retailer;
    const box = $('precall');
    box.textContent = '';
    box.append(el('h3', null, r.Retailer_Name));
    box.append(el('div', 'facts',
      `${r.City}, ${r.State} · ${r.Outlet_Type} · ${r.Retailer_Segment} segment · distributor ${p.distributor} · ` +
      `best time ${r.Preferred_Calling_Window} · usual order Rs ${r.Typical_Order_Value_INR}`));
    const ul = el('ul');
    if (p.skip) ul.append(el('li', null, `Not calling: ${p.skip}`));
    p.reasons.forEach((t) => ul.append(el('li', null, t)));
    box.append(ul);

    // Language: the shop's preferred one by default; the tester can pick another before the call.
    $('langSelect').value = LANG_CODE[r.Preferred_Language] || 'en';
    $('startBtn').disabled = !!p.skip;
    renderList();
  }

  // ================= 3. the call =================
  const callRunning = () => S.call && !S.call.ended;

  function startCall() {
    if (!S.selected || callRunning()) return;
    S.call = new GT.Conversation({ catalog, planner, retailerId: S.selected, packs, common: GT.common, lang: $('langSelect').value });
    $('transcript').textContent = '';
    $('toolLog').textContent = '';
    $('summary').textContent = 'The summary appears when the call ends.';
    $('summaryBox').open = false;
    setInCall(true);
    showAgent(S.call.start());
    renderSamples();
    $('input').focus();
  }

  function hangUp() {
    if (!callRunning()) return;
    S.call.tools.end_call('hung_up');
    S.call.ended = true;
    addNote('Call ended by the tester.');
    finishCall();
  }

  /* The tester's reply. Decide who understands it (rules or AI), get the agent's reply, show it. */
  async function send(text, confidence) {
    text = (text || '').trim();
    if (!text || !callRunning() || S.busy) return;
    S.busy = true;
    $('input').value = '';
    addMsg('retailer', text, null, S.listening ? `Shopkeeper · heard by mic${confidence ? ' (' + Math.round(confidence * 100) + '% sure)' : ''}` : null);
    try {
      showAgent(await reply(text, confidence));
    } catch (e) {
      // Should never happen; if it does, the call still has to carry on.
      console.error(e);
      showAgent(S.call.respond(text));
    } finally {
      S.busy = false;
      if (S.call.ended) finishCall();
    }
  }

  /* Rules / LLM / Auto. The AI only turns the sentence into the same "parsed turn" the rules make;
   * the dialogue engine and the tools still decide everything. Any AI failure falls back to rules. */
  async function reply(text, confidence) {
    const call = S.call;
    const aiReady = GT.LLM && GT.LLM.ready();
    if (S.mode === 'rules' || !aiReady) { S.lastAI = null; return call.respond(text, { confidence }); }

    S.lastAI = null;
    const rules = call.understand(text);
    if (S.mode === 'auto' && !call.isUnclear(rules)) return call.respond(text, { confidence });   // rules were sure

    // If the AI is slow, say a short filler ("one second") so the line is not silent.
    const filler = setTimeout(() => {
      const pack = packs[call.lang] || packs.en;
      addNote(`Agent: "${pack.say.filler()}" (AI is thinking)`);
      if ($('speakToggle').checked && GT.Voice) GT.Voice.speak(pack.say.filler(), pack.locale).catch(() => {});
    }, 1200);
    const ai = await GT.LLM.understand(text, call).catch(() => null);  // null = AI down, slow or unsure
    clearTimeout(filler);
    if (!ai) { S.lastAI = 'AI unavailable, rules used'; return call.respond(text, { confidence }); }
    S.lastAI = `AI (${ai.provider}, ${ai.ms} ms)`;
    return call.respond(text, { parsed: ai.parsed, freeAnswer: ai.freeAnswer, confidence });
  }

  // ---------- showing turns ----------
  function addMsg(who, text, en, sub) {
    const box = $('transcript');
    const m = el('div', 'msg ' + who);
    if (sub) m.append(el('div', 'who', sub));
    m.append(el('div', null, text));
    if (en && en !== text) m.append(el('div', 'en', en));   // English meaning under non-English lines
    box.append(m);
    box.scrollTop = box.scrollHeight;
  }
  const addNote = (t) => addMsg('note', t);

  function showAgent(turn) {
    const pack = packs[turn.lang] || packs.en;
    const how = S.lastAI || (S.call.transcript.length > 1 ? 'rules' : '');   // who understood the shopkeeper's line
    addMsg('agent', turn.text, turn.en, `Agent · ${pack.name}${how ? ' · understood by ' + how : ''}`);
    renderOrder(turn);
    renderTools(turn.tools);
    if (turn.lang !== S.lastLang) { S.lastLang = turn.lang; renderSamples(); showVoice(pack); }
    if ($('speakToggle').checked && GT.Voice) GT.Voice.speak(turn.text, pack.locale).catch(() => {});
  }

  /* "Speaking: தமிழ் · browser voice" — tells the tester how this language will sound here
   * (a browser may lack some languages; then Sarvam, a same-script voice, or text only). */
  async function showVoice(pack) {
    const label = `Speaking: ${pack.native || pack.name}`;
    $('langNow').textContent = label;
    if (!GT.Voice) return;
    const how = await GT.Voice.voiceFor(pack.locale);
    const words = { browser: 'browser voice', sarvam: 'Sarvam voice', 'browser-bn': 'Bengali voice (same script)', 'browser-hi': 'Hindi voice (same script)', none: 'no voice in this browser — text only' };
    $('langNow').textContent = `${label} · ${words[how]}`;
  }

  function renderOrder(turn) {
    const body = $('orderBody');
    body.textContent = '';
    turn.cart.forEach((l) => {
      const tr = el('tr');
      tr.append(el('td', null, l.name), el('td', 'n', String(l.qty)), el('td', 'n', String(l.amount)));
      body.append(tr);
    });
    if (!turn.cart.length) { const tr = el('tr'); tr.append(el('td', null, 'Nothing yet'), el('td'), el('td')); body.append(tr); }
    $('orderTotal').textContent = String(turn.total);

    // Status pill: what stage the order is at, read from the tool state.
    const st = S.call.tools.state, pill = $('orderState');
    if (st.order) { pill.textContent = `confirmed ${st.order.order_id}`; pill.className = 'pill good'; }
    else if (st.readBackVersion === st.version && st.cart.length) { pill.textContent = 'read back, waiting for yes'; pill.className = 'pill warn'; }
    else if (st.cart.length) { pill.textContent = 'building'; pill.className = 'pill'; }
    else { pill.textContent = S.call.ended ? 'no order' : 'empty'; pill.className = 'pill'; }
  }

  /* One line per tool call, e.g. "set_line P001 x 20 -> ok" or "set_line P003 x 90 -> over_stock (60 left)". */
  function renderTools(list) {
    const ol = $('toolLog');
    list.forEach((t) => {
      const r = t.result || {};
      const args = Object.entries(t.args || {}).map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' ');
      let out = r.ok === false ? r.error + (r.available != null ? ` (${r.available} left)` : '') : 'ok';
      if (r.order_id) out = `${r.duplicate ? 'already placed ' : ''}${r.order_id}`;
      if (r.outcome) out = r.outcome;
      const li = el('li', r.ok === false ? 'fail' : 'ok', `${t.tool} ${args} → ${out}`);
      ol.append(li);
    });
    ol.parentElement.scrollTop = ol.parentElement.scrollHeight;
  }

  function finishCall() {
    setInCall(false);
    const sum = S.call.summary();
    $('summary').textContent = JSON.stringify(sum, null, 2);
    $('summaryBox').open = true;
    addNote(`Call finished — outcome: ${sum.outcome}`);
    renderOrder({ cart: S.call.tools.lines(), total: S.call.tools.total() });
  }

  function setInCall(on) {
    $('startBtn').disabled = on;
    $('endBtn').disabled = !on;
    $('input').disabled = !on;
    $('sendBtn').disabled = !on;
    $('langSelect').disabled = on;
    $('precall').classList.toggle('small', on);   // shrink the pre-call card while talking
    $('micBtn').disabled = !on || !(GT.Voice && GT.Voice.canListen());
    if (!on) { $('samples').textContent = ''; if (GT.Voice) GT.Voice.stopListening(); }
  }

  function renderSamples() {
    const box = $('samples');
    box.textContent = '';
    if (!callRunning()) return;
    const list = (SAMPLES_NATIVE[S.call.lang] || []).concat(SAMPLES_COMMON);
    list.forEach((t) => {
      const b = el('button', null, t);
      b.type = 'button';
      b.onclick = () => send(t);
      box.append(b);
    });
  }

  // ---------- microphone (only if voice/voice.js is loaded and the browser supports it) ----------
  // First press: listen (the agent stops talking). Second press while listening: stop and use what was heard.
  async function listen() {
    if (!callRunning() || !GT.Voice) return;
    const btn = $('micBtn');
    if (S.listening) { GT.Voice.stopListening(); return; }
    S.listening = true;
    btn.classList.add('on');
    try {
      const heard = await GT.Voice.listen((packs[S.call.lang] || packs.en).locale);
      // The confidence goes to the engine: if the mic was unsure, the agent repeats back what it heard.
      if (heard && heard.text) await send(heard.text, heard.confidence);
    } catch (e) {
      const why = {
        'not-allowed': 'The microphone is blocked — allow it in the browser (address bar) or type instead.',
        'no-speech': 'Did not hear anything — press the mic and speak, or type.',
        timeout: 'Did not hear anything — press the mic and speak, or type.',
        aborted: null,
      };
      const msg = e in why ? why[e] : 'Could not use the microphone here — please type or tap a sample reply.';
      if (msg) addNote(msg);
    } finally {
      S.listening = false;
      btn.classList.remove('on');
    }
  }

  // ---------- mode switch ----------
  function setMode(m) {
    S.mode = m;
    document.querySelectorAll('#modeSeg button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === m)));
  }

  async function checkAI() {
    const s = $('aiStatus');
    const ok = GT.LLM ? await GT.LLM.check().catch(() => false) : false;
    s.textContent = ok ? 'AI: connected' : 'AI: offline — using rules';
    s.className = 'status ' + (ok ? 'ok' : 'off');
    document.querySelector('#modeSeg [data-mode="llm"]').disabled = !ok;
    if (!ok && S.mode === 'llm') setMode('auto');
  }

  // ================= start-up =================
  function init() {
    const sel = $('langSelect');
    LANGS.forEach((c) => {
      if (!packs[c]) return;
      const o = el('option', null, `${packs[c].name}${packs[c].native && c !== 'en' ? ' · ' + packs[c].native : ''}`);
      o.value = c;
      sel.append(o);
    });
    $('search').oninput = renderList;
    $('precall').onclick = () => $('precall').classList.remove('small');
    $('startBtn').onclick = startCall;
    $('endBtn').onclick = hangUp;
    $('micBtn').onclick = listen;
    $('speakToggle').onchange = () => { if (!$('speakToggle').checked && GT.Voice) GT.Voice.stop(); };
    $('say').onsubmit = (e) => { e.preventDefault(); send($('input').value); };
    document.querySelectorAll('#modeSeg button').forEach((b) => { b.onclick = () => setMode(b.dataset.mode); });
    setMode('auto');
    select(S.list[0].retailer.Retailer_ID);
    checkAI();
  }

  init();
})();
