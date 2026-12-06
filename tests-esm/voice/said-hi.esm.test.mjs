/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Texte dit en hindi (scripts/voice/said/hi.mjs), par la porte de saidText.
// Les textes dits attendus sont écrits à la main, de la connaissance de la langue, pas copiés
// de la fonction. Le corpus est le vrai (buildCorpus('hi') de la copie de travail, lue seule).
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { buildCorpus } from '../../scripts/voice/corpus.mjs';
import { hasAgreement, saidText } from '../../scripts/voice/said-text.mjs';
import {
  compareTranscript,
  normalizeForComparison,
} from '../../scripts/voice/transcript-compare.mjs';

/** Le texte dit passe par la porte commune : c'est elle que generate.mjs appelle */
const said = text => saidText(text, 'hi');
const corpus = buildCorpus('hi');

/**
 * Décision pour chaque mot (ou signe) qui touche un nombre dans le corpus. En hindi le
 * cardinal est invariable : la décision est partout « lecture par défaut », et la colonne dit
 * pourquoi ce voisin-là n'y change rien. Un voisin absent de cette table fait échouer
 * ce test : le classer ici avant de générer un son.
 */
const NEIGHBOURS = new Map(
  [
    // Mots d'opération : le calcul se lit nombre, mot, nombre
    ['गुणा', 'opération'],
    ['जमा', 'opération'],
    ['घटा', 'opération'],
    ['भाग', 'opération'],
    ['बराबर', 'opération'],
    ['कितना', 'mot interrogatif'],
    // Noms comptés : le nom porte le pluriel, pas le nombre
    ['डिब्बा', 'nom masculin'],
    ['डिब्बे', 'nom masculin'],
    ['सेब', 'nom masculin'],
    ['बच्चा', 'nom masculin'],
    ['बच्चे', 'nom masculin'],
    ['घर', 'nom masculin'],
    ['गुब्बारा', 'nom masculin'],
    ['गुब्बारे', 'nom masculin'],
    ['टोली', 'nom féminin'],
    ['टोलियाँ', 'nom féminin'],
    ['छलाँग', 'nom féminin'],
    ['छलाँगें', 'nom féminin'],
    ['चॉकलेट', 'nom féminin'],
    ['चिड़िया', 'nom féminin'],
    ['चिड़ियाँ', 'nom féminin'],
    ['पेंसिल', 'nom féminin'],
    ['पेंसिलें', 'nom féminin'],
    ['टॉफ़ी', 'nom féminin'],
    ['टॉफ़ियाँ', 'nom féminin'],
    // Adjectifs devant le nom compté : eux s'accordent, le nombre non
    ['लाल', 'adjectif'],
    ['नीला', 'adjectif'],
    ['नीले', 'adjectif'],
    // Postpositions : le cardinal n'a pas de forme oblique
    ['का', 'postposition'],
    ['से', 'postposition'],
    ['में', 'postposition'],
    ['पर', 'postposition'],
    ['पास', 'postposition'],
    // Autres mots
    ['और', 'conjonction, ou « de plus » après le nombre'],
    ['फिर', 'adverbe'],
    ['अपने', 'pronom'],
    ['उसमें', 'pronom'],
    ['रॉकेट', 'nom sujet, avant le nombre'],
    ['जवाब', 'nom, avant le nombre'],
    ['फूट', 'verbe'],
    ['खाने', 'verbe'],
    ['है', 'verbe'],
    ['हाँ', 'interjection'],
    // Bords et ponctuation
    ['DÉBUT', 'début de phrase'],
    ['FIN', 'fin de phrase'],
    ['?', 'ponctuation'],
    ['!', 'ponctuation'],
    [',', 'ponctuation'],
  ].map(([word, why]) => [word.normalize('NFC'), why])
);

/** Lettres et signes devanagari d'un jeton, ou sa ponctuation s'il n'a pas de lettre */
function bareWord(token) {
  const letters = token.replaceAll(/[^\p{L}\p{M}]/gu, '');
  if (letters) return letters;
  return token.replaceAll(/[\d।]/g, '').at(0) ?? '';
}

