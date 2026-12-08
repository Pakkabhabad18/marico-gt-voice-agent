/* ------------------------------------------------------------------------------------------
 * app.js — connects the call screen (index.html) to the engine.
 *
 * On the screen:
 *   left    Call list. The planner scores all 100 shops; the most overdue / valuable come first.
 *           Do-not-call shops stay at the bottom and cannot be called.
 *   middle  The phone call. Before the call: what we know about the shop and how to try it.
 *           During the call: Marico Mitra's lines (with the English meaning), the shopkeeper's
 *           replies, a green ✓ note for every action (order line added, complaint logged...),
 *           and quick-reply chips that follow the question the agent just asked.
 *   right   Order (live), Shop (purchase history and why we call), Products (price, margin,
 *           stock at this shop's distributor), Details (every tool call + the final record).
 *
 * Who understands the shopkeeper (top right):
 *   Rules  word lists only. Always works, no internet or keys.
 *   AI     the AI (through our Cloudflare Worker) reads every sentence.
 *   Auto   rules first; the AI only when the rules could not understand.
 * When the AI is reachable (Auto or AI), it also RE-SAYS each agent line in natural spoken
 * language (engine/llm.js talk); a check keeps every number and product name the same, otherwise
 * the scripted line is used. Prices, stock and order rules always come from the data and the tools.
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
    selected: null,            // Retailer_ID shown in the middle
    call: null,                // the running Conversation
    mode: 'auto',
    busy: false,               // waiting for a reply (stops double sends)
    started: 0,                // call start time, for the timer
    aiOn: false,               // AI reachable
  };

  // Small helper: element with a class and text (text is never parsed as HTML).
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN');

  // ================= left: call list =================
  function renderKpis() {
    const toCall = S.list.filter((p) => !p.skip);
    const dnc = S.list.length - toCall.length;
    // Likely order value if every shop takes its opening offer + reminders (in lakh rupees).
    const value = toCall.reduce((s, p) => s + p.pitchValue, 0);
    const box = $('kpis');
    box.textContent = '';
    [[toCall.length, 'to call'], ['₹' + (value / 100000).toFixed(1) + 'L', 'likely orders'], [dnc, 'do not call']].forEach(([n, t]) => {
      const k = el('div', 'kpi');
      k.append(el('b', null, String(n)), el('span', null, t));
      box.append(k);
    });
  }

  function renderList() {
    const q = $('search').value.trim().toLowerCase();
    const ol = $('callList');
    ol.textContent = '';
    S.list.forEach((p, i) => {
      const r = p.retailer;
      if (q && !`${r.Retailer_Name} ${r.City} ${r.Preferred_Language} ${r.Retailer_ID}`.toLowerCase().includes(q)) return;
      const li = el('li', (p.skip ? 'skip ' : '') + (r.Retailer_ID === S.selected ? 'sel' : ''));
      li.append(el('span', 'name', `${i + 1}. ${r.Retailer_Name}`));
      li.append(p.skip ? el('span', 'tag bad', 'Do not call') : el('span', 'score', String(p.score)));
      li.append(el('span', 'meta', `${r.City} · ${r.Preferred_Language} · ${p.pitch.length ? 'due now' : 'not due'}`));
      li.title = 'Priority score: how overdue the shop is + likely order value';
      li.onclick = () => { if (!callRunning()) select(r.Retailer_ID); };
      ol.append(li);
    });
  }

  // ================= selecting a shop =================
  function select(rid) {
    S.selected = rid;
    const p = planner.plan(rid), r = p.retailer;
    $('avatar').textContent = r.Retailer_Name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
    $('shopName').textContent = r.Retailer_Name;
    $('shopMeta').textContent = `${r.City}, ${r.State} · ${r.Outlet_Type} · ${r.Preferred_Language} · best time ${r.Preferred_Calling_Window}`;
    $('langSelect').value = LANG_CODE[r.Preferred_Language] || 'en';
    $('startBtn').disabled = !!p.skip;
    $('startBtn').title = p.skip ? 'This shop asked not to be called' : 'Start the call';
    $('timer').textContent = '';
    renderIntro(p);
    renderShop(p);
    renderProducts(p);
    renderOrder({ cart: [], total: 0 });
    $('orderState').textContent = 'no call';
    $('orderState').className = 'pill';
    $('events').textContent = '';
    $('toolLog').textContent = '';
    $('summary').textContent = 'Appears when the call ends.';
    $('langNow').textContent = '';
    $('chips').textContent = '';
    renderList();
  }

  // Middle panel before the call: why this shop, what the agent will offer, how to try it.
  function renderIntro(p) {
    const box = $('transcript');
    box.textContent = '';
    const wrap = el('div', 'intro');
    const why = el('div', 'card');
    why.append(el('b', null, p.skip ? 'Not calling this shop' : 'Why call now'));
    const ul = el('ul');
    (p.skip ? [p.skip] : p.reasons).forEach((t) => ul.append(el('li', null, t)));
    why.append(ul);
    const how = el('div', 'card');
    how.append(el('b', null, 'How to try it'));
    const ol = el('ol');
    ['Press 📞 Call. Marico Mitra greets the shop and checks who is speaking.',
      'Reply as the shopkeeper: type, tap a quick reply, or press 🎤 and speak (Chrome / Edge).',
      'Try anything: "what should I order?", "what did I buy last time?", the price or margin of a product, change a quantity, a complaint, "call me in the evening", or switch language.',
      'Watch the order build on the right. Shop and Products show what the agent knows.'].forEach((t) => ol.append(el('li', null, t)));
    how.append(ol);
    wrap.append(why, how);
    box.append(wrap);
  }

  // Right "Shop" tab: the facts, the purchase history, and this call's plan (from the planner).
  function renderShop(p) {
    const r = p.retailer, box = $('tab-shop');
    box.textContent = '';
    const dl = el('dl', 'facts');
    [['Shop', `${r.Retailer_Name} (${r.Retailer_ID})`], ['Type', `${r.Outlet_Type}, ${r.Retailer_Segment} segment`],
      ['Distributor', p.distributor], ['Best time', r.Preferred_Calling_Window], ['Buys every', `${r.Purchase_Frequency_Days} days`],
      ['Usual order', rupees(r.Typical_Order_Value_INR)], ['Likes', r.Preferred_Brands || '-'], ['Priority', `${p.score} / call ${p.skip ? 'blocked' : 'today'}`]]
      .forEach(([k, v]) => { dl.append(el('dt', null, k), el('dd', null, v)); });
    box.append(dl);

    box.append(el('h3', null, 'Purchase history'));
    const t = el('table', 'tbl');
    const head = el('tr');
    ['Product', 'Last', 'Avg/mo', 'Days ago', 'Stock'].forEach((h, i) => head.append(el('th', i ? 'n' : null, h)));
    const thead = el('thead');
    thead.append(head);
    t.append(thead);
    const tb = el('tbody');
    p.lines.forEach((l) => {
      const tr = el('tr');
      const name = el('td', null, l.name);
      if (l.due) name.append(' ', el('span', 'tag due', 'due'));
      const days = el('td', 'n');
      days.append(String(l.daysSince));
      const bar = el('div', 'bar'), fill = el('i');
      fill.style.width = Math.min(100, l.dueRatio * 100) + '%';     // how far into its usual buying gap
      bar.append(fill);
      days.append(bar);
      tr.append(name, el('td', 'n', `${l.last}`), el('td', 'n', String(l.avgMonthly)), days,
        el('td', 'n', l.stock > 0 ? String(l.stock) : 'out'));
      tr.title = l.why;
      tb.append(tr);
    });
    t.append(tb);
    box.append(t);

    box.append(el('h3', null, 'Plan for this call'));
    const plan = [];
    if (p.pitch.length) plan.push(`Open with: same as last time, ${p.pitch.map((l) => `${l.repeatQty} × ${l.name}`).join(', ')}`);
    if (p.remind.length) plan.push(`Remind before closing: ${p.remind.slice(0, 3).map((l) => l.name).join(', ')}`);
    if (p.crossSell) plan.push(`One suggestion: ${p.crossSell.name} — ${p.crossSell.why}. ${p.crossSell.peerShare}% of ${p.crossSell.outletType} shops stock it; margin ${rupees(p.crossSell.margin)}/piece`);
    if (p.blocked.length) plan.push(`Out of stock at ${p.distributor}: ${p.blocked.map((l) => l.name).join(', ')} (offer a substitute)`);
    if (!plan.length) plan.push('Nothing due: ask what they need.');
    plan.forEach((t) => box.append(el('p', 'reason', '• ' + t)));
  }

  // Right "Products" tab: all 20 products at this shop's distributor. Tapping one asks about it.
  function renderProducts(p) {
    const tb = $('productBody');
    tb.textContent = '';
    catalog.products.forEach((x) => {
      const stock = catalog.stockFor(p.distributor, x.SKU_ID).units;
      const tr = el('tr', 'click');
      const name = el('td', null, catalog.label(x.SKU_ID));
      name.append(el('div', 'sub', `MRP ${rupees(x.MRP_INR)}`));
      tr.append(name, el('td', 'n', rupees(x.Distributor_Billing_Price_INR)), el('td', 'n', rupees(x.MRP_INR - x.Distributor_Billing_Price_INR)),
        el('td', 'n', stock > 0 ? String(stock) : 'out'));
      tr.title = 'During a call: ask the agent about this product';
      tr.onclick = () => { if (callRunning()) send(`${catalog.label(x.SKU_ID)} ka rate kya hai?`); };
      tb.append(tr);
    });
  }

  // ================= the call =================
  const callRunning = () => S.call && !S.call.ended;

  function startCall() {
    if (!S.selected || callRunning()) return;
    S.call = new GT.Conversation({ catalog, planner, retailerId: S.selected, packs, common: GT.common, lang: $('langSelect').value });
    $('transcript').textContent = '';
    $('toolLog').textContent = '';
    $('events').textContent = '';
    $('summary').textContent = 'Appears when the call ends.';
    S.started = Date.now();
    S.lastLang = null;
    tick();
    setInCall(true);
    addNote('Calling ' + S.call.r.Retailer_Name + '…');
    showAgent(S.call.start());
    $('input').focus();
  }

  // Call timer (mm:ss) in the shop header.
  function tick() {
    if (!S.started) return;
    const s = Math.floor((Date.now() - S.started) / 1000);
    $('timer').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    if (callRunning()) setTimeout(tick, 1000);
  }

  function hangUp() {
    if (!callRunning()) return;
    S.call.tools.end_call('hung_up');
    S.call.ended = true;
    addNote('Call ended by the tester.');
    finishCall();
  }

  /* The shopkeeper's reply: who understands it (rules or AI), the agent's reply, then show it. */
  async function send(text, confidence) {
    text = (text || '').trim();
    if (!text || !callRunning() || S.busy) return;
    S.busy = true;
    $('input').value = '';
    $('chips').textContent = '';
    addMsg('retailer', text, null, S.listening ? `Shopkeeper · heard by mic${confidence ? ' (' + Math.round(confidence * 100) + '% sure)' : ''}` : 'Shopkeeper');
    try {
      const turn = await reply(text, confidence);
      await naturalise(turn, text);
      showAgent(turn);
    } catch (e) {
      console.error(e);                       // should never happen; the call must still carry on
      showAgent(S.call.respond(text));
    } finally {
      S.busy = false;
      if (S.call.ended) finishCall();
    }
  }

  /* Rules / AI / Auto. The AI only turns the sentence into the same "parsed turn" the rules make;
   * the dialogue engine and the tools still decide everything. Any AI failure falls back to rules. */
  async function reply(text, confidence) {
    const call = S.call;
    S.lastAI = null;
    if (S.mode === 'rules' || !S.aiOn) return call.respond(text, { confidence });
    const rules = call.understand(text);
    if (S.mode === 'auto' && !call.isUnclear(rules)) return call.respond(text, { confidence });   // the rules were sure

    // If the AI is slow, a short filler ("one moment") so the line is not silent.
    const filler = setTimeout(() => {
      const pack = packs[call.lang] || packs.en;
      addNote(`Marico Mitra: "${pack.say.filler()}"`);
      if ($('speakToggle').checked && GT.Voice) GT.Voice.speak(pack.say.filler(), pack.locale).catch(() => {});
    }, 1200);
    const ai = await GT.LLM.understand(text, call).catch(() => null);  // null = AI down, slow or unsure
    clearTimeout(filler);
    if (!ai) { S.lastAI = 'rules (AI did not answer)'; return call.respond(text, { confidence }); }
    S.lastAI = `AI ${ai.ms} ms`;
    return call.respond(text, { parsed: ai.parsed, freeAnswer: ai.freeAnswer, confidence });
  }

  /* AI talks: when the AI is on (not in Rules mode), it re-says the scripted line naturally.
   * engine/llm.js checks numbers, products and script; if anything changed, the script stays. */
  async function naturalise(turn, heard) {
    turn.spokenBy = null;
    if (S.mode === 'rules' || !S.aiOn || !GT.LLM.talk) return;
    const a = await GT.LLM.talk(turn, heard, S.call).catch(() => null);
    if (a && a.text) { turn.scripted = turn.text; turn.text = a.text; turn.spokenBy = 'AI'; }
    else if (a && a.rejected) turn.spokenBy = `script (AI version rejected: ${a.rejected})`;
  }

  // ---------- showing turns ----------
  function addMsg(who, text, en, sub, extra) {
    const box = $('transcript');
    const m = el('div', 'msg ' + who);
    if (sub) {
      const w = el('div', 'who', sub);
      if (extra) w.append(el('span', 'ai', extra));
      m.append(w);
    }
    m.append(el('div', null, text));
    if (en && en !== text) m.append(el('div', 'en', en));   // English meaning under other languages
    box.append(m);
    box.scrollTop = box.scrollHeight;
  }
  const addNote = (t) => { const n = el('div', 'note', t); $('transcript').append(n); };

  // "✓ Added Saffola Gold 5 litre × 12" — one short note per action, from the tool log.
  function actionNotes(tools) {
    const box = $('transcript');
    const name = (sku) => catalog.label(sku);
    tools.forEach((t) => {
      const a = t.args || {}, r = t.result || {};
      let text = null, warn = false;
      switch (t.tool) {
        case 'verify_identity': text = a.answer === 'yes' ? 'Identity confirmed' : a.answer === 'proxy' ? 'Speaking to staff, not the owner' : 'Wrong person — no shop details shared'; break;
        case 'set_line': if (r.ok) text = r.before ? `Changed ${name(a.sku)}: ${r.before} → ${r.after}` : `Added ${name(a.sku)} × ${r.after}`;
          else if (r.error === 'over_stock') { text = `Only ${r.available} of ${name(a.sku)} in stock`; warn = true; }
          else if (r.error === 'out_of_stock') { text = `${name(a.sku)} is out of stock`; warn = true; } break;
        case 'remove_line': if (r.ok !== false) text = `Removed ${name(a.sku)}`; break;
        case 'clear_cart': text = 'Order cleared'; break;
        case 'read_back': text = `Order read back: ${r.lines.length} line${r.lines.length === 1 ? '' : 's'}, ${rupees(r.total)}`; break;
        case 'confirm_order': if (r.ok && !r.duplicate) text = `Order ${r.order_id} sent to distributor ${S.call.tools.dist}`; else if (!r.ok) { text = 'Not placed: ' + r.error.replace(/_/g, ' '); warn = true; } break;
        case 'schedule_callback': text = `Callback booked: ${r.when}`; break;
        case 'log_complaint': text = `Complaint ${r.id} logged for the sales officer`; warn = true; break;
        case 'request_human': text = 'Sales officer will call back'; break;
        case 'set_dnc': text = 'Do-not-call recorded'; warn = true; break;
        case 'log_insight': text = 'Market note saved for the sales team'; break;
        case 'request_discount': text = 'Discount request noted (no discount given)'; break;
        case 'log_backorder': text = `Back-order noted: ${a.qty} × ${name(a.sku)}`; break;
        default: break;
      }
      if (text) box.append(el('div', 'act' + (warn ? ' warn' : ''), (warn ? '! ' : '✓ ') + text));
    });
  }

  function showAgent(turn) {
    const pack = packs[turn.lang] || packs.en;
    actionNotes(turn.tools);
    const how = S.lastAI ? 'understood by ' + S.lastAI : '';
    const extra = turn.spokenBy === 'AI' ? 'AI-spoken' : null;
    addMsg('agent', turn.text, turn.en, `Marico Mitra · ${pack.name}${how ? ' · ' + how : ''}`, extra);
    if (turn.spokenBy && turn.spokenBy !== 'AI') addNote(turn.spokenBy);
    renderOrder(turn);
    renderTools(turn.tools);
    renderChips(turn);
    if (turn.lang !== S.lastLang) { S.lastLang = turn.lang; showVoice(pack); }
    if ($('speakToggle').checked && GT.Voice) GT.Voice.speak(turn.text, pack.locale, { en: turn.en }).catch(() => {});
  }

  // "Speaking Tamil · Sarvam voice" so the tester knows how this language will sound here.
  async function showVoice(pack) {
    const label = `Speaking ${pack.name}${pack.native && pack.code !== 'en' ? ' (' + pack.native + ')' : ''}`;
    $('langNow').textContent = label;
    if (!GT.Voice) return;
    const how = await GT.Voice.voiceFor(pack.locale);
    const words = how === 'sarvam' ? 'Sarvam voice' : how.startsWith('browser (') ? 'browser voice ' + how.slice(8)
      : how === 'browser-bn' ? 'Bengali voice (same script)' : how === 'browser-hi' ? 'Hindi voice (same script)'
      : 'no voice for it in this browser: the English meaning is spoken';
    $('langNow').textContent = `${label} · ${words}`;
    // This browser cannot choose a voice: everything comes out in the computer's default voice.
    if (how !== 'sarvam' && GT.Voice.fixedVoice()) {
      $('langNow').textContent = `${label} · this built-in browser only has the computer's default voice. For the real voice, open this page in Chrome or Edge.`;
      $('langNow').classList.add('warn');
    } else $('langNow').classList.remove('warn');
  }

  // Right "Order" tab: the lines, the stage, and anything logged for follow-up.
  function renderOrder(turn) {
    const body = $('orderBody');
    body.textContent = '';
    (turn.cart || []).forEach((l) => {
      const tr = el('tr');
      tr.append(el('td', null, l.name), el('td', 'n', String(l.qty)), el('td', 'n', rupees(l.price || catalog.product(l.sku).Distributor_Billing_Price_INR)), el('td', 'n', rupees(l.amount)));
      body.append(tr);
    });
    if (!(turn.cart || []).length) { const tr = el('tr'); const td = el('td', 'muted', 'Nothing yet'); td.colSpan = 4; tr.append(td); body.append(tr); }
    $('orderTotal').textContent = rupees(turn.total || 0);
    if (!S.call) return;

    const st = S.call.tools.state, pill = $('orderState');
    if (st.order) { pill.textContent = `confirmed · ${st.order.order_id}`; pill.className = 'pill good'; }
    else if (st.readBackVersion === st.version && st.cart.length) { pill.textContent = 'read back, waiting for yes'; pill.className = 'pill warn'; }
    else if (st.cart.length) { pill.textContent = 'building'; pill.className = 'pill'; }
    else { pill.textContent = S.call.ended ? 'no order' : 'empty'; pill.className = 'pill'; }

    const sum = S.call.summary(), ev = $('events');
    ev.textContent = '';
    const add = (t) => ev.append(el('div', 'event', t));
    (sum.complaints || []).forEach((c) => add(`Complaint ${c.id}: "${c.text}" → ${c.route}`));
    if (sum.callback) add(`Callback: ${sum.callback.when} (${sum.callback.reason.replace(/_/g, ' ')})`);
    if (sum.human) add('Sales officer to call back');
    (sum.discount_requests || []).forEach((d) => add(`Discount asked: "${d.text}"`));
    (sum.backorders || []).forEach((b) => add(`Back-order: ${b.qty} × ${catalog.label(b.sku)}`));
    (sum.insights || []).forEach((i) => add(`Market note (${i.kind}): "${i.text}"`));
    if (sum.do_not_call) add('Do-not-call: never call this number again');
  }

  // Right "Details" tab: one line per tool call, e.g. "set_line sku=P001 qty=20 → ok".
  function renderTools(list) {
    const ol = $('toolLog');
    list.forEach((t) => {
      const r = t.result || {};
      const args = Object.entries(t.args || {}).map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' ');
      let out = r.ok === false ? r.error + (r.available != null ? ` (${r.available} left)` : '') : 'ok';
      if (r.order_id) out = `${r.duplicate ? 'already placed ' : ''}${r.order_id}`;
      if (r.outcome) out = r.outcome;
      ol.append(el('li', r.ok === false ? 'fail' : 'ok', `${t.tool} ${args} → ${out}`));
    });
  }

  function finishCall() {
    setInCall(false);
    const sum = S.call.summary();
    $('summary').textContent = JSON.stringify(sum, null, 2);
    $('transcript').append(callCard(sum, $('timer').textContent));
    renderOrder({ cart: S.call.tools.lines(), total: S.call.tools.total() });
    $('chips').textContent = '';
  }

  /* End-of-call card in the conversation: the result in one line, then every follow-up the call
   * created (what the sales team or distributor must do next). Built from the call record. */
  const OUTCOME = { order_placed: 'Order placed', no_order: 'No order today', callback: 'Call back later',
    do_not_call: 'Do not call again', wrong_person: 'Wrong person', human_escalation: 'Sales officer to call', stockedUp: 'No order (stocked up)' };
  function callCard(sum, length) {
    const card = el('div', 'call-card ' + (sum.order ? 'ok' : 'none'));
    const head = el('div', 'cc-head');
    head.append(el('b', null, OUTCOME[sum.outcome] || (sum.outcome ? sum.outcome.replace(/_/g, ' ') : 'Call ended')), el('span', 'muted', ' · call length ' + length));
    card.append(head);
    const rows = [];
    if (sum.order) rows.push(`${sum.order.order_id}: ${sum.order.lines.length} line${sum.order.lines.length > 1 ? 's' : ''}, ${rupees(sum.order.total_inr)} at billing price, sent to distributor ${sum.order.distributor_id}`);
    else if ((sum.cart_unconfirmed || []).length) rows.push(`Not placed: ${sum.cart_unconfirmed.length} line(s) were not confirmed, nothing sent`);
    else rows.push('Nothing ordered');
    if (sum.callback) rows.push(`Call back: ${sum.callback.when} (${String(sum.callback.reason).replace(/_/g, ' ')})`);
    (sum.complaints || []).forEach((c) => rows.push(`Complaint ${c.id} logged, routed to ${c.route}`));
    (sum.backorders || []).forEach((b) => rows.push(`Short on stock: ${b.qty} × ${catalog.label(b.sku)} to follow up`));
    if (sum.human) rows.push('Sales officer asked to call back');
    if (sum.do_not_call) rows.push('Marked do-not-call');
    (sum.insights || []).forEach((i) => rows.push(`Market note (${String(i.kind).replace(/_/g, ' ')}): "${String(i.text).slice(0, 80)}"`));
    (sum.discount_requests || []).forEach(() => rows.push('Discount asked: not given, noted for the sales officer'));
    const ul = el('ul');
    rows.forEach((r) => ul.append(el('li', null, r)));
    card.append(ul);
    return card;
  }

  function setInCall(on) {
    $('startBtn').hidden = on;
    $('endBtn').hidden = !on;
    $('input').disabled = !on;
    $('sendBtn').disabled = !on;
    $('langSelect').disabled = on;
    $('micBtn').disabled = !on || !(GT.Voice && GT.Voice.canListen());
    if (!on && GT.Voice) GT.Voice.stopListening();
  }

  /* Quick replies that fit the question the agent just asked (what a real shopkeeper might say).
   * Hinglish / English work in every call language; one line in the call's own script is added. */
  const NATIVE_YES = { hi: 'हाँ जी', ta: 'ஆமாம், சரி', te: 'అవును, సరే', kn: 'ಹೌದು, ಸರಿ', ml: 'അതെ, ശരി', mr: 'हो, ठीक आहे',
    gu: 'હા, બરાબર', bn: 'হ্যাঁ, ঠিক আছে', or: 'ହଁ, ଠିକ୍ ଅଛି', as: 'হয়, ঠিক আছে' };
  function renderChips(turn) {
    const box = $('chips');
    box.textContent = '';
    if (!callRunning()) return;
    const P = S.call.pending || {};
    let list;
    switch (P.type) {
      case 'identity': list = ['Haan ji, boliye', 'Who is this?', 'Owner bahar hai, shaam ko call karo', 'Wrong number']; break;
      case 'pitch': list = ['Haan, bhej do', 'Kya lena chahiye mujhe?', 'Pichli baar kya liya tha?', 'Sirf Parachute 500 ml 10 bhejo', 'Abhi stock bhara hai', 'Busy hoon, baad mein call karo']; break;
      case 'askQty': case 'whichForQty': case 'unitClarify': list = ['10', '24 piece', 'Pichli baar jitna', 'Rehne do']; break;
      case 'whichPack': case 'whichProduct': case 'confirmPick':
        list = (P.options || []).map((s) => P.type === 'whichPack' ? catalog.product(s).Pack_Size : catalog.label(s)).concat(P.type === 'confirmPick' ? ['Haan wahi', 'Nahi'] : []); break;
      case 'remind': case 'crossSell': list = ['Haan, daal do', 'Margin kitna milega?', 'Nahi, rehne do']; break;
      case 'bigQty': case 'overStock': list = ['Haan', 'Nahi, 20 hi bhejo']; break;
      case 'confirm': list = ['Haan, confirm karo', 'Ek minute, Saffola Gold 1 litre 5 aur add karo', 'Nahi, kuch badalna hai']; break;
      case 'correct': list = ['Quantity 15 kar do', 'Nahi, sab theek hai']; break;
      case 'checkHeard': list = ['Haan sahi', 'Nahi']; break;
      default: list = ['Bas itna hi', 'Aur kya hai aapke paas?', 'Saffola Gold 1 litre 5 bhej do', 'Total kitna hua?', 'Last week 2 bottle toot ke aaye the', 'Speak in English'];
    }
    if (NATIVE_YES[S.call.lang] && ['identity', 'pitch', 'remind', 'crossSell', 'confirm', 'bigQty'].includes(P.type)) list = [NATIVE_YES[S.call.lang]].concat(list);
    list.forEach((t) => {
      const b = el('button', null, t);
      b.type = 'button';
      b.onclick = () => send(t);
      box.append(b);
    });
  }

  // ---------- microphone (only if voice/voice.js is loaded and the browser can listen) ----------
  // First press: listen (the agent stops talking). Second press: stop and use what was heard.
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
        'not-allowed': 'The microphone is blocked — allow it in the address bar, or type instead.',
        'no-speech': 'Did not hear anything — press the mic and speak, or type.',
        timeout: 'Did not hear anything — press the mic and speak, or type.',
        aborted: null,
      };
      const msg = e in why ? why[e] : 'Could not use the microphone here — please type or tap a quick reply.';
      if (msg) addNote(msg);
    } finally {
      S.listening = false;
      btn.classList.remove('on');
    }
  }

  // ---------- tabs, mode, AI status ----------
  function showTab(name) {
    document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    document.querySelectorAll('.side .tab').forEach((t) => { t.hidden = t.id !== 'tab-' + name; });
  }

  function setMode(m) {
    S.mode = m;
    document.querySelectorAll('#modeSeg button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === m)));
  }

  async function checkAI() {
    const s = $('aiStatus');
    S.aiOn = GT.LLM ? await GT.LLM.check().catch(() => false) : false;
    s.textContent = S.aiOn ? 'AI: on (understands + talks)' : 'AI: offline · rules mode';
    s.className = 'status ' + (S.aiOn ? 'ok' : 'off');
    document.querySelector('#modeSeg [data-mode="llm"]').disabled = !S.aiOn;
    if (!S.aiOn && S.mode === 'llm') setMode('auto');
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
    $('startBtn').onclick = startCall;
    $('endBtn').onclick = hangUp;
    $('micBtn').onclick = listen;
    $('speakToggle').onchange = () => { if (!$('speakToggle').checked && GT.Voice) GT.Voice.stop(); };
    $('say').onsubmit = (e) => { e.preventDefault(); send($('input').value); };
    document.querySelectorAll('#modeSeg button').forEach((b) => { b.onclick = () => setMode(b.dataset.mode); });
    document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });
    setMode('auto');
    renderKpis();
    const first = S.list.find((p) => !p.skip) || S.list[0];
    select(first.retailer.Retailer_ID);
    checkAI();
  }

  init();
})();
