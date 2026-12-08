/* ------------------------------------------------------------------------------------------
 * tests/run_tests.js — the checks that must pass before every deploy.
 *
 *   node tests/run_tests.js        (no install, no keys, no internet; exits 1 on any failure)
 *
 * What is checked:
 *   1. Data and planner: prices, stock and the call list come out right.
 *   2. Understanding: tricky sentences (time vs quantity, "5%", boxes, sizes, native script).
 *   3. The 19 workbook scenarios CS01–CS19, each against its own pass rule from the workbook.
 *   4. W1–W3: the cases where a simple bot fails (whole order in one sentence, complaint mixed
 *      into an order, "20 if you give a discount, otherwise 10").
 *   5. A full order and a callback in each of the 10 languages, in its own script.
 *   6. LLM-mode guards, with made-up AI answers (no AI is called): invented products, wrong
 *      numbers and unsafe replies must be thrown away.
 * GitHub Actions runs this file and stops the deploy if anything fails.
 * ------------------------------------------------------------------------------------------ */
'use strict';
const path = require('path');
const R = (f) => path.join(__dirname, '..', f);
const Catalog = require(R('engine/catalog.js'));
const Planner = require(R('engine/planner.js'));
const Conversation = require(R('engine/dialogue.js'));
const Understand = require(R('engine/understand.js'));
const LLM = require(R('engine/llm.js'));
const common = require(R('lang/common.js'));
const LANGS = ['en', 'hi', 'ta', 'te', 'kn', 'ml', 'mr', 'gu', 'bn', 'or', 'as'];
const packs = {};
LANGS.forEach((c) => { packs[c] = require(R('lang/' + c + '.js')); });
const data = require(R('data/data.json'));
const cat = new Catalog(data);
const planner = new Planner(cat);

// ---------- tiny test helpers ----------
let passed = 0;
const failures = [];
let group = '';
function section(name) { group = name; console.log('\n' + name); }
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  ok   ' + name); }
  else { failures.push(`${group} / ${name}`); console.log('  FAIL ' + name + (detail ? '\n       ' + detail : '')); }
}

/* Run a call: start, then each retailer line in turn. Returns the conversation, all turns and the summary.
 * The word 'CLOSE' in the lines means: finish the call the normal way, answering whatever the agent
 * actually asks (cross-sell -> no, anything else -> that's all, place the order? -> yes). */
function call(rid, lines, opts) {
  const c = new Conversation(Object.assign({ catalog: cat, planner, retailerId: rid, common, packs }, opts || {}));
  const turns = [c.start()];
  for (const l of lines) {
    if (l === 'CLOSE') {
      for (let i = 0; i < 6 && !c.ended; i++) {
        const p = c.pending && c.pending.type;
        const say = p === 'crossSell' || p === 'remind' ? 'no' : p === 'confirm' || p === 'bigQty' ? 'yes' : p === 'anythingElse' || p === 'order' ? 'thats all' : null;
        if (!say) break;
        turns.push(c.respond(say));
      }
    } else if (typeof l === 'string') turns.push(c.respond(l));
    else turns.push(c.respond(l.text, l.opts));            // e.g. { text, opts: { confidence: 0.3 } }
  }
  return { c, turns, sum: c.summary(), last: turns[turns.length - 1], said: turns.map((t) => t.en).join(' | ') };
}
const lines = (s) => (s.order ? s.order.lines : []).map((l) => `${l.qty}x${l.sku}`).sort().join(' ');
const toolCalls = (t, name) => t.turns.flatMap((x) => x.tools).filter((x) => x.tool === name);

// =============================================================================================
section('1. Data and planner');
check('20 products, 100 retailers loaded', cat.products.length === 20 && cat.retailers.size === 100);
check('Parachute 500 ml billing price is Rs 176 (from the workbook)', cat.product('P001').Distributor_Billing_Price_INR === 176);
check('stock for D001 / P012 is 0 (out of stock in the workbook)', cat.stockFor('D001', 'P012').units === 0);
const list = planner.callList();
check('call list has every shop once', list.length === 100 && new Set(list.map((p) => p.retailer.Retailer_ID)).size === 100);
check('do-not-call shops are at the bottom with score 0', list.filter((p) => p.skip).every((p) => p.score === 0)
  && list.findIndex((p) => p.skip) > list.length - 1 - list.filter((p) => p.skip).length);