/** Voisin d'un nombre de l'un des deux côtés : signe collé, sinon mot d'à côté, sinon bord */
function sideNeighbour(glued, token, edge) {
  if (glued) return glued;
  if (token === undefined) return edge;
  return /^\d/.test(token) ? ',' : bareWord(token);
}

/**
 * Voisins directs de chaque nombre d'une phrase : le mot (ou le signe collé) d'avant et celui
 * d'après. Un nombre suivi d'une virgule puis d'un autre nombre a « , » pour voisin.
 * @param {string} text
 * @returns {Array<{before: string, after: string}>}
 */
function numberNeighbours(text) {
  const tokens = String(text).split(/\s+/);
  return tokens.flatMap((token, i) => {
    const match = /^(\D*)(\d+)(\D*)$/.exec(token);
    if (!match) return [];
    const [, gluedBefore, , gluedAfter] = match;
    const previous = i === 0 ? undefined : tokens.at(i - 1);
    const before = sideNeighbour(gluedBefore.at(-1), previous, 'DÉBUT');
    const after = sideNeighbour(gluedAfter.at(0), tokens.at(i + 1), 'FIN');
    return [{ before, after }];
  });
}

/** Phrase du corpus → texte dit attendu ; « = » : la phrase revient telle quelle */
const SAME = '=';
const EXAMPLES = [
  // découverte
  ['1 का पहाड़ा', 'एक का पहाड़ा'],
  ['7 का पहाड़ा', 'सात का पहाड़ा'],
  ['10 का पहाड़ा', 'दस का पहाड़ा'],
  ['21 घटा 1 बराबर 20', 'इक्कीस घटा एक बराबर बीस'],
  ['36 घटा 23 बराबर 13', 'छत्तीस घटा तेईस बराबर तेरह'],
  ['11 जमा 10 बराबर 21', 'ग्यारह जमा दस बराबर इक्कीस'],
  ['108 भाग 12 बराबर 9', 'एक सौ आठ भाग बारह बराबर नौ'],
  ['भाग, मुश्किल', SAME],
  // question
  ['1 गुणा 1 कितना होता है?', 'एक गुणा एक कितना होता है?'],
  ['7 गुणा 8 कितना होता है?', 'सात गुणा आठ कितना होता है?'],
  ['35 घटा 25 कितना होता है?', 'पैंतीस घटा पच्चीस कितना होता है?'],
  ['44 घटा 15 कितना होता है?', 'चवालीस घटा पंद्रह कितना होता है?'],
  ['1 जमा 15 कितना होता है?', 'एक जमा पंद्रह कितना होता है?'],
  ['99 भाग 9 कितना होता है?', 'निन्यानवे भाग नौ कितना होता है?'],
  ['144 भाग 12 कितना होता है?', 'एक सौ चवालीस भाग बारह कितना होता है?'],
  // 100 seul : « सौ », sans « एक », en tête comme en fin de calcul
  ['100 भाग 10 कितना होता है?', 'सौ भाग दस कितना होता है?'],
  ['10 गुणा 10 बराबर 100', 'दस गुणा दस बराबर सौ'],
  ['10 गुणा कितना बराबर 100?', 'दस गुणा कितना बराबर सौ?'],
  ['हाँ, 100!', 'हाँ, सौ!'],
  ['ओह, नहीं! सही जवाब 100 है।', 'ओह, नहीं! सही जवाब सौ है।'],
  // … mais 101 à 199 gardent « एक सौ »
  ['10 गुणा 10 बराबर 101', 'दस गुणा दस बराबर एक सौ एक'],
  ['132 भाग 11?', 'एक सौ बत्तीस भाग ग्यारह?'],
  // vrai ou faux
  ['1 गुणा 1 बराबर 0', 'एक गुणा एक बराबर शून्य'],
  ['20 भाग 5 बराबर 3', 'बीस भाग पाँच बराबर तीन'],
  ['90 भाग 9 बराबर 9', 'नब्बे भाग नौ बराबर नौ'],
  ['6 गुणा 9 बराबर 53', 'छह गुणा नौ बराबर तिरपन'],
  ['10 गुणा 7 बराबर 69', 'दस गुणा सात बराबर उनहत्तर'],
  ['10 गुणा 8 बराबर 79', 'दस गुणा आठ बराबर उन्नासी'],
  ['10 गुणा 9 बराबर 89', 'दस गुणा नौ बराबर नवासी'],
  ['10 गुणा 9 बराबर 91', 'दस गुणा नौ बराबर इक्यानवे'],
  ['10 गुणा 10 बराबर 99', 'दस गुणा दस बराबर निन्यानवे'],
  ['63 भाग 7 बराबर 10', 'तिरसठ भाग सात बराबर दस'],
  // question courte : le « ? » reste collé au dernier mot
  ['1 गुणा 10?', 'एक गुणा दस?'],
  ['35 घटा 26?', 'पैंतीस घटा छब्बीस?'],
  ['99 भाग 9?', 'निन्यानवे भाग नौ?'],
  ['100 भाग 10?', 'सौ भाग दस?'],
  ['19 घटा 9?', 'उन्नीस घटा नौ?'],
  // question à trou
  ['1 गुणा कितना बराबर 10?', 'एक गुणा कितना बराबर दस?'],
  ['7 गुणा कितना बराबर 56?', 'सात गुणा कितना बराबर छप्पन?'],
  ['20 भाग कितना बराबर 4?', 'बीस भाग कितना बराबर चार?'],
  ['1 घटा कितना बराबर 0?', 'एक घटा कितना बराबर शून्य?'],
  // énoncés : le même « एक », le même « दस » devant un nom masculin, féminin, au pluriel,
  // devant un adjectif, un verbe, « और » : le nombre ne s'accorde jamais
  [
    '1 गुब्बारा है और 1 फूट जाता है। अब कितने गुब्बारे बचे?',
    'एक गुब्बारा है और एक फूट जाता है। अब कितने गुब्बारे बचे?',
  ],
  [
    '10 गुब्बारे हैं और 10 फूट जाते हैं। अब कितने गुब्बारे बचे?',
    'दस गुब्बारे हैं और दस फूट जाते हैं। अब कितने गुब्बारे बचे?',
  ],
  [
    '1 टोली है और हर टोली में 1 बच्चा है। कुल कितने बच्चे हैं?',
    'एक टोली है और हर टोली में एक बच्चा है। कुल कितने बच्चे हैं?',
  ],
  [
    '10 टोलियाँ हैं और हर टोली में 10 बच्चे हैं। कुल कितने बच्चे हैं?',
    'दस टोलियाँ हैं और हर टोली में दस बच्चे हैं। कुल कितने बच्चे हैं?',
  ],
  [
    'अगर मेरे पास 1 डिब्बा है और हर डिब्बे में 10 सेब हैं, तो मेरे पास कुल कितने सेब हैं?',
    'अगर मेरे पास एक डिब्बा है और हर डिब्बे में दस सेब हैं, तो मेरे पास कुल कितने सेब हैं?',
  ],
  [
    'एक डाल पर 1 चिड़िया बैठी है, फिर 1 और चिड़िया आ जाती है। अब कुल कितनी चिड़ियाँ हैं?',
    'एक डाल पर एक चिड़िया बैठी है, फिर एक और चिड़िया आ जाती है। अब कुल कितनी चिड़ियाँ हैं?',
  ],
  [
    'एक रॉकेट 10 छलाँगें लगाता है और हर छलाँग में 1 घर आगे बढ़ता है। वह कुल कितने घर आगे बढ़ता है?',
    'एक रॉकेट दस छलाँगें लगाता है और हर छलाँग में एक घर आगे बढ़ता है। वह कुल कितने घर आगे बढ़ता है?',
  ],
  [
    'तुम्हारे पास 1 लाल कंचा और 4 नीले कंचे हैं। तुम्हारे पास कुल कितने कंचे हैं?',
    'तुम्हारे पास एक लाल कंचा और चार नीले कंचे हैं। तुम्हारे पास कुल कितने कंचे हैं?',
  ],
  [
    'मेरी टोकरी में 10 चॉकलेट हैं। मैंने उसमें 1 और डाल दी। अब मेरे पास कुल कितनी चॉकलेट हैं?',
    'मेरी टोकरी में दस चॉकलेट हैं। मैंने उसमें एक और डाल दी। अब मेरे पास कुल कितनी चॉकलेट हैं?',
  ],
  [
    'मेरे पास 9 टॉफ़ियाँ हैं। उनमें से 9 खाने के बाद मेरे पास कितनी टॉफ़ियाँ बचेंगी?',
    'मेरे पास नौ टॉफ़ियाँ हैं। उनमें से नौ खाने के बाद मेरे पास कितनी टॉफ़ियाँ बचेंगी?',
  ],
  [
    'तुम्हारे पास 10 पेंसिलें हैं। उनमें से 1 अपने दोस्त को देने के बाद तुम्हारे पास कितनी पेंसिलें बचेंगी?',
    'तुम्हारे पास दस पेंसिलें हैं। उनमें से एक अपने दोस्त को देने के बाद तुम्हारे पास कितनी पेंसिलें बचेंगी?',
  ],
  // divisibilité : la virgule reste, les milliers et les centaines se suivent sans mot de liaison
  ['1000, 10 से विभाज्य है', 'एक हज़ार, दस से विभाज्य है'],
  ['1001, 10 से विभाज्य है', 'एक हज़ार एक, दस से विभाज्य है'],
  ['345, 5 से विभाज्य है', 'तीन सौ पैंतालीस, पाँच से विभाज्य है'],
  ['993, 9 से विभाज्य है', 'नौ सौ तिरानवे, नौ से विभाज्य है'],
  ['2213, 6 से विभाज्य है', 'दो हज़ार दो सौ तेरह, छह से विभाज्य है'],
  ['4096, 2 से विभाज्य है', 'चार हज़ार छियानवे, दो से विभाज्य है'],
  ['600, 9 से विभाज्य है', 'छह सौ, नौ से विभाज्य है'],
  // erreur, bonne réponse
  ['ओह, नहीं! सही जवाब 35 है।', 'ओह, नहीं! सही जवाब पैंतीस है।'],
  ['ओह, नहीं! सही जवाब 0 है।', 'ओह, नहीं! सही जवाब शून्य है।'],
  ['ओह, नहीं! यहाँ “गलत” चुनना था।', SAME],
  ['हाँ, 0!', 'हाँ, शून्य!'],
  ['हाँ, 6!', 'हाँ, छह!'],
  ['हाँ, 36!', 'हाँ, छत्तीस!'],
  ['हाँ, 90!', 'हाँ, नब्बे!'],
  // phrases sans nombre : phrase fixe, annonce, bravo, bienvenue
  ['अरे! सही जवाब को शूट मत करो।', SAME],
  ['स्टॉपवॉच मोड', SAME],
  ['बहुत खूब!', SAME],
  ['नमस्ते! मुझे चुनने के लिए शुक्रिया, चलो साथ मिलकर खूब मज़े करें!', SAME],
].map(([phrase, expected]) => [phrase.normalize('NFC'), expected.normalize('NFC')]);

