/* ------------------------------------------------------------------------------------------
 * voice/speech_text.js — turns a line on screen into a line the VOICE can say well
 *
 *   GT.SpeechText.forVoice("Saffola Gold 5 litre 12 पीस, MRP 220 रुपये?", 'hi-IN')
 *     -> ["सफोला गोल्ड 5 लीटर 12 पीस एमआरपी 220 रुपये"]   (one entry per sentence)
 *
 * Why: an Indian-language voice stumbles on English words inside its own script ("Saffola Gold")
 * and some voices read punctuation out loud ("comma", "question mark"). So, before speaking:
 *   1. brand and pack words are written in the call language's own script
 *      (one Devanagari list; other scripts are made from it, see toScript below)
 *   2. "%" becomes the word for percent; symbols are dropped
 *   3. the line is cut into sentences (each spoken separately = a natural pause), and the
 *      remaining punctuation inside a sentence is removed
 * The screen keeps the original line; only what is spoken changes.
 * ------------------------------------------------------------------------------------------ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.GT = root.GT || {}; root.GT.SpeechText = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Words from the product list (Product_Master) and the agent's lines, in Devanagari.
  // Longer phrases first, so "coconut oil" wins over "oil".
  const WORDS = [
    ['peanut butter', 'पीनट बटर'], ['coconut oil', 'कोकोनट ऑयल'], ['hair gel', 'हेयर जेल'], ['hair cream', 'हेयर क्रीम'],
    ['aloe vera', 'एलो वेरा'], ['set wet', 'सेट वेट'], ['marico', 'मैरिको'], ['mitra', 'मित्रा'], ['parachute', 'पैराशूट'],
    ['saffola', 'सफोला'], ['livon', 'लिवॉन'], ['nihar', 'निहार'], ['naturals', 'नेचुरल्स'], ['advansed', 'एडवांस्ड'],
    ['jasmine', 'जैस्मिन'], ['gold', 'गोल्ड'], ['active', 'एक्टिव'], ['coconut', 'कोकोनट'], ['oil', 'ऑयल'], ['oats', 'ओट्स'],
    ['masala', 'मसाला'], ['honey', 'हनी'], ['serum', 'सीरम'], ['gel', 'जेल'], ['cream', 'क्रीम'], ['deodorant', 'डियोडरंट'],
    ['hair', 'हेयर'], ['litre', 'लीटर'], ['ml', 'एमएल'], ['kg', 'किलो'], ['g', 'ग्राम'], ['mrp', 'एमआरपी'], ['ai', 'एआई'],
    ['ok', 'ओके'],
  ];
  const PERCENT = { en: ' percent', hi: ' प्रतिशत', mr: ' टक्के', bn: ' শতাংশ', as: ' শতাংশ', ta: ' சதவீதம்', te: ' శాతం',
    kn: ' ಶೇಕಡಾ', ml: ' ശതമാനം', gu: ' ટકા', or: ' ପ୍ରତିଶତ' };

  // Indian scripts are laid out in the same order in Unicode, so a Devanagari letter moves to
  // another script by adding a fixed offset (क U+0915 -> க U+0B95 is +0x280). A few letters a
  // script does not have are first replaced by the closest one it does have.
  const OFFSET = { bn: 0x80, as: 0x80, gu: 0x180, or: 0x200, ta: 0x280, te: 0x300, kn: 0x380, ml: 0x400 };
  const BEFORE = {
    all: { 'ऑ': 'ओ', 'ॉ': 'ो' },                                  // the English "o" in "ऑयल": most scripts lack it
    bn: { 'व': 'ब' }, as: { 'व': 'ब' },
    ta: { 'ख': 'क', 'ग': 'क', 'घ': 'क', 'छ': 'च', 'झ': 'ज', 'ठ': 'ट', 'ड': 'ट', 'ढ': 'ट', 'थ': 'त', 'द': 'त', 'ध': 'त',
      'फ': 'प', 'ब': 'प', 'भ': 'प', 'ं': 'म्', '़': '' },
    ml: { '़': '' }, te: { '़': '' },
  };
  function toScript(deva, lang) {
    if (lang === 'hi' || lang === 'mr') return deva;
    const off = OFFSET[lang];
    if (!off) return null;
    let t = deva;
    if (lang !== 'gu') for (const [a, b] of Object.entries(BEFORE.all)) t = t.split(a).join(b);
    for (const [a, b] of Object.entries(BEFORE[lang] || {})) t = t.split(a).join(b);
    // Hindi drops the "a" after a word's last consonant ("लिवॉन" = livon). Tamil, Telugu, Kannada,
    // Malayalam and Odia would say it ("livona"), so the last consonant gets the no-vowel mark (्).
    if (['ta', 'te', 'kn', 'ml', 'or'].includes(lang)) t = t.replace(/([\u0915-\u0939])(?=\s|$)/g, '$1\u094D');
    return [...t].map((ch) => {
      const c = ch.codePointAt(0);
      return c >= 0x0900 && c <= 0x097f ? String.fromCodePoint(c + off) : ch;
    }).join('');
  }

  // Cache of word lists per language: [[RegExp, spoken form], ...]
  const cache = {};
  function wordsFor(lang) {
    if (!cache[lang]) {
      cache[lang] = WORDS.map(([en, deva]) => {
        const said = toScript(deva, lang);
        // whole words only; "g" only right after a number ("500 g"), so it never eats other words
        const re = en === 'g' ? /(\d)\s*g\b/gi : new RegExp('\\b' + en.replace(' ', '\\s+') + '\\b', 'gi');
        return [re, en === 'g' ? '$1 ' + said : said];
      });
    }
    return cache[lang];
  }

  /* Text for the voice, as a list of sentences. locale is like 'hi-IN'. */
  function forVoice(text, locale) {
    const lang = String(locale || 'en').slice(0, 2);
    let t = String(text || '');
    t = t.replace(/(\d),(?=\d{3}\b)/g, '$1');                 // 1,640 -> 1640
    t = t.replace(/(\d)\s*%/g, '$1' + (PERCENT[lang] || PERCENT.en));
    t = t.replace(/₹\s*(\d+)/g, '$1');
    if (lang === 'hi' || lang === 'mr' || OFFSET[lang]) {
      for (const [re, said] of wordsFor(lang)) t = t.replace(re, said);
    }
    return t
      .split(/[.?!।॥]+/)                                       // sentences
      .map((s) => s.replace(/[,;:"“”'‘’()[\]{}*_#/\\|<>~`^=+-]+/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }

  return { forVoice, toScript };
});