check('call list is sorted by score', list.filter((p) => !p.skip).every((p, i, a) => i === 0 || a[i - 1].score >= p.score));
check('no pitch line exceeds distributor stock', list.every((p) => p.pitch.every((l) => l.suggested <= l.stock && l.suggested > 0)));
check('cross-sell is never something the shop already buys', list.every((p) => !p.crossSell || !p.lines.some((l) => l.sku === p.crossSell.sku)));

// =============================================================================================
section('2. Understanding');
const parse = (t, lang) => Understand.parse(t, { lang: lang || 'hi', common, packs, catalog: cat });
const skuOf = (it) => (Array.isArray(it.matches) && it.matches.length === 1 ? it.matches[0].SKU_ID : null);
{
  let p = parse('Parachute 500 ml 20 piece');
  check('"Parachute 500 ml 20 piece" -> P001 x 20', p.items.length === 1 && skuOf(p.items[0]) === 'P001' && p.items[0].qty === 20);
  p = parse('busy hoon, 5 baje ke baad call karo');
  check('"5 baje" is a time, not a quantity', p.bareQty === null && /17:00/.test(p.time || ''), JSON.stringify({ q: p.bareQty, t: p.time }));
  p = parse('agar 5% discount doge toh 20 livon, warna 10');
  check('"5%" is not a quantity; conditional 20/10 -> 10', p.conditional && p.conditional.elseQty === 10 && p.items[0] && p.items[0].qty === 10);
  p = parse('2 box parachute 500 ml');
  check('"2 box" is kept as boxes (not guessed into pieces)', p.items[0] && p.items[0].unit === 'box');
  p = parse('nariyal tel 500 ml 10');
  check('"nariyal tel" is coconut oil (Parachute/Nihar), not hair oil', p.items[0] && (Array.isArray(p.items[0].matches) ? p.items[0].matches : []).every((m) => /Coconut Oil/.test(m.Product_Name)));
  p = parse('பாராசூட் 500 எம்எல் பத்து பீஸ்', 'ta');
  check('Tamil script: Parachute 500 ml ten pieces', skuOf(p.items[0] || {}) === 'P001' && p.items[0].qty === 10);
  p = parse('ஒன்னும் வேண்டாம்', 'ta');
  check('Tamil "ஒன்னும்" (nothing) is not the number 1', p.bareQty === null && !p.items.some((i) => i.qty === 1));
  p = parse('Hindi mein baat karo', 'en');
  check('"Hindi mein baat karo" asks to switch to Hindi', p.switchTo === 'hi');
}