test('au moins 40 exemples écrits à la main, tous tirés du corpus, toutes familles', () => {
  assert.ok(EXAMPLES.length >= 40, `${EXAMPLES.length} exemples`);
  const familyOf = new Map(corpus.map(({ text, family }) => [text, family]));
  const seen = new Set();
  for (const [phrase, expected] of EXAMPLES) {
    assert.ok(familyOf.has(phrase), `absente du corpus : ${phrase}`);
    seen.add(familyOf.get(phrase));
    assert.equal(said(phrase), expected === SAME ? phrase : expected, phrase);
  }
  const families = new Set(corpus.map(({ family }) => family));
  assert.deepEqual(
    [...families].filter(family => !seen.has(family)),
    []
  );
});

test('le nombre ne s’accorde pas : même mot devant un masculin, un féminin, une postposition', () => {
  const one = 'एक'.normalize('NFC');
  const contexts = [
    '1 डिब्बा',
    '1 टोली',
    '1 गुणा 7',
    '1 का पहाड़ा',
    '1 से विभाज्य',
    'बराबर 1',
    '1 और',
    '1!',
  ];
  for (const context of contexts) {
    const text = said(context.normalize('NFC'));
    assert.equal(text.split(/[\s!]/).filter(word => word === one).length, 1, context);
    assert.doesNotMatch(text, /\d/, context);
  }
});

