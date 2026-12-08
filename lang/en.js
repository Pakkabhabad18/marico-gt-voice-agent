/* ------------------------------------------------------------------------------------------
 * lang/en.js — English: the agent's lines + English words
 *
 * Every language file has the same shape:
 *   code / name / locale   language code, display name, speech locale for the browser voice
 *   words                  extra words this language adds to lang/common.js (yes, no, numbers...)
 *   say                    every sentence the agent can speak, as small functions that fill in
 *                          names and numbers. The dialogue picks WHICH line; numbers always come
 *                          from the tools, so a line can never contain an invented price.
 * The English lines are also shown on screen under every other language as the "English meaning".
 * ------------------------------------------------------------------------------------------ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.GT = root.GT || {}; root.GT.lang = root.GT.lang || {}; root.GT.lang.en = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // "10 Parachute Coconut Oil 500 ml" and "A, B and C"
  const item = (l) => `${l.qty} ${l.name}`;
  const join = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const rs = (n) => `${n} rupees`;
  // Callback time: "today 17:00" -> "today after 17:00"; "15:00-17:00" (shop's preferred window) -> "between 15:00 and 17:00"
  const when = (w) => {
    let m = w.match(/^(\d\d:\d\d)-(\d\d:\d\d)$/);
    if (m) return `between ${m[1]} and ${m[2]}`;
    m = w.match(/^(today|tomorrow)(?: (.+))?$/);
    if (!m) return w;
    const part = { morning: 'morning', afternoon: 'afternoon', evening: 'evening' }[m[2]];
    const day = m[1] === 'today' ? (part ? 'this' : 'today') : 'tomorrow';
    if (!m[2]) return day;
    return part ? `${day} ${part}` : `${day} after ${m[2]}`;
  };

  return {
    code: 'en', name: 'English', native: 'English', locale: 'en-IN',
    words: {
      intents: {
        howAreYou: ['how are you', 'how r u', 'how is it going'],
        thanks: ['thank you', 'thanks', 'thank u'],
      },
    },
    item, join, rs, when,
    say: {
      // --- opening and identity (no shop data is shared until the person confirms) ---
      greet: (p) => `Hello! This is Marico's AI ordering assistant. Am I speaking with ${p.shop}?`,
      greetAsk: (p) => `Just to check, am I speaking with ${p.shop}?`,
      wrongPerson: () => `Sorry for the trouble, I must have the wrong number. Have a good day.`,
      ownerAway: (p) => `No problem. I will call back ${p.when} to speak with the owner. Thank you.`,

      // --- the pitch, built from the pre-call plan ---
      pitch: (p) => `Thank you! Your usual stock may be running low. Shall I send ${join(p.items.map(item))}?`,
      pitchAgain: (p) => `Shall I send ${join(p.items.map(item))}?`,
      nothingDue: () => `Thank you! What would you like to order today?`,
      askOrder: () => `Which products and how many pieces would you like?`,

      // --- building the order ---
      added: (p) => `Noted: ${join(p.items.map(item))}.`,
      updated: (p) => `Changed ${p.name} to ${p.qty} pieces.`,
      removed: (p) => `Removed ${p.name}.`,
      cancelled: () => `Okay, I have cleared the order.`,
      askQty: (p) => `How many pieces of ${p.name}?` + (p.usual ? ` You usually take ${p.usual}.` : ''),
      whichPack: (p) => `${p.family} comes in ${join(p.sizes)}. Which one?`,
      whichProduct: (p) => `Which one do you mean: ${join(p.names)}?`,
      confirmPick: (p) => `By the small one, do you mean ${p.name}?`,
      confirmPickLarge: (p) => `By the big one, do you mean ${p.name}?`,
      noSuchSize: (p) => `${p.family} does not come in that size. It comes in ${join(p.sizes)}. Which one?`,
      unknownProduct: () => `Sorry, which product was that? We have Parachute, Saffola, Livon, Set Wet and Nihar.`,
      whichForQty: (p) => `${p.qty} pieces of which product?`,
      boxUnits: (p) => `I can only take the order in pieces, as I don't have the box size${p.name ? ' for ' + p.name : ''}. How many pieces should I put?`,
      fraction: () => `I can only take whole pieces. How many pieces?`,
      vague: (p) => `How many pieces exactly${p.name ? ' of ' + p.name : ''}?` + (p.last ? ` Last time it was ${p.last}.` : ''),
      overStock: (p) => `Your distributor has only ${p.available} pieces of ${p.name} right now. Shall I put ${p.available}, and note the remaining ${p.short} to follow up later?`,
      outOfStock: (p) => `${p.name} is out of stock at your distributor right now.` + (p.alts && p.alts.length ? ` I can offer ${join(p.alts)} instead, if that helps.` : ''),
      altAskQty: (p) => `How many pieces of ${p.name}?`,
      backorder: (p) => `I have noted ${p.short} more of ${p.name} to follow up when stock arrives.`,
      anythingElse: () => `Anything else?`,
      checkHeard: (p) => `Sorry, the line was not clear. Did you say ${join(p.items.map(item))}?`,

      // --- one cross-sell, once, easy to refuse ---
      crossSell: (p) => `One suggestion: shops like yours also do well with ${p.name}, ${rs(p.price)} each. Shall I add ${p.qty}?`,
      crossSellNo: () => `No problem.`,

      // --- read-back and confirmation ---
      readBack: (p) => `Let me repeat your order: ${join(p.lines.map(item))}. Total ${rs(p.total)} at billing price. Shall I place the order?`,
      confirmAsk: () => `Shall I place the order?`,
      confirmed: (p) => `Your order is placed. Your distributor will deliver it as usual. Thank you, have a good day!`,
      changeWhat: () => `Sure, what should I change?`,
      emptyOrder: () => `There is nothing in the order yet. What would you like?`,

      // --- the retailer's other needs ---
      busy: (p) => `No problem, I will call you back ${p.when}. Thank you!`,
      notInterested: () => `Okay, no problem. Thank you for your time, have a good day!`,
      stockedUp: () => `Understood, you have enough stock. I will check with you next time. Thank you!`,
      insight: () => `Thanks for telling me, I will pass that to our sales team.`,
      complaint: () => `Sorry about that. I have recorded your complaint and our sales officer will call you to sort it out.`,
      human: (p) => `Sure. I have asked our sales officer to call you back ${p.when}.`,
      dnc: () => `Understood. We will not call this number again. Sorry for the trouble.`,
      discount: () => `I can't offer any extra discount on this call, but I have noted your request for the sales officer.`,
      discountCond: (p) => `I can't offer a discount, so I will go with ${p.qty} pieces as you said.`,

      // --- questions ---
      price: (p) => `${p.name} is ${rs(p.price)} per piece for you` + (p.mrp ? `, MRP ${rs(p.mrp)}.` : '.'),
      inStock: (p) => `Yes, ${p.name} is available.`,
      lowStock: (p) => `${p.name} is available, but only ${p.units} pieces are left with your distributor.`,
      sizes: (p) => `${p.family} comes in ${join(p.sizes)}.`,
      total: (p) => (p.count ? `So far ${p.count} ${p.count === 1 ? 'item' : 'items'}, total ${rs(p.total)}.` : `Nothing is in the order yet.`),
      delivery: () => `The order goes to your distributor right after this call, and they deliver on their usual schedule.`,
      credit: () => `Payment terms stay the same as with your distributor. I can't change them on this call.`,
      whoAmI: () => `I am Marico's AI ordering assistant, calling to take your order. I can also connect you to a sales officer.`,
      howAreYou: () => `I am fine, thank you!`,
      thanks: () => `You are welcome!`,
      offTopic: () => `Sorry, I can only help with your Marico order on this call.`,
      notUnderstood: () => `Sorry, I didn't catch that. Could you say it again?`,
      switched: (p) => `Sure, I will speak in ${(p && p.langName) || 'English'}.`,
      goodbye: () => `Thank you, have a good day!`,
      filler: () => `One moment please.`,
    },
  };
});