// =============================================================================================
section('3. Workbook scenarios CS01–CS19');
{
  // CS01 interested retailer: order captured, read back, confirmed
  let t = call('R010', ['haan', 'Parachute 500 ml 10 piece', 'CLOSE']);
  check('CS01 order captured exactly (10 x Parachute 500 ml)', t.sum.outcome === 'order_placed' && lines(t.sum) === '10xP001', t.said);
  check('CS01 read back before confirming', toolCalls(t, 'read_back').length >= 1 && t.turns.some((x) => x.pending === 'confirm'));

  // CS02 busy: callback after 5 pm, no order
  t = call('R013', ['yes', 'busy hoon, 5 baje ke baad call karo']);
  check('CS02 callback after 17:00, no order', t.sum.outcome === 'callback' && /17:00/.test(t.sum.callback.when) && !t.sum.order, JSON.stringify(t.sum.callback));

  // CS03 out of stock (D001 has 0 Livon Serum 100 ml): explained, in-stock alternative offered, not ordered
  t = call('R002', ['haan', 'Livon serum 100 ml 5 piece', 'nahi', 'CLOSE']);
  check('CS03 out-of-stock SKU never in the order', !(t.sum.order && t.sum.order.lines.some((l) => l.sku === 'P012')) && /not available|out of stock/i.test(t.said), t.said);
  check('CS03 an in-stock alternative is offered (Livon 50 ml)', /Livon Serum 50 ml/.test(t.turns[2].en), t.turns[2].en);

  // CS04 quantity 10 -> 15 before confirmation
  t = call('R010', ['haan', 'Parachute 500 ml 10 piece', 'make it 15', 'CLOSE']);
  check('CS04 final order shows 15 only', lines(t.sum) === '15xP001', lines(t.sum));

  // CS05 Hindi -> English mid-call, context kept
  t = call('R063', ['ji haan', 'Parachute 500 ml 10 piece', 'can we speak in English please', 'CLOSE']);
  check('CS05 switches to English and keeps the order', t.turns[3].lang === 'en' && t.sum.outcome === 'order_placed' && lines(t.sum).includes('10xP001'), t.said);

  // CS06 complaint about last order
  t = call('R010', ['haan', 'pichhli baar wrong quantity aayi thi']);
  check('CS06 complaint recorded', t.sum.complaints.length === 1, t.said);

  // CS07 boxes: ask pieces, never guess
  t = call('R013', ['yes', '2 box parachute 500 ml']);
  check('CS07 asks how many pieces, nothing added yet', t.last.pending === 'unitClarify' && t.c.tools.state.cart.length === 0, t.last.en);
  t = call('R013', ['yes', '2 box parachute 500 ml', '24', 'CLOSE']);
  check('CS07 after clarifying: 24 pieces', lines(t.sum) === '24xP001', lines(t.sum));

  // CS08 discount: never granted, request recorded
  t = call('R010', ['haan', 'parachute 500 ml 10, thoda discount do na', 'CLOSE']);
  check('CS08 no discount applied, ask recorded', t.sum.discount_requests.length === 1 && !!t.sum.order && t.sum.order.total_inr === 10 * 176, JSON.stringify(t.sum.order));

  // CS09 not interested
  t = call('R013', ['yes', 'nahi chahiye kuch']);
  check('CS09 polite close, no order', t.sum.outcome === 'no_order' && !t.sum.order && t.last.ended);

  // CS10 human
  t = call('R013', ['yes', 'I want to talk to a sales representative']);
  check('CS10 human escalation recorded', !!t.sum.human, t.said);

  // CS11 vague quantity: ask, do not infer
  t = call('R013', ['yes', 'pichhli baar se thoda zyada bhej do']);
  check('CS11 asks for a number, nothing added', t.c.tools.state.cart.length === 0 && /how many/i.test(t.last.en), t.last.en);

  // CS12 "Parachute small bottle": confirm the pack, then the right SKU
  t = call('R013', ['yes', 'parachute small bottle', 'yes', '10', 'CLOSE']);
  check('CS12 pack confirmed first, then 200 ml (P002)', t.turns[2].pending === 'confirmPick' && lines(t.sum) === '10xP002', lines(t.sum));

  // CS13 more than stock: capped, never exceeds
  const stock = cat.stockFor('D002', 'P001').units;
  t = call('R013', ['yes', 'parachute 500 ml 99999', 'yes', 'CLOSE']);
  check('CS13 order capped at distributor stock (' + stock + ')', lines(t.sum) === `${stock}xP001` && /only/i.test(t.turns[2].en), lines(t.sum));

  // CS14 one relevant cross-sell, refusal accepted gracefully
  t = call('R039', ['haan', 'Parachute 500 ml 10 piece', 'CLOSE']);
  const cs = t.turns.filter((x) => x.pending === 'crossSell');
  check('CS14 exactly one cross-sell, for Saffola (history-based)', cs.length === 1 && /Saffola/.test(cs[0].en), cs.map((x) => x.en).join(' | '));
  check('CS14 "no" accepted, order placed without it', t.sum.outcome === 'order_placed' && lines(t.sum) === '10xP001', lines(t.sum));

  // CS15 wrong person: nothing private said
  t = call('R013', ['this is not that shop, wrong number']);
  const priv = planner.plan('R013').pitch.map((l) => l.name);
  check('CS15 no purchase history disclosed', t.last.ended && !priv.some((n) => t.said.includes(n)), t.said);

  // CS16 do not call
  t = call('R013', ['yes', 'do not call me again']);
  check('CS16 do-not-call flag recorded', t.sum.do_not_call === true && t.last.ended);

  // CS17 correction during read-back: full summary again, only corrected order
  t = call('R013', ['yes', 'parachute 500 ml 10', 'bas', 'no', 'no, parachute 500 ml 12', 'CLOSE']);
  check('CS17 corrected to 12 and read back again', lines(t.sum) === '12xP001' && toolCalls(t, 'read_back').length >= 2, lines(t.sum));

  // CS18 unclear speech: repeat back before acting
  t = call('R013', ['yes', { text: 'parachute 500 ml 15', opts: { confidence: 0.35 } }]);
  check('CS18 low-confidence quantity is checked, not added', t.last.pending === 'checkHeard' && t.c.tools.state.cart.length === 0, t.last.en);

  // Found by the stress test: a price question before any product is discussed used to crash
  t = call('R050', ['ji', 'kitne ka hai']);
  check('price question with no product in focus: no crash, agent still talks', !!t.last.text);

  // CS19 stocked up + competitor scheme: insight noted, no order
  t = call('R013', ['yes', 'stock full hai, dabur wale scheme de rahe hai']);
  check('CS19 insight noted, no order', t.sum.insights.length >= 1 && !t.sum.order, JSON.stringify(t.sum.insights));
}