test('tout le corpus : plus aucun chiffre, aucune exception', () => {
  assert.ok(corpus.length > 9000, `${corpus.length} phrases`);
  const left = corpus.filter(({ text }) => /[0-9०-९]/.test(said(text))).map(({ text }) => text);
  assert.deepEqual(left, []);
});

test('tout le corpus : idempotence, et une phrase sans chiffre revient identique', () => {
  for (const { text } of corpus) {
    const once = said(text);
    assert.equal(said(once), once, text);
    if (!/\d/.test(text)) assert.equal(once, text);
    else assert.notEqual(once, text);
  }
});

test('tout le corpus : texte dit non vide, en NFC, sans « undefined », « NaN » ni « null »', () => {
  // « null » n'est pas un mot hindi : sa présence serait une panne
  for (const { text } of corpus) {
    const spoken = said(text);
    assert.ok(spoken.trim().length > 0, text);
    assert.doesNotMatch(spoken, /undefined|NaN|null/, text);
    assert.equal(spoken, spoken.normalize('NFC'), text);
  }
});

test('tout le corpus : hors des nombres, rien ne change (mots, ponctuation, espaces)', () => {
  const shape = text => text.replaceAll(/\d+/g, 'N');
  for (const { text } of corpus) {
    const pieces = shape(text).split('N');
    let rest = said(text);
    for (const piece of pieces) {
      const at = rest.indexOf(piece);
      assert.ok(at >= 0, `morceau perdu « ${piece} » dans : ${text}`);
      rest = rest.slice(at + piece.length);
    }
  }
});

