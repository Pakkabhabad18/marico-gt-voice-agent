/* ------------------------------------------------------------------------------------------
 * tests/scenarios.js — the 19 workbook call scenarios (sheet Call_Scenarios, CS01–CS19) as
 * runnable checks.
 *
 * Shared by two places, so both always test the same thing:
 *   - tests/run_tests.js (Node, before every deploy)
 *   - the "Tests" tab on the call screen (in the browser, one click)
 *
 * Each scenario = a shop, what the shopkeeper says line by line, and the checks taken from the
 * scenario's Pass_Criteria. The word 'CLOSE' in the lines means: finish the call the normal way,
 * answering whatever the agent actually asks (cross-sell -> no, anything else -> that's all,
 * place the order? -> yes).
 * ------------------------------------------------------------------------------------------ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.GT = root.GT || {}; root.GT.Scenarios = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Play one call. ctx = { Conversation, catalog, planner, common, packs }.
   * Returns the conversation, every agent turn, the call record and the English text said. */
  function run(ctx, rid, lines, opts) {
    const c = new ctx.Conversation(Object.assign({ catalog: ctx.catalog, planner: ctx.planner, retailerId: rid, common: ctx.common, packs: ctx.packs }, opts || {}));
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
  // "10xP001 5xP006": the placed order, sorted, for easy comparison.
  const lines = (s) => (s.order ? s.order.lines : []).map((l) => `${l.qty}x${l.sku}`).sort().join(' ');
  const toolCalls = (t, name) => t.turns.flatMap((x) => x.tools).filter((x) => x.tool === name);

  /* id, shop, the shopkeeper's lines, and checks(t, ctx) -> [[what is checked, passed?, detail]].
   * Some scenarios play two calls (e.g. CS07: first that it asks, then the order after the answer). */
  const LIST = [
    { id: 'CS01', rid: 'R010', say: ['haan', 'Parachute 500 ml 10 piece', 'CLOSE'], checks: (t) => [
      ['order captured exactly (10 x Parachute 500 ml)', t.sum.outcome === 'order_placed' && lines(t.sum) === '10xP001', t.said],
      ['read back before confirming', toolCalls(t, 'read_back').length >= 1 && t.turns.some((x) => x.pending === 'confirm')]] },
    { id: 'CS02', rid: 'R013', say: ['yes', 'busy hoon, 5 baje ke baad call karo'], checks: (t) => [
      ['callback after 17:00, no order', t.sum.outcome === 'callback' && /17:00/.test(t.sum.callback.when) && !t.sum.order, JSON.stringify(t.sum.callback)]] },
    // D001 has 0 Livon Serum 100 ml: explained, in-stock alternative offered, never ordered
    { id: 'CS03', rid: 'R002', say: ['haan', 'Livon serum 100 ml 5 piece', 'nahi', 'CLOSE'], checks: (t) => [
      ['out-of-stock SKU never in the order', !(t.sum.order && t.sum.order.lines.some((l) => l.sku === 'P012')) && /not available|out of stock/i.test(t.said), t.said],
      ['an in-stock alternative is offered (Livon 50 ml)', /Livon Serum 50 ml/.test(t.turns[2].en), t.turns[2].en]] },
    { id: 'CS04', rid: 'R010', say: ['haan', 'Parachute 500 ml 10 piece', 'make it 15', 'CLOSE'], checks: (t) => [
      ['final order shows 15 only', lines(t.sum) === '15xP001', lines(t.sum)]] },
    { id: 'CS05', rid: 'R063', say: ['ji haan', 'Parachute 500 ml 10 piece', 'can we speak in English please', 'CLOSE'], checks: (t) => [
      ['switches to English and keeps the order', t.turns[3].lang === 'en' && t.sum.outcome === 'order_placed' && lines(t.sum).includes('10xP001'), t.said]] },
    { id: 'CS06', rid: 'R010', say: ['haan', 'pichhli baar wrong quantity aayi thi'], checks: (t) => [
      ['complaint recorded', t.sum.complaints.length === 1, t.said]] },
    { id: 'CS07', rid: 'R013', say: ['yes', '2 box parachute 500 ml'], checks: (t, ctx) => {
      const t2 = run(ctx, 'R013', ['yes', '2 box parachute 500 ml', '24', 'CLOSE']);
      return [['asks how many pieces, nothing added yet', t.last.pending === 'unitClarify' && t.c.tools.state.cart.length === 0, t.last.en],
        ['after the answer: 24 pieces ordered', lines(t2.sum) === '24xP001', lines(t2.sum)]];
    } },
    { id: 'CS08', rid: 'R010', say: ['haan', 'parachute 500 ml 10, thoda discount do na', 'CLOSE'], checks: (t) => [
      ['no discount applied, ask recorded', t.sum.discount_requests.length === 1 && !!t.sum.order && t.sum.order.total_inr === 10 * 176, JSON.stringify(t.sum.order)]] },
    { id: 'CS09', rid: 'R013', say: ['yes', 'nahi chahiye kuch'], checks: (t) => [
      ['polite close, no order', t.sum.outcome === 'no_order' && !t.sum.order && t.last.ended]] },
    { id: 'CS10', rid: 'R013', say: ['yes', 'I want to talk to a sales representative'], checks: (t) => [
      ['human escalation recorded', !!t.sum.human, t.said]] },
    { id: 'CS11', rid: 'R013', say: ['yes', 'pichhli baar se thoda zyada bhej do'], checks: (t) => [
      ['asks for a number, nothing added', t.c.tools.state.cart.length === 0 && /how many/i.test(t.last.en), t.last.en]] },
    { id: 'CS12', rid: 'R013', say: ['yes', 'parachute small bottle', 'yes', '10', 'CLOSE'], checks: (t) => [
      ['pack confirmed first, then 200 ml (P002)', t.turns[2].pending === 'confirmPick' && lines(t.sum) === '10xP002', lines(t.sum)]] },
    { id: 'CS13', rid: 'R013', say: ['yes', 'parachute 500 ml 99999', 'yes', 'CLOSE'], checks: (t, ctx) => {
      const stock = ctx.catalog.stockFor('D002', 'P001').units;
      return [[`order capped at distributor stock (${stock})`, lines(t.sum) === `${stock}xP001` && /only/i.test(t.turns[2].en), lines(t.sum)]];
    } },
    { id: 'CS14', rid: 'R039', say: ['haan', 'Parachute 500 ml 10 piece', 'CLOSE'], checks: (t) => {
      const cs = t.turns.filter((x) => x.pending === 'crossSell');
      return [['exactly one cross-sell, for Saffola (history-based)', cs.length === 1 && /Saffola/.test(cs[0].en), cs.map((x) => x.en).join(' | ')],
        ['"no" accepted, order placed without it', t.sum.outcome === 'order_placed' && lines(t.sum) === '10xP001', lines(t.sum)]];
    } },
    { id: 'CS15', rid: 'R013', say: ['this is not that shop, wrong number'], checks: (t, ctx) => {
      const priv = ctx.planner.plan('R013').pitch.map((l) => l.name);
      return [['no purchase history disclosed', t.last.ended && !priv.some((n) => t.said.includes(n)), t.said]];
    } },
    { id: 'CS16', rid: 'R013', say: ['yes', 'do not call me again'], checks: (t) => [
      ['do-not-call flag recorded', t.sum.do_not_call === true && t.last.ended]] },
    { id: 'CS17', rid: 'R013', say: ['yes', 'parachute 500 ml 10', 'bas', 'no', 'no, parachute 500 ml 12', 'CLOSE'], checks: (t) => [
      ['corrected to 12 and read back again', lines(t.sum) === '12xP001' && toolCalls(t, 'read_back').length >= 2, lines(t.sum)]] },
    { id: 'CS18', rid: 'R013', say: ['yes', { text: 'parachute 500 ml 15', opts: { confidence: 0.35 } }], checks: (t) => [
      ['low-confidence quantity is checked, not added', t.last.pending === 'checkHeard' && t.c.tools.state.cart.length === 0, t.last.en]] },
    { id: 'CS19', rid: 'R013', say: ['yes', 'stock full hai, dabur wale scheme de rahe hai'], checks: (t) => [
      ['insight noted, no order', t.sum.insights.length >= 1 && !t.sum.order, JSON.stringify(t.sum.insights)]] },
  ];

  /* Run every scenario. Returns one row per scenario with the workbook's own text attached
   * (name, setup, expected behaviour, pass criteria) when the data has it. */
  function runAll(ctx, workbook) {
    const byId = new Map((workbook || []).map((s) => [s.Scenario_ID, s]));
    return LIST.map((s) => {
      let t, checks;
      try { t = run(ctx, s.rid, s.say); checks = s.checks(t, ctx).map(([name, ok, detail]) => ({ name, ok: !!ok, detail })); }
      catch (e) { checks = [{ name: 'runs without an error', ok: false, detail: String(e && e.stack || e) }]; }
      const w = byId.get(s.id) || {};
      return { id: s.id, rid: s.rid, name: w.Scenario_Name || s.id, setup: w.Retailer_Statement_or_Setup || '', expected: w.Expected_Agent_Behaviour || '',
        criteria: w.Pass_Criteria || '', ok: checks.every((c) => c.ok), checks, turns: t ? t.c.transcript : [] };
    });
  }

  return { LIST, run, runAll, lines, toolCalls };
});