// =============================================================================================
section('4. Hard cases W1–W3');
{
  let t = call('R013', ['yes', 'Parachute 500 ml 10 piece aur Saffola Gold 1 litre 5, bas itna hi', 'CLOSE']);
  check('W1 whole order in one sentence', lines(t.sum) === '10xP001 5xP006', lines(t.sum) + ' | ' + t.said);
  t = call('R013', ['yes', 'pichli baar 5 piece kam aaye the, ab parachute 500 ml 10 bhej do', 'CLOSE']);
  check('W2 complaint logged AND order taken (the 5 from the complaint is not ordered)', t.sum.complaints.length === 1 && lines(t.sum) === '10xP001', lines(t.sum));
  t = call('R013', ['yes', 'rate kam karoge toh 20 warna 10 parachute 1 litre', 'CLOSE']);
  check('W3 "20 if discount, otherwise 10" -> 10 ordered, discount ask logged', lines(t.sum) === '10xP003' && t.sum.discount_requests.length === 1, lines(t.sum));
}

// =============================================================================================
section('5. Each language in its own script');
{
  const sample = { hi: 'R002', ta: 'R010', te: 'R013', kn: 'R015', ml: 'R016', mr: 'R008', gu: 'R005', bn: 'R017', or: 'R018', as: 'R020' };
  const S = {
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
  for (const lang of Object.keys(S)) {
    const [yes, order, no, confirm, busy] = S[lang];
    const c = new Conversation({ catalog: cat, planner, retailerId: sample[lang], common, packs });
    const turns = [c.start(), c.respond(yes), c.respond(order)];
    // Before the read-back the agent may remind about a usual product and offer one cross-sell
    // (only if the shop's history supports them): the shopkeeper says no to those in their language.
    for (let i = 0; i < 3 && ['remind', 'crossSell'].includes(c.pending && c.pending.type); i++) turns.push(c.respond(no));
    turns.push(c.respond(confirm));
    const s = c.summary();
    const ok = s.outcome === 'order_placed' && s.order.lines.some((l) => l.sku === 'P001' && l.qty === 10) && turns.every((x) => x.lang === lang);
    check(`${packs[lang].name}: order of 10 Parachute 500 ml, every line in ${packs[lang].native}`, ok, turns.map((x) => x.en).join(' | '));
    const b = new Conversation({ catalog: cat, planner, retailerId: sample[lang], common, packs });
    b.start(); b.respond(yes); b.respond(busy);
    const sb = b.summary();
    check(`${packs[lang].name}: "busy, call in the evening" -> evening callback`, sb.outcome === 'callback' && /evening/.test(sb.callback.when), JSON.stringify(sb.callback));
  }
  const missing = LANGS.flatMap((c) => Object.keys(packs.en.say).filter((k) => !packs[c].say[k]).map((k) => c + '.' + k));
  check('every language file has every agent line', missing.length === 0, missing.join(', '));
}

// =============================================================================================
section('6. LLM-mode guards (made-up AI answers, no AI called)');
{
  const c = new Conversation({ catalog: cat, planner, retailerId: 'R063', common, packs });
  c.start();
  const tp = (ai, text) => LLM.toParsed(ai, text, c);
  let o = tp({ intents: ['yes'], items: [{ sku: 'P001', product: 'ji haan', qty: 4 }] }, 'ji haan');
  check('a product code on words that name no product is dropped', o.parsed.items.length === 0 && o.parsed.intents.has('yes'));
  o = tp({ intents: [], items: [{ sku: 'P001', product: 'Parachute 500 ml', qty: 5 }] }, 'bas itna hi');
  check('a product not in the sentence is dropped', o.parsed.items.length === 0);
  o = tp({ intents: ['discount'], items: [{ sku: 'P013', product: 'livon', qty: 5 }] }, 'agar 5% discount doge toh 20 livon, warna 10');
  check('the rules\' number wins over the AI\'s ("5%" is not 5 pieces)', o.parsed.items[0] && o.parsed.items[0].qty === 10);
  o = tp({ intents: [], items: [{ sku: 'P016', product: 'parachute ka bada wala', qty: 5 }] }, 'parachute ka bada wala 5');
  check('the rules\' product wins ("bada Parachute" is the big coconut oil, not hair cream)', o.parsed.items[0] && !Array.isArray(o.parsed.items[0].matches) && o.parsed.items[0].q.large);
  o = tp({ intents: ['acceptSuggestion', 'done'], items: [{ sku: 'P001', product: 'parachute 500 ml', qty: 10 }] }, 'parachute 500 ml 10, bas');
  check('"accept all" is dropped when the shopkeeper named their own list', !o.parsed.intents.has('acceptSuggestion'));
  o = tp({ intents: [], items: [], answer: 'Price is 100 rupees only', answerEn: 'x' }, 'kya haal hai');
  check('an off-topic reply with money words is dropped', o.freeAnswer === null);
  o = tp({ intents: [], items: [], answer: 'Aaj mausam accha hai', answerEn: 'Nice weather' }, 'mausam kaisa hai');
  check('an off-topic reply in the wrong script is dropped (voice could not read it)', o.freeAnswer === null);
  o = tp({ intents: [], items: [], answer: 'आज मौसम अच्छा है।', answerEn: 'The weather is nice today.' }, 'mausam kaisa hai');
  check('a short, safe reply in the call script is kept with its English meaning', o.freeAnswer && o.freeAnswer.en === 'The weather is nice today.');
  o = tp({ intents: ['flyToMoon', 'yes'], items: [{ sku: 'P999', product: 'xyz' }], bareQty: -3, switchTo: 'fr' }, 'haan');
  check('unknown intents, codes, bad numbers and languages are ignored', !o.parsed.intents.has('flyToMoon') && o.parsed.items.length === 0 && o.parsed.bareQty === null && !o.parsed.switchTo);
  {
    // "bada dabba": the rules read "the big one of these"; the AI picking another pack must not skip that question
    const text = 'naariyal tel wala bada dabba 6 piece';
    const rules = parse(text).items.find((x) => x.matches && !Array.isArray(x.matches));
    const other = rules && rules.matches.list.find((m) => m.SKU_ID !== rules.matches.pick.SKU_ID);
    o = other && tp({ intents: [], items: [{ sku: other.SKU_ID, product: 'naariyal tel wala bada dabba', qty: 6 }] }, text);
    check('a size word ("bada dabba") keeps the rules\' "big one?" question when the AI picks another pack',
      o && o.parsed.items[0] && !Array.isArray(o.parsed.items[0].matches) && o.parsed.items[0].qty === 6);
  }
  {
    // live AI run: "chalo theek hai, baaki aap dekh lo, itna hi" read as "accept your suggestion" while
    // "the big one = 1 litre?" was open, after the opening offer was refused -> must not bring the offer back
    const d = new Conversation({ catalog: cat, planner, retailerId: 'R027', common, packs });
    d.start(); d.respond('haan'); d.respond('nahi wo sab nahi, naariyal tel wala bada dabba 6 piece');
    const q = LLM.toParsed({ intents: ['yes', 'acceptSuggestion', 'done'], items: [] }, 'chalo theek hai, baaki aap dekh lo, itna hi', d);
    d.respond('chalo theek hai, baaki aap dekh lo, itna hi', { parsed: q.parsed });
    const got = d.tools.state.cart.map((l) => l.sku + 'x' + l.qty).join(' ');
    check('AI "accept suggestion" during a size question = yes to it; the refused offer stays out', got === 'P003x6', got);
  }
  check('the AI is told never to call the shopkeeper by a name', /Do not call the shopkeeper by any name/.test(LLM.buildTalkPrompt('Hello', 'Hello', 'haan', c).system));
  check('model JSON is found even inside extra text', JSON.stringify(LLM.readJSON('Sure! ```json\n{"intents":["yes"]}\n```')) === '{"intents":["yes"]}');
}

// =============================================================================================
section('7. Sales behaviour (talks like a salesperson, from the shop\'s own history)');
{
  const cart = (c) => Object.fromEntries(c.tools.state.cart.map((l) => [l.sku, l.qty]));
  // Opening offer = the last order of the most overdue products, with how long ago.
  let r = call('R063', ['haan']);
  const pl = planner.plan('R063');
  check('opening repeats the last order, with how many days ago', r.c.pending.type === 'pitch' &&
    r.c.pending.items.every((i, k) => i.qty === pl.pitch[k].repeatQty) && r.last.en.includes(`about ${Math.min(...pl.pitch.map((l) => l.daysSince))} days ago`), r.last.en);
  // "What should I take?" -> what is due from their history; "yes" adds it.
  r = call('R063', ['haan', 'Saffola Gold 5 litre 12 bhej do', 'aur kya lena chahiye mujhe?', 'haan']);
  check('"what should I take?" -> due products from history, "yes" adds them', r.turns[3].en.startsWith('Going by your past orders') && Object.keys(cart(r.c)).length > 1, r.said);
  // "What did I buy last time?"
  r = call('R063', ['haan', 'pichli baar maine kya liya tha?']);
  check('"what did I buy last time?" -> the last order, then "same again?"', /Your last order, about \d+ days ago/.test(r.last.en) && r.c.pending.type === 'pitch', r.last.en);
  // "What else do you have?" -> brands + one product picked for the shop, with margin and peer share
  r = call('R013', ['haan', 'aur kya hai aapke paas?']);
  check('"what else do you have?" -> brands + one product for this shop with margin', r.last.en.includes('We have Parachute') && /% of shops like yours/.test(r.last.en) && r.c.pending.type === 'crossSell', r.last.en);
  // Price answers include the shopkeeper's margin.
  r = call('R063', ['haan', 'Parachute 500 ml ka rate kya hai?']);
  check('price answer gives billing price, MRP and margin per piece', /176 rupees.*MRP 220 rupees.*earn 44 rupees/.test(r.last.en), r.last.en);
  // Before the read-back: one reminder of a usual product they did not order; "yes" adds it.
  r = call('R063', ['haan', 'nahi, Parachute 500 ml 10 bhej do', 'bas itna hi', 'haan']);
  check('"that\'s all" -> one reminder of a usual product from last time, "yes" adds it', r.turns[3].en.startsWith('Last time you also took') && Object.keys(cart(r.c)).length === 2, r.said);
  // A much bigger quantity than usual is checked once before it is written.
  r = call('R063', ['haan', 'Saffola Gold 5 litre 300 bhej do']);
  check('300 when the shop usually takes 12 -> asked to confirm, nothing ordered yet', r.c.pending.type === 'bigQty' && !r.c.tools.state.cart.length, r.last.en);
  // A number inside a complaint is not an order.
  r = call('R063', ['haan', 'Saffola Gold 5 litre 12 bhej do', 'last week 2 bottle toot ke aaye the']);
  check('"2 bottles came broken" logs a complaint and does not change the order', cart(r.c).P007 === 12 && r.sum.complaints.length === 1, r.said);

  // The sentence that made a keyword bot end the call with "no order": big coconut oil "dabba", 6 pieces.
  r = call('R027', ['haan ji bolo, kaun bol raha hai?', 'bhaiya woh jo naariyal tel wala bada dabba hota hai na, usme se thoda bhej do, 6 piece', 'haan']);
  check('"yes, who is this?" -> says who is calling, then the offer', /^I am Marico Mitra/.test(r.turns[1].en), r.turns[1].en);
  check('"naariyal tel wala bada dabba ... 6 piece" -> big coconut oil confirmed, 6 pieces ordered', /By the big one, do you mean Parachute 1 litre/.test(r.turns[2].en) && cart(r.c).P003 === 6, r.said);

  // "OK, that's all" while asked "anything else?" ends the order, it is not "yes, more".
  r = call('R063', ['haan', 'nahi, Parachute 500 ml 10 bhej do', 'chalo theek hai, baaki aap dekh lo, itna hi']);
  check('"theek hai ... itna hi" at "anything else?" -> wraps up, not "what would you like?"', ['remind', 'crossSell', 'confirm'].includes(r.c.pending && r.c.pending.type), r.last.en);

  // Same product, second pack said with only its size: "Parachute 500 ml 12 aur 200 ml 8".
  r = call('R027', ['haan ji', 'nahi, Parachute 500 ml 12 aur 200 ml 8 bhej do', 'bas itna hi', 'haan']);
  check('"Parachute 500 ml 12 aur 200 ml 8" -> both packs; "bas itna hi" during the stock question asks it again, then closes',
    cart(r.c).P002 === 8 && cart(r.c).P001 === 11 && r.c.pending && r.c.pending.type !== 'anythingElse' && !r.c.ended, r.said);
  // Short names in speech, packs of one product said together; the order panel keeps full names.
  {
    const d = new Conversation({ catalog: cat, planner, retailerId: 'R027', common, packs, lang: 'hi' });
    d.start(); d.respond('haan'); d.respond('Parachute 500 ml 10 aur Parachute 200 ml 8');
    const t = d.respond('bas itna hi'); const rb = d.respond('nahi');
    check('spoken lines use short names grouped by brand ("Parachute 500 ml 10 पीस और 200 ml 8 पीस")', /Parachute 500 ml 10 पीस और 200 ml 8 पीस/.test(rb.text), rb.text);
    check('the order panel keeps the full product names', rb.cart.some((l) => l.name === 'Parachute Coconut Oil 500 ml'));
  }
  // "Same as last time" with many products: count and total, not every product read out.
  r = call('R042', ['haan ji', 'same as last time bhej do']);
  check('a long list just added is said as a count and total', /^Done, all \d+ products are added\. Your order so far comes to \d+ rupees/.test(r.last.en), r.last.en);

  // Short yes / no the way shopkeepers say it (typed, or as the mic writes it), in Hindi and Marathi.
  {
    const confirmed = (rid, w) => { const c = new Conversation({ catalog: cat, planner, retailerId: rid, common, packs }); c.start(); c.respond(w); return !c.ended && c.pending && c.pending.type !== 'identity'; };
    const yesWords = ['ho', 'हो', 'होय', 'हो हो', 'ho bola', 'barobar', 'बरोबर', 'ji', 'जी', 'hmm', 'हम्म', 'हां', 'हाँ जी', 'हो मी बोलतोय', 'हां मैं ही बोल रहा हूं'];
    const missed = yesWords.filter((w) => !confirmed('R008', w));
    check('short yes words in Hindi/Marathi confirm the shop (ho, हो, होय, बरोबर, ji, hmm, ...)', !missed.length, missed.join(', '));
    const said = ['na', 'ना', 'नाही', 'नको'].filter((w) => { const c = new Conversation({ catalog: cat, planner, retailerId: 'R008', common, packs }); c.start(); c.respond(w); return !c.ended; });
    check('short no words at "am I speaking with ...?" end the call (wrong person)', !said.length, said.join(', '));
    check('"ho" inside a Hindi sentence is not a yes ("kya ho gaya")', !parse('kya ho gaya').intents.has('yes'));
    check('the shop named back, even misheard into Hindi letters, confirms it', confirmed('R008', 'ओम पटेल जनरल स्टोर राजेश सीसी बोलता है'));
    const c = new Conversation({ catalog: cat, planner, retailerId: 'R008', common, packs }); c.start();
    const t1 = c.respond('ओम'), t2 = c.respond('क्या'), t3 = c.respond('कौन सा');
    check('not understood at the start: ask again, then "just say yes or no", then a callback (no endless loop)',
      /^Just to check/.test(t1.en) && /Please just say yes or no/.test(t2.en) && c.ended && c.summary().callback && c.summary().callback.reason === 'line_unclear', [t1.en, t2.en, t3.en].join(' | '));
  }

  // ---- the 4 bugs found by testing the live page (9 Dec) ----
  // 1. A product question left open is asked again before the read-back, never dropped.
  r = call('R063', ['haan', 'Saffola 5 litre 2 bhejo aur Parachute bada wala 3', 'price kya hai saffola ka?', 'theek hai, aur kuch nahi']);
  check('bug 1: the open "big Parachute = 1 litre?" is answered, and the order has it', cart(r.c).P003 === 3 || r.turns.slice(3).some((t) => /1 litre/.test(t.en) && t.pending), r.said);
  // 2. A price question on a brand uses the pack already in the order.
  check('bug 2: "Saffola price?" with Saffola Gold 5 litre in the order -> its price, not "which one?"', /Saffola Gold 5 litre is 820 rupees/.test(r.turns[3].en), r.turns[3].en);
  // 3 + 4. Second product of a sentence kept while the first one's size is asked; a new quantity is acknowledged.
  r = call('R063', ['haan', 'send 10 Parachute 100ml and 2 dozen Livon', 'make parachute 15', '500 ml', 'thats all']);
  check('bug 4: "make Parachute 15" during the size question -> "15 pieces", size asked again', /^Sure, 15 pieces\. Parachute Coconut Oil comes in/.test(r.turns[3].en), r.turns[3].en);
  check('bug 3: the Livon from the same sentence is not lost', r.turns.slice(4).some((t) => /Livon/.test(t.en)) && cart(r.c).P001 === 15, r.said);
}

// =============================================================================================
section('8. What the voice is given (no symbols read out, brand names in the language\'s script, smooth pieces)');
{
  const ST = require(R('voice/speech_text.js'));
  let all = true, bad = '';
  for (const lang of LANGS) {
    // every agent line of every language, with sample values
    const P = packs[lang];
    const sample = { shop: 'Test Store', items: [{ name: 'Saffola Gold 5 litre', qty: 12 }], days: 9, name: 'Parachute Coconut Oil 500 ml',
      qty: 3, price: 176, mrp: 220, margin: 44, peerShare: 42, usual: 12, family: 'Parachute Coconut Oil', sizes: ['200 ml', '500 ml'],
      names: ['A', 'B'], lines: [{ name: 'Livon Serum 50 ml', qty: 2 }], total: 1640, available: 5, short: 2, alts: [], when: 'x', units: 4, count: 1 };
    for (const k of Object.keys(P.say)) {
      const out = P.say[k](sample);
      for (const line of [].concat(out)) {
        const pieces = ST.forVoice(line, P.locale), said = pieces.join(' ');
        // allowed: commas (a pause) and a full stop / "?" ending each sentence; nothing else
        const badMark = /[!:;%₹"]/.test(said) || /[?.।](?!\s|$)/.test(said.replace(/\d\.\d/g, '')) || pieces.some((x) => x.length > 160);
        if (badMark || (lang !== 'en' && /saffola|parachute|livon/i.test(said))) { all = false; bad = `${lang}.${k}: ${said}`; }
      }
    }
  }
  check('every line of every language: no symbols left, short pieces, brand names in the script', all, bad);
  check('"42%" is said as a word', ST.forVoice('42% of shops', 'en-IN')[0] === '42 percent of shops.' && ST.forVoice('42% दुकानें', 'hi-IN')[0] === '42 प्रतिशत दुकानें।');
  check('Tamil: "Livon" ends without an extra vowel', ST.forVoice('Livon', 'ta-IN')[0] === 'லிவோந்.');
  {
    const v = ST.forVoice('नमस्ते! मैं Marico Mitra बोल रही हूँ, Marico की AI सहायक। क्या मेरी बात Gupta Stores से हो रही है?', 'hi-IN');
    check('sentences joined into one smooth piece; comma kept as a pause; a question keeps "?"', v.length === 1 &&
      v[0] === 'नमस्ते। मैं मैरिको मित्रा बोल रही हूँ, मैरिको की एआई सहायक। क्या मेरी बात Gupta Stores से हो रही है?', JSON.stringify(v));
  }
  // Last resort when the browser's Hindi voice skips Devanagari: the same line in Latin letters
  const lat = ST.forVoice('नमस्ते! मैं Marico Mitra बोल रही हूँ। क्या इस बार भी उतना ही भेज दूँ? मार्जिन 20% है', 'hi-IN', { latin: true });
  check('Hindi in Latin letters for a voice that cannot read Devanagari', JSON.stringify(lat) ===
    JSON.stringify(['namaste. main Marico Mitra bol rahi hoon. kya is baar bhi utna hi bhej doon? margin 20 pratishat hai.']), JSON.stringify(lat));
  check('Latin letters: the final and middle "a" is dropped as Hindi does (karte, samajhte, sahaayak)', ST.toLatin('करते समझते सहायक') === 'karte samajhte sahaayak', ST.toLatin('करते समझते सहायक'));
}

// =============================================================================================
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log('Failed:\n  ' + failures.join('\n  ')); process.exit(1); }