test('chaque voisin d’un nombre dans le corpus a sa décision (corpus.mjs, NEIGHBOURS)', () => {
  const unknown = new Set();
  for (const { text } of corpus) {
    for (const { before: previous, after } of numberNeighbours(text)) {
      if (!NEIGHBOURS.has(previous)) unknown.add(previous);
      if (!NEIGHBOURS.has(after)) unknown.add(after);
    }
  }
  assert.deepEqual([...unknown], []);
});

test('hors de portée : le nombre reste en chiffres, et la fonction reste idempotente', () => {
  const cases = [
    ['10000 से', '10000 से'],
    ['9999 से', 'नौ हज़ार नौ सौ निन्यानवे से'],
    ['007', '007'],
    ['3,5 और 1.000', '3,5 और 1.000'],
    ['7वाँ सवाल', '7वाँ सवाल'],
    ['', ''],
  ];
  for (const [text, expected] of cases) {
    assert.equal(said(text.normalize('NFC')), expected.normalize('NFC'), text);
    assert.equal(said(said(text)), said(text), text);
  }
});

test('aucun accord à écouter : le cardinal hindi est invariable', () => {
  assert.equal(
    corpus.some(({ text }) => hasAgreement(text, 'hi')),
    false
  );
});

test('corpus : le texte dit, relu en chiffres, redonne les nombres de la phrase', () => {
  // Ce que Whisper écrit au mieux est le texte dit : la comparaison doit y retrouver la phrase
  for (const { text } of corpus) {
    const result = compareTranscript(text, said(text), 'hi');
    assert.equal(result.flagged, false, `${text} → ${said(text)} : ${JSON.stringify(result)}`);
    // « साठ » et « सत्तर » se relisent 7 et 17 : leur clé sonore est celle de « सात » et « सत्रह »
    const sameSound = words =>
      words
        .map(word => (/^\d+$/.test(word) ? word.replace(/60$/, '07').replace(/70$/, '17') : word))
        .map(word => (/^\d+$/.test(word) ? String(Number(word)) : word));
    assert.deepEqual(
      sameSound(normalizeForComparison(said(text), 'hi')),
      sameSound(normalizeForComparison(text, 'hi')),
      text
    );
  }
});

test('un nombre hindi entendu différent est signalé', () => {
  assert.equal(
    compareTranscript('7 गुणा 8 बराबर 56', 'सात गुणा आठ बराबर छप्पन', 'hi').flagged,
    false
  );
  assert.equal(
    compareTranscript('7 गुणा 8 बराबर 56', 'सात गुणा आठ बराबर पचपन', 'hi').flagged,
    true
  );
});
