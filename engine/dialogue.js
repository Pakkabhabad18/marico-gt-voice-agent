/* ------------------------------------------------------------------------------------------
 * engine/dialogue.js — runs one phone call, turn by turn
 *
 *   const call = new Conversation({ catalog, planner, retailerId, packs, common });
 *   call.start()             -> the agent's greeting
 *   call.respond("text")     -> the agent's reply to what the retailer said
 *
 * Each turn:
 *   1. understand the sentence (engine/understand.js, or the LLM in LLM mode — same output shape)
 *   2. handle things in a fixed order of importance:
 *        do-not-call > wrong person > busy / human > complaint, discount, market news (logged,
 *        call continues) > products and quantities > answers to the open question > questions
 *   3. change the order ONLY through the guarded tools (engine/tools.js)
 *   4. build the reply from the language file's lines, plus the same reply in English for the screen
 *
 * "pending" is the question the agent is waiting on (which size? how many? shall I confirm?).
 * Short answers like "15", "yes" or "the small one" are read against it. After any side question
 * or off-topic remark, the agent answers it and then asks the pending question again (steer back).
 * ------------------------------------------------------------------------------------------ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./tools.js'), require('./understand.js'));
  else { root.GT = root.GT || {}; root.GT.Conversation = factory(root.GT.Tools, root.GT.Understand); }
})(typeof self !== 'undefined' ? self : this, function (Tools, Understand) {
  'use strict';

  // Language names in the workbook -> our codes.
  const LANG_CODE = { English: 'en', Hindi: 'hi', Tamil: 'ta', Telugu: 'te', Kannada: 'kn', Malayalam: 'ml', Marathi: 'mr', Gujarati: 'gu', Bengali: 'bn', Odia: 'or', Assamese: 'as' };

  class Conversation {
    constructor(o) {
      this.cat = o.catalog;
      this.common = o.common;
      this.packs = o.packs;                                   // { en: {...}, hi: {...}, ... }
      this.plan = o.planner.plan(o.retailerId);
      this.r = this.plan.retailer;
      this.tools = new Tools(o.catalog, o.retailerId, { now: o.now });
      this.lang = o.lang || LANG_CODE[this.r.Preferred_Language] || 'en';
      if (!this.packs[this.lang]) this.lang = 'en';
      this.pending = null;          // the open question, e.g. { type: 'askQty', sku: 'P001' }
      this.focus = null;            // the product we last talked about ("make it 15" applies here)
      this.queue = [];              // more products from the same sentence, handled after the current question
      this.crossSellDone = false;   // one cross-sell per call, never repeated
      this.ended = false;
      this.transcript = [];         // [{who, text, en, lang}]
      this.lastAgent = null;
    }

    // ---------- reply building ----------

    pack(code) { return this.packs[code || this.lang] || this.packs.en; }

    // Collect lines for this turn: each part is [lineKey, params]. Rendered in the call language + English.
    _begin() { this.parts = []; this.logStart = this.tools.log.length; }
    _say(key, params) { this.parts.push([key, params || {}]); }
    _render(code) {
      const P = this.pack(code), E = this.packs.en;
      return this.parts.map(([k, p]) => (k === '__free' ? (code === 'en' && p.en ? p.en : p.text) : (P.say[k] || E.say[k])(this._localise(p, code)))).join(' ');
    }
    // Product names stay as on the pack ("Parachute Coconut Oil 500 ml"); only the call language changes.
    // A callback time is kept raw ("today 17:00", "15:00-17:00") and each language file words it.
    _localise(p, code) {
      if (!p.whenRaw) return p;
      const P = this.pack(code);
      return Object.assign({}, p, { when: (P.when || this.packs.en.when)(p.whenRaw) });
    }

    _finish(extra) {
      const turn = {
        who: 'agent', lang: this.lang, text: this._render(this.lang), en: this._render('en'),
        tools: this.tools.log.slice(this.logStart), ended: this.ended, pending: this.pending && this.pending.type,
        cart: this.tools.lines(), total: this.tools.total(), mode: (extra && extra.mode) || 'rules',
      };
      this.transcript.push(turn);
      this.lastAgent = this.parts.slice();
      return turn;
    }

    // Ask a question and remember that we are waiting for its answer.
    _ask(pending, key, params) { this.pending = pending; this._say(key, params); }

    // Repeat the open question (used after side questions and off-topic remarks).
    _reask() {
      const p = this.pending;
      if (!p) return this._say('anythingElse');
      const name = p.sku ? this.cat.label(p.sku) : null;
      switch (p.type) {
        case 'identity': return this._say('greetAsk', { shop: this.r.Retailer_Name });
        case 'pitch': return this._say('pitchAgain', { items: p.items });
        case 'correct': return this._say('changeWhat');
        case 'askQty': return this._say('askQty', { name, usual: p.usual });
        case 'whichPack': return this._say('whichPack', { family: p.family, sizes: p.options.map((s) => this.cat.product(s).Pack_Size) });
        case 'whichProduct': return this._say('whichProduct', { names: p.options.map((s) => this.cat.label(s)) });
        case 'confirmPick': return this._say('confirmPick', { name });
        case 'overStock': return this._say('overStock', { name, available: p.available, short: p.asked - p.available });
        case 'unitClarify': return this._say('boxUnits', { name });
        case 'crossSell': return this._say('crossSell', this.plan.crossSell);
        case 'confirm': return this._say('confirmAsk');
        case 'checkHeard': return this._say('checkHeard', { items: p.items.map((i) => ({ qty: i.qty, name: this.cat.label(i.sku) })) });
        case 'whichForQty': return this._say('whichForQty', { qty: p.qty });
        default: return this._say(p.type === 'order' ? 'askOrder' : 'anythingElse');
      }
    }

    // ---------- call start ----------

    start() {
      this._begin();
      // Identity first: nothing about the shop's history is said until the person confirms (CS15).
      this._ask({ type: 'identity' }, 'greet', { shop: this.r.Retailer_Name });
      return this._finish();
    }

    // Opening offer after the person is confirmed: the planner's due products and quantities.
    _pitch() {
      const items = this.plan.pitch.map((l) => ({ sku: l.sku, qty: l.suggested, name: l.name }));
      if (items.length) this._ask({ type: 'pitch', items }, 'pitch', { items });
      else this._ask({ type: 'order' }, 'nothingDue');
    }

    // ---------- main entry ----------

    /* respond(text, opts)
     *   opts.parsed      use this parsed turn instead of the rule parser (LLM mode)
     *   opts.freeAnswer  LLM's answer to an off-topic question (said before steering back)
     *   opts.confidence  speech-to-text confidence 0..1; low confidence -> repeat back before acting (CS18) */
    respond(text, opts) {
      opts = opts || {};
      this.transcript.push({ who: 'retailer', text, lang: this.lang });
      this._begin();
      if (this.ended) { this._say('goodbye'); return this._finish(); }
      const p = opts.parsed || this.understand(text);
      this._handle(p, text, opts);
      if (!this.parts.length) this._say('notUnderstood');
      return this._finish({ mode: opts.parsed ? 'llm' : 'rules' });
    }

    understand(text) {
      return Understand.parse(text, { lang: this.lang, common: this.common, packs: this.packs, catalog: this.cat });
    }

    /* True when the rules found nothing they can act on: in Auto mode the app then asks the LLM. */
    isUnclear(p) {
      const I = p.intents;
      return !p.items.length && p.bareQty === null && !p.sizeOnly && !p.switchTo && I.size === 0;
    }

    _end(key, params, outcome) {
      this._say(key, params);
      this.tools.end_call(outcome);
      this.pending = null;
      this.ended = true;
    }

    _when(p) { return p.time || this.r.Preferred_Calling_Window; }

    _handle(p, text, opts) {
      const I = p.intents, T = this.tools;
      const pend = this.pending ? this.pending.type : null;

      // 0. Language switch: answer in the new language from this turn on, keep everything else (CS05).
      if (p.switchTo && this.packs[p.switchTo] && p.switchTo !== this.lang) {
        this.lang = p.switchTo;
        this._say('switched', { langName: this.pack().name });  // English meaning names the new language
        const onlySwitch = !p.items.length && p.bareQty === null && [...I].every((k) => ['yes', 'greeting', 'thanks'].includes(k));
        if (onlySwitch && !I.has('yes')) { this._reask(); return; }
      }

      // 1. Requests that end the call, most serious first.
      if (I.has('dnc')) { T.set_dnc(text); return this._end('dnc', {}, 'do_not_call'); }
      if (I.has('wrongPerson') || (pend === 'identity' && I.has('no') && !I.has('yes') && !p.items.length)) {
        T.verify_identity('wrong_person');
        return this._end('wrongPerson', {}, 'wrong_person');      // nothing about the shop is said (CS15)
      }
      if (I.has('ownerAway') && pend === 'identity') {
        T.verify_identity('proxy');
        T.schedule_callback(this._when(p), 'owner_not_available');
        return this._end('ownerAway', { whenRaw: this._when(p) }, 'callback');
      }
      if (I.has('human')) {
        T.request_human(text);
        if (I.has('complaint')) T.log_complaint(text);
        return this._end('human', { whenRaw: this._when(p) }, 'human_escalation');   // never obstruct (CS10)
      }
      if (I.has('busy') && !p.items.length) {
        T.schedule_callback(this._when(p), 'retailer_busy');
        return this._end('busy', { whenRaw: this._when(p) }, 'callback');           // no order pushed (CS02)
      }

      // 2. Identity: a "yes", a greeting back, or simply starting to order confirms the shop.
      if (pend === 'identity') {
        if (I.has('yes') || I.has('greeting') || p.items.length || I.has('price') || I.has('stockQ')) {
          T.verify_identity('yes');
          this.pending = null;
          if (!p.items.length && !I.has('price') && !I.has('stockQ') && !I.has('complaint') && !I.has('notInterested') && !I.has('stockedUp')) return this._pitch();
        } else if (I.has('notInterested')) {
          return this._end('notInterested', {}, 'no_order');
        } else if (I.has('whoAreYou')) {
          this._say('whoAmI'); return this._reask();
        } else {
          return this._reask();
        }
      }

      // 3. Things we record and then carry on with the call.
      if (I.has('complaint')) T.log_complaint(text);
      if (I.has('competitor')) T.log_insight(text, 'competitor');
      // "Dabur is giving a scheme" is market news, not a discount request for us.
      const discountAsk = I.has('discount') && (!I.has('competitor') || !!p.conditional);
      if (discountAsk) T.request_discount(text, this.focus);
      const sideKeys = [];
      if (I.has('complaint')) sideKeys.push(['complaint']);
      if (discountAsk) sideKeys.push(p.conditional ? ['discountCond', { qty: p.conditional.elseQty }] : ['discount']);
      if (I.has('competitor') && !I.has('stockedUp') && !I.has('notInterested')) sideKeys.push(['insight']);
      for (const [k, prm] of sideKeys) this._say(k, prm);

      // 4. Low speech-recognition confidence: repeat back what we heard before changing the order (CS18).
      if (typeof opts.confidence === 'number' && opts.confidence < 0.6 && p.items.some((i) => i.qty !== null)) {
        const items = p.items.filter((i) => i.qty !== null && Array.isArray(i.matches) && i.matches.length === 1)
          .map((i) => ({ sku: i.matches[0].SKU_ID, qty: i.qty }));
        if (items.length) return this._ask({ type: 'checkHeard', items }, 'checkHeard', { items: items.map((i) => ({ qty: i.qty, name: this.cat.label(i.sku) })) });
      }

      // 5. Cancel / not interested / stocked up.
      if (I.has('cancelOrder')) { if (T.state.cart.length) T.clear_cart(); this._say('cancelled'); return this._ask({ type: 'order' }, 'anythingElse'); }
      if ((I.has('notInterested') || I.has('stockedUp')) && !p.items.length && p.bareQty === null) {
        if (I.has('stockedUp') && !I.has('competitor')) T.log_insight(text, 'stocked_up');
        if (I.has('competitor')) this._say('insight');
        if (!T.state.cart.length) return this._end(I.has('stockedUp') ? 'stockedUp' : 'notInterested', {}, 'no_order');
        return this._readBack();                       // they already ordered something: confirm that, nothing more
      }

      // 6. "Same as last time" / "send what you suggested" / "yes" to the opening offer.
      // "Yes, what you suggested" while a cross-sell or confirm question is open is a plain yes,
      // not a request to add the opening pitch again.
      if (I.has('acceptSuggestion') && pend && pend !== 'pitch' && T.state.cart.length) { I.delete('acceptSuggestion'); I.add('yes'); }
      const acceptPitch = I.has('acceptSuggestion') || I.has('sameAsLast') || (pend === 'pitch' && I.has('yes') && !I.has('no') && !I.has('vague') && !p.items.length && p.bareQty === null);
      if (acceptPitch && (pend === 'pitch' || I.has('sameAsLast') || I.has('acceptSuggestion'))) {
        // "what you suggested" wins over "same as last time" if a sentence somehow has both
        const src = I.has('sameAsLast') && !I.has('acceptSuggestion') ? this.plan.pitch.map((l) => ({ sku: l.sku, qty: l.last }))
          : (this.pending && this.pending.items) || this.plan.pitch.map((l) => ({ sku: l.sku, qty: l.suggested }));
        this.pending = null;
        this._addMany(src);
        if (!p.items.length) return this._afterAdd();
      }

      // 7. Products mentioned in this sentence.
      if (p.items.length) {
        this.queue = p.items.slice();
        return this._drainQueue(I);
      }

      // 8. Short answers to the open question.
      if (pend && this._answerPending(p, I)) return;

      // 9. A quantity on its own: applies to the product in focus ("15 kar do" -> CS04).
      if (p.bareQty !== null) {
        if (p.bareUnit === 'box') return this._ask({ type: 'unitClarify', sku: this.focus }, 'boxUnits', { name: this.focus && this.cat.label(this.focus) });
        if (this.focus) return this._setQty(this.focus, p.bareQty, I, true);
        return this._ask({ type: 'whichForQty', qty: p.bareQty }, 'whichForQty', { qty: p.bareQty });
      }

      // 10. "A few more than last time": never guess a number (CS11).
      // ("aur kuch nahi" = "nothing more" also contains "kuch" = "some", so "done"/"no" win.)
      if (I.has('vague') && !I.has('done') && !I.has('no')) {
        const sku = this.focus || (this.plan.pitch[0] && this.plan.pitch[0].sku);
        const line = sku && this.plan.lines.find((l) => l.sku === sku);
        if (sku) this.pending = { type: 'askQty', sku };
        return this._say('vague', { name: sku && this.cat.label(sku), last: line && line.last });
      }

      // 11. "That's all" / "no" to "anything else?" -> one cross-sell, then read back.
      if (I.has('done') || (I.has('no') && ['anythingElse', 'order', 'pitch'].includes(pend))) return this._wrapUp(pend === 'pitch' && !T.state.cart.length);

      // 12. Questions.
      const answered = this._answerQuestion(p, I);
      if (answered === 'repeat') return;
      if (answered) { this._reask(); return; }

      // 13. Small talk and anything else: answer briefly, then back to the order.
      if (sideKeys.length) return this._reask();
      if (I.has('howAreYou')) { this._say('howAreYou'); return this._reask(); }
      if (I.has('thanks')) { this._say('thanks'); return this._reask(); }
      if (I.has('greeting') || I.has('yes')) return this._reask();
      if (opts.freeAnswer) {   // a string, or {text, en} with the English meaning for the screen
        this.parts.push(['__free', typeof opts.freeAnswer === 'string' ? { text: opts.freeAnswer } : opts.freeAnswer]);
        return this._reask();
      }
      if (p.switchTo) return this._reask();
      this._say(text.trim().split(/\s+/).length >= 4 ? 'offTopic' : 'notUnderstood');
      this._reask();
    }


    // ---------- order lines ----------

    // Add several (sku, qty) lines, capped at stock, and say what was added.
    _addMany(list) {
      const added = [];
      for (const it of list) {
        const avail = this.tools.check_stock(it.sku).units;
        const qty = Math.min(it.qty, avail);
        if (qty >= 1 && this.tools.set_line(it.sku, qty).ok) added.push({ qty, name: this.cat.label(it.sku) });
        this.focus = it.sku;
      }
      if (added.length) this._say('added', { items: added });
    }

    // Work through the products of one sentence; stop at the first one that needs a question.
    _drainQueue(I) {
      const added = [];
      while (this.queue.length) {
        const it = this.queue.shift();
        const res = this._resolveItem(it, I, added);
        if (res === 'asked') { if (added.length) this.parts.splice(this.parts.length - 1, 0, ['added', { items: added }]); return; }
      }
      if (added.length) this._say('added', { items: added });
      if (I.has('done')) return this._wrapUp(false);
      // A change made during the read-back is followed by a fresh full read-back (CS17).
      if (this._wasConfirming) { this._wasConfirming = false; if (!this.pending || ['confirm', 'correct', 'anythingElse'].includes(this.pending.type)) return this._readBack(); }
      if (added.length) return this._afterAdd();
      if (!this.parts.length) this._reask();
    }

    /* One product mention -> one exact product -> set its quantity.
     * Returns 'asked' when a question had to be asked (which size? how many? ...). */
    _resolveItem(it, I, added) {
      const m = it.matches;
      if (this.pending && ['confirm', 'correct'].includes(this.pending.type)) this._wasConfirming = true;   // a correction during read-back (CS17)
      // Which product exactly?
      if (!Array.isArray(m)) {                                   // "small Parachute": propose and confirm (CS12)
        return this._askQ({ type: 'confirmPick', sku: m.pick.SKU_ID, options: m.list.map((x) => x.SKU_ID), qty: it.qty, unit: it.unit, large: !!it.q.large },
          it.q.large ? 'confirmPickLarge' : 'confirmPick', { name: this.cat.label(m.pick.SKU_ID) });
      }
      if (!m.length) {
        if (it.q.size) {
          const fam = this.cat.match(Object.assign({}, it.q, { size: null }));
          const list = Array.isArray(fam) ? fam : fam.list;
          if (list.length) return this._askQ({ type: 'whichPack', options: list.map((x) => x.SKU_ID), family: this._family(list), qty: it.qty, unit: it.unit },
            'noSuchSize', { family: this._family(list), sizes: list.map((x) => x.Pack_Size) });
        }
        return this._askQ({ type: 'order' }, 'unknownProduct');
      }
      if (m.length > 1) {
        const fam = this._family(m);
        const sameName = m.every((x) => x.Product_Name === m[0].Product_Name);
        if (sameName) return this._askQ({ type: 'whichPack', options: m.map((x) => x.SKU_ID), family: fam, qty: it.qty, unit: it.unit }, 'whichPack', { family: fam, sizes: m.map((x) => x.Pack_Size) });
        return this._askQ({ type: 'whichProduct', options: m.map((x) => x.SKU_ID), qty: it.qty, unit: it.unit }, 'whichProduct', { names: m.map((x) => this.cat.label(x.SKU_ID)) });
      }
      const sku = m[0].SKU_ID;
      this.focus = sku;
      return this._withSku(sku, it.qty, it.unit, I, added);
    }

    _askQ(pending, key, params) { this._ask(pending, key, params); return 'asked'; }

    // We know the product; now the quantity.
    _withSku(sku, qty, unit, I, added) {
      const name = this.cat.label(sku);
      if (I.has('remove')) {
        const r = this.tools.remove_line(sku);
        if (r.ok) this._say('removed', { name });
        return 'done';
      }
      if (unit === 'box') return this._askQ({ type: 'unitClarify', sku }, 'boxUnits', { name });        // CS07
      if (unit === 'fraction') return this._askQ({ type: 'askQty', sku }, 'fraction', {});
      if (qty === null) {
        // A question about the product ("price of Livon 100 ml?") is answered, not turned into an order line.
        if (I.has('price') || I.has('stockQ') || I.has('sizes')) { this._answerAbout(sku, I); return this._reaskOrDone(); }
        if (I.has('vague')) {
          const line = this.plan.lines.find((l) => l.sku === sku);
          return this._askQ({ type: 'askQty', sku }, 'vague', { name, last: line && line.last });
        }
        const line = this.plan.lines.find((l) => l.sku === sku);
        return this._askQ({ type: 'askQty', sku, usual: line && line.usual }, 'askQty', { name, usual: line && line.usual });
      }
      return this._setQty(sku, qty, I, false, added);
    }

    _reaskOrDone() { if (!this.queue.length) this._reask(); return 'asked'; }

    // Try to set the quantity; turn a refusal from the tool into the right question.
    _setQty(sku, qty, I, standalone, added) {
      const name = this.cat.label(sku);
      const before = this.tools.state.cart.find((l) => l.sku === sku);
      // Same quantity as already in the order: nothing changes (no tool call, no "changed" line,
      // and a read-back the shopkeeper already heard stays valid).
      const same = before && before.qty === qty;
      const r = same ? { ok: true } : this.tools.set_line(sku, qty);
      if (r.ok) {
        this.pending = this.pending && ['askQty', 'unitClarify', 'overStock', 'whichForQty', 'confirmPick', 'whichPack', 'whichProduct', 'checkHeard'].includes(this.pending.type) ? null : this.pending;
        if (same) { /* nothing to say */ }
        else if (before) this._say('updated', { name, qty });                          // 10 -> 15 replaces (CS04)
        else if (added) added.push({ qty, name }); else this._say('added', { items: [{ qty, name }] });
        if (standalone) { if (this.pending && ['confirm', 'correct'].includes(this.pending.type)) return this._readBack(); return this._afterAdd(); }
        return 'done';
      }
      if (r.error === 'over_stock') return this._askQ({ type: 'overStock', sku, available: r.available, asked: qty }, 'overStock', { name, available: r.available, short: qty - r.available }); // CS13
      if (r.error === 'out_of_stock') {                                                 // CS03
        const alts = this.cat.substitutes(this.tools.dist, sku, 2);
        this._say('outOfStock', { name, alts: alts.map((s) => this.cat.label(s)) });
        if (alts.length) return this._askQ({ type: 'oosAlt', sku, alts, qty }, 'anythingElse');
        return this._askQ({ type: 'anythingElse' }, 'anythingElse');
      }
      return this._askQ({ type: 'askQty', sku }, 'askQty', { name });
    }

    // After something was added: next question is "anything else?".
    _afterAdd() { this._ask({ type: 'anythingElse' }, 'anythingElse'); }

    // Retailer is done adding: offer the one cross-sell (if any, once), else read back.
    _wrapUp(declinedPitch) {
      const cs = this.plan.crossSell;
      const T = this.tools;
      if (!T.state.cart.length) {
        if (declinedPitch) return this._ask({ type: 'order' }, 'askOrder');
        return this._end('notInterested', {}, 'no_order');
      }
      if (cs && !this.crossSellDone && !T.state.cart.some((l) => l.sku === cs.sku) && T.check_stock(cs.sku).units >= cs.qty) {
        this.crossSellDone = true;
        return this._ask({ type: 'crossSell' }, 'crossSell', cs);                    // CS14
      }
      return this._readBack();
    }

    _readBack() {
      const T = this.tools;
      if (!T.state.cart.length) return this._ask({ type: 'order' }, 'emptyOrder');
      const rb = T.read_back();
      this._ask({ type: 'confirm', version: rb.version }, 'readBack', { lines: rb.lines.map((l) => ({ qty: l.qty, name: l.name })), total: rb.total });
    }

    _family(list) {
      const names = [...new Set(list.map((x) => x.Product_Name))];
      return names.length === 1 ? names[0] : list[0].Brand;
    }

    // ---------- answers to the open question ----------

    /* Returns true if the sentence was an answer to the pending question. */
    _answerPending(p, I) {
      const P = this.pending, T = this.tools;
      if (!P) return false;                     // no open question (e.g. after a side answer): nothing to answer
      const yes = I.has('yes') && !I.has('no'), no = I.has('no') && !I.has('yes');
      switch (P.type) {
        case 'pitch':
          if (no) { this._say('crossSellNo'); this._ask({ type: 'order' }, 'askOrder'); return true; }
          return false;
        case 'askQty': case 'unitClarify': case 'whichForQty':
          if (p.bareQty !== null && p.bareUnit !== 'box') {
            const sku = P.sku || this.focus;
            if (!sku) return false;
            this.pending = null;
            this._setQty(sku, p.bareQty, I, true);
            return true;
          }
          if (no && P.type === 'askQty') { this.pending = null; this._afterAdd(); return true; }
          return false;
        case 'whichPack': case 'whichProduct': case 'confirmPick': {
          let sku = null;
          const opts = P.options;
          if (P.type === 'confirmPick' && yes) sku = P.sku;
          else if (p.sizeOnly) { const hit = opts.find((s) => this.cat.product(s).pack.base === p.sizeOnly.base && this.cat.product(s).pack.kind === p.sizeOnly.kind); sku = hit || null; }
          else if (p.bareQty !== null) {
            // "500" said as the size; or "1" / "2" meaning the first / second option
            const hit = opts.find((s) => this.cat.product(s).pack.amount === p.bareQty);
            if (hit) sku = hit; else if (opts.length > 1 && p.bareQty >= 1 && p.bareQty <= opts.length && Number.isInteger(p.bareQty) && P.qty !== null) sku = opts[p.bareQty - 1];
          } else if (p.items.length === 0) {
            const t = p.tokens;
            const W = this.common.PRODUCT_WORDS;
            if (t.some((w) => W.small.includes(w))) sku = opts[0];
            else if (t.some((w) => W.large.includes(w))) sku = opts[opts.length - 1];
          }
          if (P.type === 'confirmPick' && no) { this._ask({ type: 'whichPack', options: opts, family: this._family(opts.map((s) => this.cat.product(s))), qty: P.qty, unit: P.unit }, 'whichPack', { family: this._family(opts.map((s) => this.cat.product(s))), sizes: opts.map((s) => this.cat.product(s).Pack_Size) }); return true; }
          if (!sku) return false;
          this.pending = null;
          this.focus = sku;
          const added = [];
          const r = this._withSku(sku, P.qty, P.unit, I, added);
          if (added.length) this._say('added', { items: added });
          if (r !== 'asked') { if (this.queue.length) return this._drainQueue(I), true; this._afterAdd(); }
          return true;
        }
        case 'overStock':
          if (yes) {
            this.pending = null;
            T.set_line(P.sku, P.available);
            T.log_backorder(P.sku, P.asked - P.available);
            this._say('added', { items: [{ qty: P.available, name: this.cat.label(P.sku) }] });
            this._say('backorder', { short: P.asked - P.available, name: this.cat.label(P.sku) });
            this._afterAdd();
            return true;
          }
          if (p.bareQty !== null) { this.pending = null; this._setQty(P.sku, p.bareQty, I, true); return true; }
          if (no) { this.pending = null; this._afterAdd(); return true; }
          return false;
        case 'oosAlt':
          if (yes) {
            const alt = P.alts[0];
            this.focus = alt;
            this.pending = null;
            if (P.qty) return this._setQty(alt, P.qty, I, true), true;
            this._ask({ type: 'askQty', sku: alt }, 'altAskQty', { name: this.cat.label(alt) });
            return true;
          }
          if (no) { this.pending = null; this._say('crossSellNo'); this._afterAdd(); return true; }
          return false;
        case 'crossSell': {
          const cs = this.plan.crossSell;
          if (yes || p.bareQty !== null) {
            this.pending = null;
            const r = T.set_line(cs.sku, p.bareQty !== null ? p.bareQty : cs.qty);
            if (r.ok) this._say('added', { items: [{ qty: r.after, name: cs.name }] });
            this._readBack();
            return true;
          }
          if (no || I.has('done') || I.has('notInterested')) { this.pending = null; this._say('crossSellNo'); this._readBack(); return true; }
          return false;
        }
        case 'confirm':
          if (yes || I.has('done') && !no) {
            const r = T.confirm_order(true);
            if (r.ok) { this._end('confirmed', { total: r.total }, 'order_placed'); return true; }
            this._readBack();                   // the order changed or stock moved: read back again
            return true;
          }
          if (no) { this._ask({ type: 'correct' }, 'changeWhat'); return true; }
          if (p.bareQty !== null) {             // "make it 15" during read-back
            if (this.focus || T.state.cart.length === 1) { this._setQty(this.focus || T.state.cart[0].sku, p.bareQty, I, false); this._readBack(); return true; }
          }
          return false;
        case 'checkHeard':
          if (yes) { this.pending = null; this._addMany(P.items); this._afterAdd(); return true; }
          if (no) { this.pending = null; this._ask({ type: 'order' }, 'notUnderstood'); return true; }
          return false;
        case 'correct':
          if (p.bareQty !== null && (this.focus || T.state.cart.length === 1)) { this._setQty(this.focus || T.state.cart[0].sku, p.bareQty, I, false); this._readBack(); return true; }
          if (no || I.has('done') || yes) { this._readBack(); return true; }
          return false;
        case 'anythingElse': case 'order':
          if (yes && !p.items.length) { this._ask({ type: 'order' }, 'askOrder'); return true; }
          return false;
        default:
          return false;
      }
    }

    // ---------- questions ----------

    _answerAbout(sku, I) {
      const name = this.cat.label(sku);
      if (I.has('price')) { const pr = this.tools.get_price(sku); this._say('price', { name, price: pr.billing, mrp: pr.mrp }); }
      if (I.has('stockQ')) {
        const s = this.tools.check_stock(sku);
        if (s.units <= 0) this._say('outOfStock', { name, alts: this.cat.substitutes(this.tools.dist, sku, 2).map((x) => this.cat.label(x)) });
        else if (s.status === 'Low' || s.units < 20) this._say('lowStock', { name, units: s.units });
        else this._say('inStock', { name });
      }
      if (I.has('sizes') && !I.has('price')) {
        const p = this.cat.product(sku);
        const fam = this.cat.products.filter((x) => x.Product_Name === p.Product_Name);
        this._say('sizes', { family: p.Product_Name, sizes: fam.map((x) => x.Pack_Size) });
      }
    }

    /* Questions without a product named: about the product in focus, the order, delivery, payment, the agent. */
    _answerQuestion(p, I) {
      let did = false;
      if ((I.has('price') || I.has('stockQ')) && !I.has('discount') && this.focus) { this._answerAbout(this.focus, I); did = true; }
      if (I.has('total')) { this._say('total', { total: this.tools.total(), count: this.tools.state.cart.length }); did = true; }
      if (I.has('delivery')) { this._say('delivery'); did = true; }
      if (I.has('credit')) { this._say('credit'); did = true; }
      if (I.has('whoAreYou')) { this._say('whoAmI'); did = true; }
      if (I.has('repeat') && this.lastAgent) { this.parts.push(...this.lastAgent); return 'repeat'; }
      return did;
    }

    // Everything the screen and the order system need at the end.
    summary() { return Object.assign(this.tools.summary(), { language_end: this.lang, turns: this.transcript.length }); }
  }

  Conversation.LANG_CODE = LANG_CODE;
  return Conversation;
});
