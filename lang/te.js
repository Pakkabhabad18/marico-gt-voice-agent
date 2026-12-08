/* lang/te.js — Telugu. Same shape as lang/en.js (see the notes there).
 * Words list both Telugu script and Telugu typed in English letters ("avunu", "pampandi"). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.GT = root.GT || {}; root.GT.lang = root.GT.lang || {}; root.GT.lang.te = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const item = (l) => `${l.name} ${l.qty} పీస్`;
  const join = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' మరియు ' + a[a.length - 1]);
  const rs = (n) => `${n} రూపాయలు`;
  const when = (w) => {
    let m = w.match(/^(\d\d:\d\d)-(\d\d:\d\d)$/);
    if (m) return `${m[1]} నుండి ${m[2]} మధ్య`;
    m = w.match(/^(today|tomorrow)(?: (.+))?$/);
    if (!m) return w;
    const day = m[1] === 'today' ? 'ఈ రోజు' : 'రేపు';
    const part = { morning: 'ఉదయం', afternoon: 'మధ్యాహ్నం', evening: 'సాయంత్రం' }[m[2]];
    if (!m[2]) return day;
    return part ? `${day} ${part}` : `${day} ${m[2]} తర్వాత`;
  };

  return {
    code: 'te', name: 'Telugu', native: 'తెలుగు', locale: 'te-IN',
    words: {
      intents: {
        yes: ['అవును', 'ఔను', 'సరే', 'ఓకే', 'పంపండి', 'పెట్టండి', 'చెప్పండి', 'మాట్లాడుతున్నాను', 'avunu', 'sare', 'pampandi', 'pettandi', 'cheppandi'],
        no: ['లేదు', 'వద్దు', 'కాదు', 'ledu', 'vaddu', 'kaadu'],
        done: ['అంతే', 'చాలు', 'ఇంకేమీ వద్దు', 'anthe', 'chaalu', 'inkemi vaddu'],
        busy: ['బిజీ', 'తర్వాత కాల్ చేయండి', 'తర్వాత మాట్లాడదాం', 'టైం లేదు', 'taruvata call', 'tarvata call', 'time ledu'],
        notInterested: ['ఏమీ వద్దు', 'ఆర్డర్ వద్దు', 'emi vaddu', 'order vaddu'],
        stockedUp: ['స్టాక్ ఉంది', 'సరుకు ఉంది', 'stock undi', 'saruku undi'],
        human: ['మనిషితో మాట్లాడాలి', 'సేల్స్‌మ్యాన్', 'మేనేజర్', 'manishitho'],
        dnc: ['కాల్ చేయకండి', 'ఫోన్ చేయకండి', 'మళ్ళీ కాల్ చేయొద్దు', 'call cheyakandi', 'phone cheyakandi'],
        complaint: ['ఫిర్యాదు', 'కంప్లైంట్', 'తప్పు', 'తక్కువ వచ్చింది', 'పగిలి', 'లీక్', 'పాడైంది', 'takkuva vachindi', 'tappu'],
        discount: ['డిస్కౌంట్', 'తగ్గింపు', 'రేట్ తగ్గించండి', 'rate tagginchandi', 'taggimpu'],
        wrongPerson: ['రాంగ్ నంబర్', 'తప్పు నంబర్', 'ఇక్కడ ఎవరూ లేరు', 'nenu kaadu'],
        ownerAway: ['ఓనర్ లేరు', 'యజమాని లేరు', 'బయటకు వెళ్ళారు', 'owner leru'],
        vague: ['కొంచెం ఎక్కువ', 'కొంచెం', 'konchem ekkuva', 'konchem'],
        sameAsLast: ['పోయిన సారి లాగా', 'పోయిన సారి అంతే', 'poyina sari laga'],
        acceptSuggestion: ['మీరు చెప్పింది', 'అన్నీ పంపండి', 'anni pampandi'],
        price: ['ధర', 'రేట్', 'ఎంత', 'ఎమ్మార్పీ', 'dhara', 'entha', 'enta'],
        stockQ: ['స్టాక్ ఉందా', 'దొరుకుతుందా', 'ఉందా', 'undaa', 'unda'],
        total: ['మొత్తం', 'టోటల్', 'mottam'],
        delivery: ['డెలివరీ', 'ఎప్పుడు వస్తుంది', 'eppudu vastundi'],
        credit: ['అప్పు', 'క్రెడిట్', 'పేమెంట్', 'appu'],
        whoAreYou: ['ఎవరు మాట్లాడుతున్నారు', 'మీరు ఎవరు', 'రోబో', 'meeru evaru'],
        sizes: ['ఏ సైజ్', 'సైజ్', 'e size'],
        competitor: ['వేరే కంపెనీ', 'స్కీమ్ ఇస్తున్నారు', 'ఆఫర్ ఇస్తున్నారు', 'vere company'],
        remove: ['తీసేయండి', 'tiseyandi'],
        cancelOrder: ['ఆర్డర్ క్యాన్సల్', 'అన్నీ క్యాన్సల్'],
        repeat: ['మళ్ళీ చెప్పండి', 'అర్థం కాలేదు', 'malli cheppandi'],
        greeting: ['నమస్కారం', 'నమస్తే', 'హలో', 'namaskaram'],
        howAreYou: ['ఎలా ఉన్నారు', 'ela unnaru'],
        thanks: ['ధన్యవాదాలు', 'థాంక్స్', 'dhanyavadalu'],
        otherwise: ['లేకపోతే', 'lekapote'],
      },
      numbers: { 'ఒకటి': 1, 'రెండు': 2, 'మూడు': 3, 'నాలుగు': 4, 'ఐదు': 5, 'ఆరు': 6, 'ఏడు': 7, 'ఎనిమిది': 8, 'తొమ్మిది': 9, 'పది': 10, 'పన్నెండు': 12, 'పదిహేను': 15, 'ఇరవై': 20, 'ఇరవై ఐదు': 25, 'ముప్పై': 30, 'నలభై': 40, 'యాభై': 50, 'వంద': 100,
        okati: 1, rendu: 2, moodu: 3, naalugu: 4, aidu: 5, aaru: 6, edu: 7, enimidi: 8, tommidi: 9, padi: 10, pannendu: 12, padihenu: 15, iravai: 20, muppai: 30, yabhai: 50, vanda: 100 },
      units: { piece: ['పీస్', 'ప్యాకెట్', 'బాటిల్'], box: ['బాక్స్', 'డబ్బా', 'పెట్టె'], litre: ['లీటర్', 'లీటరు'], ml: ['ఎంఎల్', 'మిల్లీ'], kg: ['కిలో'], g: ['గ్రాము', 'గ్రాములు'] },
      brand: { 'పారాచూట్': 'Parachute', 'ప్యారాచూట్': 'Parachute', 'పారాషూట్': 'Parachute', 'సఫోలా': 'Saffola', 'సఫొలా': 'Saffola', 'లివాన్': 'Livon', 'లివోన్': 'Livon', 'నిహార్': 'Nihar', 'సెట్ వెట్': 'Set Wet' },
      line: { 'గోల్డ్': 'gold', 'యాక్టివ్': 'active', 'ఓట్స్': 'oats', 'మసాలా': 'masala', 'తేనె': 'honey', 'సీరమ్': 'serum', 'జెల్': 'gel', 'డియో': 'deodorant', 'క్రీమ్': 'cream', 'పీనట్ బటర్': 'peanut', 'జాస్మిన్': 'jasmine', 'మల్లె': 'jasmine', 'అలోవెరా': 'aloe' },
      category: { 'కొబ్బరి నూనె': 'coconut oil', 'kobbari nune': 'coconut oil', 'వంట నూనె': 'edible oil', 'vanta nune': 'edible oil' },
      small: ['చిన్న', 'chinna'], large: ['పెద్ద', 'pedda'],
      joiners: ['మరియు', 'ఇంకా', 'inka', 'mariyu'],
      switchTo: { te: ['telugu lo matladandi', 'telugu lo', 'తెలుగులో'], en: ['english lo matladandi', 'english lo'] },
    },
    item, join, rs, when,
    say: {
      greet: (p) => `నమస్కారం! నేను Marico యొక్క AI ఆర్డర్ అసిస్టెంట్‌ని. ${p.shop} తో మాట్లాడుతున్నానా?`,
      greetAsk: (p) => `ఒకసారి నిర్ధారించుకోవాలి, ఇది ${p.shop} యేనా?`,
      wrongPerson: () => `క్షమించండి, తప్పు నంబర్‌కు కాల్ చేసినట్టున్నాను. మంచి రోజు!`,
      ownerAway: (p) => `పర్వాలేదు. యజమానితో మాట్లాడటానికి ${p.when} మళ్ళీ కాల్ చేస్తాను. ధన్యవాదాలు.`,
      pitch: (p) => `ధన్యవాదాలు! మీ రెగ్యులర్ సరుకు అయిపోయే సమయం వచ్చి ఉంటుంది. ${join(p.items.map(item))} పంపమంటారా?`,
      pitchAgain: (p) => `${join(p.items.map(item))} పంపమంటారా?`,
      nothingDue: () => `ధన్యవాదాలు! ఈ రోజు ఏమి ఆర్డర్ చేయాలి?`,
      askOrder: () => `ఏ వస్తువు, ఎన్ని పీస్ కావాలి?`,
      added: (p) => `రాసుకున్నాను: ${join(p.items.map(item))}.`,
      updated: (p) => `${p.name} ఇప్పుడు ${p.qty} పీస్‌కు మార్చాను.`,
      removed: (p) => `${p.name} తీసేశాను.`,
      cancelled: () => `సరే, ఆర్డర్ ఖాళీ చేశాను.`,
      askQty: (p) => `${p.name} ఎన్ని పీస్ కావాలి?` + (p.usual ? ` మీరు సాధారణంగా ${p.usual} తీసుకుంటారు.` : ''),
      whichPack: (p) => `${p.family} ${join(p.sizes)} సైజుల్లో వస్తుంది. ఏది కావాలి?`,
      whichProduct: (p) => `మీరు చెప్పేది ఏది: ${join(p.names)}?`,
      confirmPick: (p) => `చిన్నది అంటే ${p.name} కదా?`,
      confirmPickLarge: (p) => `పెద్దది అంటే ${p.name} కదా?`,
      noSuchSize: (p) => `${p.family} ఆ సైజులో రాదు. ${join(p.sizes)} సైజుల్లో వస్తుంది. ఏది కావాలి?`,
      unknownProduct: () => `క్షమించండి, ఏ ప్రొడక్ట్? మా దగ్గర Parachute, Saffola, Livon, Set Wet, Nihar ఉన్నాయి.`,
      whichForQty: (p) => `${p.qty} పీస్ ఏ ప్రొడక్ట్?`,
      boxUnits: (p) => `${p.name ? p.name + ' ' : ''}బాక్స్‌లో ఎన్ని ఉంటాయో నా దగ్గర సమాచారం లేదు, అందుకే పీస్‌లలో మాత్రమే తీసుకోగలను. ఎన్ని పీస్ రాయాలి?`,
      fraction: () => `పూర్తి పీస్‌లు మాత్రమే తీసుకోగలను. ఎన్ని పీస్?`,
      vague: (p) => `సరిగ్గా ఎన్ని పీస్${p.name ? ' ' + p.name : ''}?` + (p.last ? ` పోయిన సారి ${p.last}.` : ''),
      overStock: (p) => `మీ డిస్ట్రిబ్యూటర్ దగ్గర ఇప్పుడు ${p.name} ${p.available} పీస్ మాత్రమే ఉన్నాయి. ${p.available} రాయమంటారా, మిగతా ${p.short} తర్వాత కోసం నోట్ చేసుకోనా?`,
      outOfStock: (p) => `${p.name} ఇప్పుడు మీ డిస్ట్రిబ్యూటర్ దగ్గర స్టాక్ లేదు.` + (p.alts && p.alts.length ? ` కావాలంటే దానికి బదులు ${join(p.alts)} ఇవ్వగలను.` : ''),
      altAskQty: (p) => `${p.name} ఎన్ని పీస్?`,
      backorder: (p) => `${p.name} మిగతా ${p.short} పీస్, స్టాక్ వచ్చాక చూడటానికి నోట్ చేసుకున్నాను.`,
      anythingElse: () => `ఇంకా ఏమైనా?`,
      checkHeard: (p) => `క్షమించండి, సరిగ్గా వినిపించలేదు. మీరు ${join(p.items.map(item))} అన్నారా?`,
      crossSell: (p) => `ఒక సూచన: మీలాంటి షాపుల్లో ${p.name} బాగా అమ్ముడవుతుంది, ఒకటి ${rs(p.price)}. ${p.qty} పీస్ కలపనా?`,
      crossSellNo: () => `పర్వాలేదు.`,
      readBack: (p) => `మీ ఆర్డర్ మళ్ళీ చెబుతాను: ${join(p.lines.map(item))}. మొత్తం ${rs(p.total)}, బిల్లింగ్ ధరలో. ఆర్డర్ ఖరారు చేయనా?`,
      confirmAsk: () => `ఆర్డర్ ఖరారు చేయనా?`,
      confirmed: () => `మీ ఆర్డర్ నమోదైంది. డిస్ట్రిబ్యూటర్ ఎప్పటిలాగే డెలివరీ చేస్తారు. ధన్యవాదాలు, మంచి రోజు!`,
      changeWhat: () => `సరే, ఏమి మార్చాలి?`,
      emptyOrder: () => `ఆర్డర్‌లో ఇంకా ఏమీ లేదు. ఏమి కావాలి?`,
      busy: (p) => `పర్వాలేదు, ${p.when} మళ్ళీ కాల్ చేస్తాను. ధన్యవాదాలు!`,
      notInterested: () => `సరే, పర్వాలేదు. సమయం ఇచ్చినందుకు ధన్యవాదాలు!`,
      stockedUp: () => `అర్థమైంది, ఇప్పుడు స్టాక్ ఉంది. వచ్చేసారి మాట్లాడదాం. ధన్యవాదాలు!`,
      insight: () => `చెప్పినందుకు ధన్యవాదాలు, ఇది మా సేల్స్ టీమ్‌కు తెలియజేస్తాను.`,
      complaint: () => `క్షమించండి. మీ ఫిర్యాదు నమోదు చేశాను, మా సేల్స్ ఆఫీసర్ కాల్ చేసి పరిష్కరిస్తారు.`,
      human: (p) => `తప్పకుండా. మా సేల్స్ ఆఫీసర్‌ను ${p.when} మీకు కాల్ చేయమని చెప్పాను.`,
      dnc: () => `అర్థమైంది. ఈ నంబర్‌కు ఇక కాల్ చేయము. ఇబ్బందికి క్షమించండి.`,
      discount: () => `ఈ కాల్‌లో అదనపు డిస్కౌంట్ ఇవ్వలేను, కానీ మీ అభ్యర్థనను సేల్స్ ఆఫీసర్ కోసం నోట్ చేసుకున్నాను.`,
      discountCond: (p) => `డిస్కౌంట్ ఇవ్వలేను, కాబట్టి మీరు చెప్పినట్టు ${p.qty} పీస్ రాస్తున్నాను.`,
      price: (p) => `${p.name} మీకు ఒకటి ${rs(p.price)}` + (p.mrp ? `, MRP ${rs(p.mrp)}.` : '.'),
      inStock: (p) => `అవును, ${p.name} ఉంది.`,
      lowStock: (p) => `${p.name} ఉంది, కానీ డిస్ట్రిబ్యూటర్ దగ్గర ${p.units} పీస్ మాత్రమే మిగిలాయి.`,
      sizes: (p) => `${p.family} ${join(p.sizes)} సైజుల్లో వస్తుంది.`,
      total: (p) => (p.count ? `ఇప్పటివరకు ${p.count} వస్తువులు, మొత్తం ${rs(p.total)}.` : `ఆర్డర్‌లో ఇంకా ఏమీ లేదు.`),
      delivery: () => `ఈ కాల్ తర్వాత ఆర్డర్ మీ డిస్ట్రిబ్యూటర్‌కు వెళ్తుంది, వారు సాధారణ రోజున డెలివరీ చేస్తారు.`,
      credit: () => `పేమెంట్ షరతులు డిస్ట్రిబ్యూటర్‌తో ఉన్నట్టే ఉంటాయి. ఈ కాల్‌లో మార్చలేను.`,
      whoAmI: () => `నేను Marico యొక్క AI ఆర్డర్ అసిస్టెంట్‌ని, మీ ఆర్డర్ తీసుకోవడానికి కాల్ చేశాను. కావాలంటే సేల్స్ ఆఫీసర్‌తో కలుపుతాను.`,
      howAreYou: () => `నేను బాగున్నాను, ధన్యవాదాలు!`,
      thanks: () => `పర్వాలేదు!`,
      offTopic: () => `క్షమించండి, ఈ కాల్‌లో Marico ఆర్డర్‌కు మాత్రమే సహాయం చేయగలను.`,
      notUnderstood: () => `క్షమించండి, అర్థం కాలేదు. మళ్ళీ చెప్పగలరా?`,
      switched: () => `సరే, తెలుగులో మాట్లాడుతాను.`,
      goodbye: () => `ధన్యవాదాలు, మంచి రోజు!`,
      filler: () => `ఒక్క నిమిషం.`,
    },
  };
});
