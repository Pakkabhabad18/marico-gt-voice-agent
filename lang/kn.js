/* lang/kn.js — Kannada. Same shape as lang/en.js (see the notes there).
 * Words list both Kannada script and Kannada typed in English letters ("houdu", "kalisi"). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.GT = root.GT || {}; root.GT.lang = root.GT.lang || {}; root.GT.lang.kn = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const item = (l) => `${l.name} ${l.qty} ಪೀಸ್`;
  const join = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' ಮತ್ತು ' + a[a.length - 1]);
  const rs = (n) => `${n} ರೂಪಾಯಿ`;
  const when = (w) => {
    let m = w.match(/^(\d\d:\d\d)-(\d\d:\d\d)$/);
    if (m) return `${m[1]} ರಿಂದ ${m[2]} ರ ನಡುವೆ`;
    m = w.match(/^(today|tomorrow)(?: (.+))?$/);
    if (!m) return w;
    const day = m[1] === 'today' ? 'ಇವತ್ತು' : 'ನಾಳೆ';
    const part = { morning: 'ಬೆಳಿಗ್ಗೆ', afternoon: 'ಮಧ್ಯಾಹ್ನ', evening: 'ಸಂಜೆ' }[m[2]];
    if (!m[2]) return day;
    return part ? `${day} ${part}` : `${day} ${m[2]} ರ ನಂತರ`;
  };

  return {
    code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', locale: 'kn-IN',
    words: {
      intents: {
        yes: ['ಹೌದು', 'ಸರಿ', 'ಓಕೆ', 'ಆಯ್ತು', 'ಕಳಿಸಿ', 'ಕಳುಹಿಸಿ', 'ಹಾಕಿ', 'ಹೇಳಿ', 'houdu', 'howdu', 'aaytu', 'aytu', 'kalisi', 'haaki', 'heli'],
        no: ['ಇಲ್ಲ', 'ಬೇಡ', 'illa', 'beda'],
        done: ['ಅಷ್ಟೇ', 'ಸಾಕು', 'ಬೇರೆ ಏನೂ ಬೇಡ', 'ashte', 'saaku', 'saku', 'bere enu beda'],
        busy: ['ಬಿಸಿ', 'ಆಮೇಲೆ ಕಾಲ್ ಮಾಡಿ', 'ಟೈಮ್ ಇಲ್ಲ', 'aamele call', 'amele call', 'time illa'],
        notInterested: ['ಏನೂ ಬೇಡ', 'ಆರ್ಡರ್ ಬೇಡ', 'enu beda', 'order beda'],
        stockedUp: ['ಸ್ಟಾಕ್ ಇದೆ', 'ಮಾಲು ಇದೆ', 'stock ide', 'maalu ide'],
        human: ['ಮನುಷ್ಯರ ಜೊತೆ', 'ಸೇಲ್ಸ್‌ಮ್ಯಾನ್', 'ಮ್ಯಾನೇಜರ್', 'manushyara jothe'],
        dnc: ['ಕಾಲ್ ಮಾಡಬೇಡಿ', 'ಫೋನ್ ಮಾಡಬೇಡಿ', 'ಮತ್ತೆ ಕಾಲ್ ಮಾಡಬೇಡಿ', 'call madbedi', 'phone madbedi'],
        complaint: ['ದೂರು', 'ಕಂಪ್ಲೇಂಟ್', 'ತಪ್ಪು', 'ಕಡಿಮೆ ಬಂತು', 'ಒಡೆದು', 'ಲೀಕ್', 'ಹಾಳಾಗಿದೆ', 'kadime bantu', 'tappu'],
        discount: ['ಡಿಸ್ಕೌಂಟ್', 'ರಿಯಾಯಿತಿ', 'ರೇಟ್ ಕಡಿಮೆ', 'rate kadime'],
        wrongPerson: ['ರಾಂಗ್ ನಂಬರ್', 'ತಪ್ಪು ನಂಬರ್', 'ಇಲ್ಲಿ ಯಾರೂ ಇಲ್ಲ', 'naanu alla'],
        ownerAway: ['ಓನರ್ ಇಲ್ಲ', 'ಮಾಲೀಕರು ಇಲ್ಲ', 'ಹೊರಗೆ ಹೋಗಿದ್ದಾರೆ', 'owner illa'],
        vague: ['ಸ್ವಲ್ಪ ಜಾಸ್ತಿ', 'ಸ್ವಲ್ಪ', 'swalpa jaasti', 'swalpa'],
        sameAsLast: ['ಕಳೆದ ಸಲದ ಹಾಗೆ', 'ಹೋದ ಸಲ ಹಾಗೆ', 'hoda sala haage'],
        acceptSuggestion: ['ನೀವು ಹೇಳಿದ್ದು', 'ಎಲ್ಲಾ ಕಳಿಸಿ', 'ella kalisi'],
        price: ['ಬೆಲೆ', 'ರೇಟ್', 'ಎಷ್ಟು', 'ಎಂಆರ್‌ಪಿ', 'bele', 'eshtu'],
        stockQ: ['ಸ್ಟಾಕ್ ಇದೆಯಾ', 'ಸಿಗುತ್ತಾ', 'ಇದೆಯಾ', 'sigutta', 'ideya'],
        total: ['ಒಟ್ಟು', 'ಟೋಟಲ್', 'ottu'],
        delivery: ['ಡೆಲಿವರಿ', 'ಯಾವಾಗ ಬರುತ್ತೆ', 'yaavaga barutte'],
        credit: ['ಸಾಲ', 'ಕ್ರೆಡಿಟ್', 'ಪೇಮೆಂಟ್', 'saala'],
        whoAreYou: ['ಯಾರು ಮಾತಾಡ್ತಿರೋದು', 'ನೀವು ಯಾರು', 'ರೋಬೋ', 'neevu yaaru'],
        sizes: ['ಯಾವ ಸೈಜ್', 'ಸೈಜ್', 'yaava size'],
        competitor: ['ಬೇರೆ ಕಂಪನಿ', 'ಸ್ಕೀಮ್ ಕೊಡ್ತಿದ್ದಾರೆ', 'ಆಫರ್ ಕೊಡ್ತಿದ್ದಾರೆ', 'bere company'],
        remove: ['ತೆಗೆಯಿರಿ', 'ತೆಗೆದುಬಿಡಿ', 'tegeyiri'],
        cancelOrder: ['ಆರ್ಡರ್ ಕ್ಯಾನ್ಸಲ್', 'ಎಲ್ಲಾ ಕ್ಯಾನ್ಸಲ್'],
        repeat: ['ಮತ್ತೆ ಹೇಳಿ', 'ಅರ್ಥ ಆಗಲಿಲ್ಲ', 'matte heli'],
        greeting: ['ನಮಸ್ಕಾರ', 'ನಮಸ್ತೆ', 'ಹಲೋ', 'namaskara'],
        howAreYou: ['ಹೇಗಿದ್ದೀರಾ', 'hegiddira', 'hegideera'],
        thanks: ['ಧನ್ಯವಾದ', 'ಥ್ಯಾಂಕ್ಸ್', 'dhanyavada'],
        otherwise: ['ಇಲ್ಲಾಂದ್ರೆ', 'ಇಲ್ಲದಿದ್ರೆ', 'illandre'],
      },
      numbers: { 'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5, 'ಆರು': 6, 'ಏಳು': 7, 'ಎಂಟು': 8, 'ಒಂಬತ್ತು': 9, 'ಹತ್ತು': 10, 'ಹನ್ನೆರಡು': 12, 'ಹದಿನೈದು': 15, 'ಇಪ್ಪತ್ತು': 20, 'ಇಪ್ಪತ್ತೈದು': 25, 'ಮೂವತ್ತು': 30, 'ನಲವತ್ತು': 40, 'ಐವತ್ತು': 50, 'ನೂರು': 100,
        ondu: 1, eradu: 2, mooru: 3, naalku: 4, aidu: 5, elu: 7, entu: 8, ombattu: 9, hattu: 10, hanneradu: 12, hadinaidu: 15, ippattu: 20, moovattu: 30, nalavattu: 40, aivattu: 50, nooru: 100 },
      units: { piece: ['ಪೀಸ್', 'ಪ್ಯಾಕೆಟ್', 'ಬಾಟಲ್'], box: ['ಬಾಕ್ಸ್', 'ಡಬ್ಬ', 'ಪೆಟ್ಟಿಗೆ'], litre: ['ಲೀಟರ್'], ml: ['ಎಂಎಲ್', 'ಮಿಲಿ'], kg: ['ಕೆಜಿ', 'ಕಿಲೋ'], g: ['ಗ್ರಾಂ'] },
      brand: { 'ಪ್ಯಾರಾಚೂಟ್': 'Parachute', 'ಪ್ಯಾರಾಶೂಟ್': 'Parachute', 'ಪ್ಯಾರಾಚುಟ್': 'Parachute', 'ಸಫೋಲಾ': 'Saffola', 'ಸಫೊಲಾ': 'Saffola', 'ಲಿವಾನ್': 'Livon', 'ಲಿವೋನ್': 'Livon', 'ನಿಹಾರ್': 'Nihar', 'ಸೆಟ್ ವೆಟ್': 'Set Wet' },
      line: { 'ಗೋಲ್ಡ್': 'gold', 'ಆಕ್ಟಿವ್': 'active', 'ಓಟ್ಸ್': 'oats', 'ಮಸಾಲಾ': 'masala', 'ಜೇನು': 'honey', 'ಸೀರಮ್': 'serum', 'ಜೆಲ್': 'gel', 'ಡಿಯೋ': 'deodorant', 'ಕ್ರೀಮ್': 'cream', 'ಪೀನಟ್ ಬಟರ್': 'peanut', 'ಜಾಸ್ಮಿನ್': 'jasmine', 'ಮಲ್ಲಿಗೆ': 'jasmine', 'ಅಲೋವೆರಾ': 'aloe' },
      category: { 'ತೆಂಗಿನ ಎಣ್ಣೆ': 'coconut oil', 'kobbari enne': 'coconut oil', 'tengina enne': 'coconut oil', 'ಕೊಬ್ಬರಿ ಎಣ್ಣೆ': 'coconut oil', 'ಅಡುಗೆ ಎಣ್ಣೆ': 'edible oil', 'aduge enne': 'edible oil' },
      small: ['ಚಿಕ್ಕ', 'ಸಣ್ಣ', 'chikka', 'sanna'], large: ['ದೊಡ್ಡ', 'dodda'],
      joiners: ['ಮತ್ತು', 'ಆಮೇಲೆ', 'mattu'],
      switchTo: { kn: ['kannada alli maatadi', 'kannadalli', 'ಕನ್ನಡದಲ್ಲಿ'], en: ['english alli maatadi', 'englishalli'] },
    },
    item, join, rs, when,
    say: {
      greet: (p) => `ನಮಸ್ಕಾರ! ನಾನು Marico ದ AI ಆರ್ಡರ್ ಸಹಾಯಕಿ. ${p.shop} ಅವರ ಜೊತೆ ಮಾತಾಡ್ತಿದ್ದೀನಾ?`,
      greetAsk: (p) => `ಒಮ್ಮೆ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಬೇಕು, ಇದು ${p.shop} ಅಲ್ವಾ?`,
      wrongPerson: () => `ಕ್ಷಮಿಸಿ, ತಪ್ಪು ನಂಬರ್‌ಗೆ ಕರೆ ಮಾಡಿದ ಹಾಗಿದೆ. ಶುಭ ದಿನ!`,
      ownerAway: (p) => `ಪರವಾಗಿಲ್ಲ. ಮಾಲೀಕರ ಜೊತೆ ಮಾತಾಡಲು ${p.when} ಮತ್ತೆ ಕರೆ ಮಾಡ್ತೀನಿ. ಧನ್ಯವಾದ.`,
      pitch: (p) => `ಧನ್ಯವಾದ! ನಿಮ್ಮ ಸಾಮಾನ್ಯ ಸ್ಟಾಕ್ ಮುಗಿಯುವ ಸಮಯ ಬಂದಿರಬಹುದು. ${join(p.items.map(item))} ಕಳಿಸಲಾ?`,
      pitchAgain: (p) => `${join(p.items.map(item))} ಕಳಿಸಲಾ?`,
      nothingDue: () => `ಧನ್ಯವಾದ! ಇವತ್ತು ಏನು ಆರ್ಡರ್ ಮಾಡಬೇಕು?`,
      askOrder: () => `ಯಾವ ವಸ್ತು, ಎಷ್ಟು ಪೀಸ್ ಬೇಕು?`,
      added: (p) => `ಬರೆದುಕೊಂಡೆ: ${join(p.items.map(item))}.`,
      updated: (p) => `${p.name} ಈಗ ${p.qty} ಪೀಸ್ ಮಾಡಿದೆ.`,
      removed: (p) => `${p.name} ತೆಗೆದುಹಾಕಿದೆ.`,
      cancelled: () => `ಸರಿ, ಆರ್ಡರ್ ಖಾಲಿ ಮಾಡಿದೆ.`,
      askQty: (p) => `${p.name} ಎಷ್ಟು ಪೀಸ್ ಬೇಕು?` + (p.usual ? ` ನೀವು ಸಾಮಾನ್ಯವಾಗಿ ${p.usual} ತಗೊಳ್ತೀರಿ.` : ''),
      whichPack: (p) => `${p.family} ${join(p.sizes)} ಸೈಜ್‌ಗಳಲ್ಲಿ ಬರುತ್ತೆ. ಯಾವುದು ಬೇಕು?`,
      whichProduct: (p) => `ನೀವು ಹೇಳ್ತಿರೋದು ಯಾವುದು: ${join(p.names)}?`,
      confirmPick: (p) => `ಚಿಕ್ಕದು ಅಂದ್ರೆ ${p.name} ಅಲ್ವಾ?`,
      confirmPickLarge: (p) => `ದೊಡ್ಡದು ಅಂದ್ರೆ ${p.name} ಅಲ್ವಾ?`,
      noSuchSize: (p) => `${p.family} ಆ ಸೈಜ್‌ನಲ್ಲಿ ಬರಲ್ಲ. ${join(p.sizes)} ಸೈಜ್‌ಗಳಲ್ಲಿ ಬರುತ್ತೆ. ಯಾವುದು ಬೇಕು?`,
      unknownProduct: () => `ಕ್ಷಮಿಸಿ, ಯಾವ ಪ್ರಾಡಕ್ಟ್? ನಮ್ಮಲ್ಲಿ Parachute, Saffola, Livon, Set Wet, Nihar ಇವೆ.`,
      whichForQty: (p) => `${p.qty} ಪೀಸ್ ಯಾವ ಪ್ರಾಡಕ್ಟ್?`,
      boxUnits: (p) => `${p.name ? p.name + ' ' : ''}ಬಾಕ್ಸ್‌ನಲ್ಲಿ ಎಷ್ಟು ಇರುತ್ತೆ ಅನ್ನೋ ಮಾಹಿತಿ ನನ್ನ ಹತ್ರ ಇಲ್ಲ, ಹಾಗಾಗಿ ಪೀಸ್ ಲೆಕ್ಕದಲ್ಲೇ ತಗೊಳ್ಳಬಹುದು. ಎಷ್ಟು ಪೀಸ್ ಬರೆಯಲಿ?`,
      fraction: () => `ಪೂರ್ತಿ ಪೀಸ್ ಮಾತ್ರ ತಗೊಳ್ಳಬಹುದು. ಎಷ್ಟು ಪೀಸ್?`,
      vague: (p) => `ಸರಿಯಾಗಿ ಎಷ್ಟು ಪೀಸ್${p.name ? ' ' + p.name : ''}?` + (p.last ? ` ಹೋದ ಸಲ ${p.last}.` : ''),
      overStock: (p) => `ನಿಮ್ಮ ಡಿಸ್ಟ್ರಿಬ್ಯೂಟರ್ ಹತ್ರ ಈಗ ${p.name} ${p.available} ಪೀಸ್ ಮಾತ್ರ ಇದೆ. ${p.available} ಬರೆಯಲಾ, ಉಳಿದ ${p.short} ಆಮೇಲೆಗೆ ನೋಟ್ ಮಾಡ್ಕೊಳ್ಳಲಾ?`,
      outOfStock: (p) => `${p.name} ಈಗ ನಿಮ್ಮ ಡಿಸ್ಟ್ರಿಬ್ಯೂಟರ್ ಹತ್ರ ಸ್ಟಾಕ್ ಇಲ್ಲ.` + (p.alts && p.alts.length ? ` ಬೇಕಾದ್ರೆ ಅದರ ಬದಲು ${join(p.alts)} ಕೊಡಬಹುದು.` : ''),
      altAskQty: (p) => `${p.name} ಎಷ್ಟು ಪೀಸ್?`,
      backorder: (p) => `${p.name} ಉಳಿದ ${p.short} ಪೀಸ್, ಸ್ಟಾಕ್ ಬಂದಾಗ ನೋಡಲು ನೋಟ್ ಮಾಡ್ಕೊಂಡೆ.`,
      anythingElse: () => `ಬೇರೆ ಏನಾದ್ರೂ?`,
      checkHeard: (p) => `ಕ್ಷಮಿಸಿ, ಸರಿಯಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ನೀವು ${join(p.items.map(item))} ಅಂದ್ರಾ?`,
      crossSell: (p) => `ಒಂದು ಸಲಹೆ: ನಿಮ್ಮಂತಹ ಅಂಗಡಿಗಳಲ್ಲಿ ${p.name} ಚೆನ್ನಾಗಿ ಮಾರಾಟ ಆಗುತ್ತೆ, ಒಂದಕ್ಕೆ ${rs(p.price)}. ${p.qty} ಪೀಸ್ ಸೇರಿಸಲಾ?`,
      crossSellNo: () => `ಪರವಾಗಿಲ್ಲ.`,
      readBack: (p) => `ನಿಮ್ಮ ಆರ್ಡರ್ ಮತ್ತೆ ಹೇಳ್ತೀನಿ: ${join(p.lines.map(item))}. ಒಟ್ಟು ${rs(p.total)}, ಬಿಲ್ಲಿಂಗ್ ಬೆಲೆಯಲ್ಲಿ. ಆರ್ಡರ್ ಖಚಿತ ಮಾಡಲಾ?`,
      confirmAsk: () => `ಆರ್ಡರ್ ಖಚಿತ ಮಾಡಲಾ?`,
      confirmed: () => `ನಿಮ್ಮ ಆರ್ಡರ್ ಆಗಿದೆ. ಡಿಸ್ಟ್ರಿಬ್ಯೂಟರ್ ಯಾವಾಗಿನಂತೆ ಡೆಲಿವರಿ ಮಾಡ್ತಾರೆ. ಧನ್ಯವಾದ, ಶುಭ ದಿನ!`,
      changeWhat: () => `ಸರಿ, ಏನು ಬದಲಾಯಿಸಬೇಕು?`,
      emptyOrder: () => `ಆರ್ಡರ್‌ನಲ್ಲಿ ಇನ್ನೂ ಏನೂ ಇಲ್ಲ. ಏನು ಬೇಕು?`,
      busy: (p) => `ಪರವಾಗಿಲ್ಲ, ${p.when} ಮತ್ತೆ ಕರೆ ಮಾಡ್ತೀನಿ. ಧನ್ಯವಾದ!`,
      notInterested: () => `ಸರಿ, ಪರವಾಗಿಲ್ಲ. ಸಮಯ ಕೊಟ್ಟಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದ!`,
      stockedUp: () => `ಅರ್ಥ ಆಯ್ತು, ಈಗ ಸ್ಟಾಕ್ ಇದೆ. ಮುಂದಿನ ಸಲ ಮಾತಾಡೋಣ. ಧನ್ಯವಾದ!`,
      insight: () => `ಹೇಳಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದ, ಇದನ್ನು ನಮ್ಮ ಸೇಲ್ಸ್ ತಂಡಕ್ಕೆ ತಿಳಿಸ್ತೀನಿ.`,
      complaint: () => `ಕ್ಷಮಿಸಿ. ನಿಮ್ಮ ದೂರು ದಾಖಲಿಸಿದ್ದೀನಿ, ನಮ್ಮ ಸೇಲ್ಸ್ ಅಧಿಕಾರಿ ಕರೆ ಮಾಡಿ ಸರಿಪಡಿಸ್ತಾರೆ.`,
      human: (p) => `ಖಂಡಿತ. ನಮ್ಮ ಸೇಲ್ಸ್ ಅಧಿಕಾರಿಗೆ ${p.when} ನಿಮಗೆ ಕರೆ ಮಾಡಲು ಹೇಳಿದ್ದೀನಿ.`,
      dnc: () => `ಅರ್ಥ ಆಯ್ತು. ಈ ನಂಬರ್‌ಗೆ ಇನ್ನು ಕರೆ ಮಾಡಲ್ಲ. ತೊಂದರೆಗೆ ಕ್ಷಮಿಸಿ.`,
      discount: () => `ಈ ಕರೆಯಲ್ಲಿ ಹೆಚ್ಚುವರಿ ಡಿಸ್ಕೌಂಟ್ ಕೊಡಲು ಆಗಲ್ಲ, ಆದರೆ ನಿಮ್ಮ ಕೋರಿಕೆಯನ್ನು ಸೇಲ್ಸ್ ಅಧಿಕಾರಿಗಾಗಿ ನೋಟ್ ಮಾಡಿದ್ದೀನಿ.`,
      discountCond: (p) => `ಡಿಸ್ಕೌಂಟ್ ಕೊಡಲು ಆಗಲ್ಲ, ಹಾಗಾಗಿ ನೀವು ಹೇಳಿದ ಹಾಗೆ ${p.qty} ಪೀಸ್ ಬರೆಯುತ್ತಿದ್ದೀನಿ.`,
      price: (p) => `${p.name} ನಿಮಗೆ ಒಂದಕ್ಕೆ ${rs(p.price)}` + (p.mrp ? `, MRP ${rs(p.mrp)}.` : '.'),
      inStock: (p) => `ಹೌದು, ${p.name} ಇದೆ.`,
      lowStock: (p) => `${p.name} ಇದೆ, ಆದರೆ ಡಿಸ್ಟ್ರಿಬ್ಯೂಟರ್ ಹತ್ರ ${p.units} ಪೀಸ್ ಮಾತ್ರ ಉಳಿದಿದೆ.`,
      sizes: (p) => `${p.family} ${join(p.sizes)} ಸೈಜ್‌ಗಳಲ್ಲಿ ಬರುತ್ತೆ.`,
      total: (p) => (p.count ? `ಇಲ್ಲಿಯವರೆಗೆ ${p.count} ವಸ್ತುಗಳು, ಒಟ್ಟು ${rs(p.total)}.` : `ಆರ್ಡರ್‌ನಲ್ಲಿ ಇನ್ನೂ ಏನೂ ಇಲ್ಲ.`),
      delivery: () => `ಈ ಕರೆಯ ನಂತರ ಆರ್ಡರ್ ನಿಮ್ಮ ಡಿಸ್ಟ್ರಿಬ್ಯೂಟರ್‌ಗೆ ಹೋಗುತ್ತೆ, ಅವರು ಯಾವಾಗಿನ ದಿನ ಡೆಲಿವರಿ ಮಾಡ್ತಾರೆ.`,
      credit: () => `ಪೇಮೆಂಟ್ ನಿಯಮಗಳು ಡಿಸ್ಟ್ರಿಬ್ಯೂಟರ್ ಜೊತೆ ಇರುವ ಹಾಗೆಯೇ ಇರುತ್ತವೆ. ಈ ಕರೆಯಲ್ಲಿ ಬದಲಾಯಿಸಲು ಆಗಲ್ಲ.`,
      whoAmI: () => `ನಾನು Marico ದ AI ಆರ್ಡರ್ ಸಹಾಯಕಿ, ನಿಮ್ಮ ಆರ್ಡರ್ ತಗೊಳ್ಳಲು ಕರೆ ಮಾಡಿದ್ದೀನಿ. ಬೇಕಾದ್ರೆ ಸೇಲ್ಸ್ ಅಧಿಕಾರಿ ಜೊತೆ ಸಂಪರ್ಕ ಮಾಡಿಸ್ತೀನಿ.`,
      howAreYou: () => `ನಾನು ಚೆನ್ನಾಗಿದ್ದೀನಿ, ಧನ್ಯವಾದ!`,
      thanks: () => `ಪರವಾಗಿಲ್ಲ!`,
      offTopic: () => `ಕ್ಷಮಿಸಿ, ಈ ಕರೆಯಲ್ಲಿ Marico ಆರ್ಡರ್‌ಗೆ ಮಾತ್ರ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ.`,
      notUnderstood: () => `ಕ್ಷಮಿಸಿ, ಅರ್ಥ ಆಗಲಿಲ್ಲ. ಮತ್ತೆ ಹೇಳ್ತೀರಾ?`,
      switched: () => `ಸರಿ, ಕನ್ನಡದಲ್ಲಿ ಮಾತಾಡ್ತೀನಿ.`,
      goodbye: () => `ಧನ್ಯವಾದ, ಶುಭ ದಿನ!`,
      filler: () => `ಒಂದು ನಿಮಿಷ.`,
    },
  };
});
