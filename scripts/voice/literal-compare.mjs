// Juge de la lecture littérale (scripts/voice/literal.mjs) : le texte dit d'un clip, écrit dans
// les lettres de sa langue, comparé lettre à lettre à ce qu'un modèle sans dictionnaire a
// entendu (scripts/voice/literal_transcribe.py). Whisper comprend le sens et écrit le bon mot ;
// ce modèle écrit les sons : « nein plas nein » pour un « Neun plus neun? » mal dit.
//
// Un seul juge pour toutes les langues ; chaque langue donne sa règle (LANGUAGES) :
// - comment son texte dit s'écrit en lettres (nombres par son module de nombres, katakana et
//   kanji en hiragana, hangeul en jamos) ;
// - les bruits connus de son modèle, retirés des deux côtés avant de compter : des écritures
//   qu'il rend pour un son juste, chacune avec la mesure qui l'a établie ;
// - ses mots confondus : un mot entendu pour un autre signale toujours, quel que soit l'écart ;
// - son seuil : écart = distance d'édition / longueur du texte attendu.
// Un clip sort aussi quand le texte dit d'un nombre voisin (un de plus, un de moins) ressemble
// plus à ce qui est entendu que le texte attendu : dans une longue phrase, un nombre faux
// pèse trop peu dans l'écart pour passer le seuil. Chaque langue dit de combien de symboles le
// voisin doit être plus proche (neighbourMargin) : là où deux nombres ne diffèrent que d'un
// son et où le modèle se trompe d'un son, un symbole ne prouve rien.
//
// Ajouter une langue : une entrée dans LANGUAGES ici, son modèle dans literal-models.json, et
// ses chaînes réelles dans tests-esm/voice/fixtures/literal-compare.json.

import { numberWords as italianNumberWords } from './said/it-numbers.mjs';
import { numberWords as japaneseNumberWords } from './said/ja-numbers.mjs';
import { numberWords as koreanNumberWords } from './said/ko-numbers.mjs';
import { soundKey as koreanSounds } from './said/ko-read.mjs';
import { editDistance } from './transcript-compare.mjs';

/** Portée des modules de nombres : au-delà, un nombre reste en chiffres et le juge le dit */
const MAX_SPELLED = 9999;

/**
 * Lectures des kanji que garde le texte dit japonais, dans leurs mots (le plus long d'abord).
 * Un kanji absent d'ici sort « illisible par le juge » : il ne gonfle jamais l'écart en silence.
 */
const JAPANESE_READINGS = [
  ['十一', 'じゅういち'],
  ['一番', 'いちばん'],
  ['友だち', 'ともだち'],
  ['子ども', 'こども'],
  ['算数', 'さんすう'],
  ['計算', 'けいさん'],
  ['時間', 'じかん'],
  ['今まで', 'いままで'],
  ['楽し', 'たのし'],
  ['学ぼ', 'まなぼ'],
  ['正し', 'ただし'],
  ['答え', 'こたえ'],
  ['見つ', 'みつ'],
  ['行こ', 'いこ'],
  ['食べ', 'たべ'],
  ['入れ', 'いれ'],
  ['入っ', 'はいっ'],
  ['赤い', 'あかい'],
  ['青い', 'あおい'],
  // わり算, たし算, ひき算, かけ算 : « ざん » ; « 算数 » et « 計算 » sont lus plus haut
  ['算', 'ざん'],
  ['声', 'こえ'],
  ['玉', 'だま'],
  ['鳥', 'とり'],
  ['個', 'こ'],
  ['回', 'かい'],
  ['一', 'いち'],
  ['二', 'に'],
  ['六', 'ろく'],
  ['十', 'じゅう'],
];

/** Petits kana : le modèle les écrit grands ou les saute sans que le son change */
const SMALL_KANA = new Map([
  ['ゃ', 'や'],
  ['ゅ', 'ゆ'],
  ['ょ', 'よ'],
  ['っ', ''],
]);

/** Écart entre un katakana et son hiragana dans Unicode */
const KATAKANA_SHIFT = 0x60;

/** Texte japonais en hiragana : kanji lus par la table, katakana pliés */
function japaneseLetters(text) {
  return JAPANESE_READINGS.reduce(
    (read, [kanji, kana]) => read.replaceAll(kanji, kana),
    text
  ).replaceAll(/[ァ-ヶ]/gu, kana => String.fromCodePoint(kana.codePointAt(0) - KATAKANA_SHIFT));
}

/**
 * Hiragana ramenés au son : le modèle rend de plusieurs façons, sans que le son change, les
 * voyelles longues (« ー », « う »), les petits kana, zéro (« れい » ou « ぜろ »), dix devant un
 * compteur (« じゅっ », « じっ ») et les particules は, を, へ, dites わ, お, え
 */
function japaneseSounds(letters) {
  return letters
    .replaceAll('ー', '')
    .replaceAll('れい', 'ぜろ')
    .replaceAll('じゅっ', 'じゅう')
    .replaceAll('じっ', 'じゅう')
    .replaceAll(/[ゃゅょっ]/gu, kana => SMALL_KANA.get(kana))
    .replaceAll('う', '')
    .replaceAll('は', 'わ')
    .replaceAll('を', 'お')
    .replaceAll('へ', 'え');
}

/** Lettres latines : minuscules, « ß » en « ss », sans accent ni tréma */
function latinFold(text) {
  return text.toLowerCase().replaceAll('ß', 'ss').normalize('NFD').replaceAll(/\p{M}/gu, '');
}

const same = text => text;

/**
 * Règle de chaque langue.
 * - threshold : écart au-delà duquel un clip sort ;
 * - numberWords : un nombre en lettres, pour un texte dit qui garde ses chiffres ;
 * - fold : écriture commune des deux côtés ; read : texte dit → lettres de la langue ;
 * - letters : les lettres comparées ; sounds : lettres → symboles comptés ;
 * - noises : bruits connus du modèle, sur les symboles, des deux côtés ;
 * - confused : mots confondus, cherchés dans les mots pliés, ou dans les lettres collées
 *   avec joined (wrong entendu plus souvent que dit, là où le texte dit right) ;
 * - neighbourMargin : symboles dont un nombre voisin doit être plus proche pour signaler
 *   (1 par défaut).
 * Mesures du 8/12/2026 sur les 9 485 clips de chaque voix en ligne : docs/voix-enregistree.md.
 */
const LANGUAGES = new Map([
  [
    'ja',
    {
      // À deux lectures (READINGS de literal.mjs), 13 clips sur 9 485 au-delà de 0,20 et
      // 8 061 à écart nul dans une lecture au moins. De 0,15 à 0,20 : 58 de plus, surtout de
      // longues phrases où le modèle hésite (« びいらま » pour « ビー玉 »).
      threshold: 0.2,
      // « 0 » se dit « ゼロ » dans un calcul, plié ensuite avec « れい »
      numberWords: n => japaneseNumberWords(n, { zero: 'zero' }),
      fold: same,
      read: japaneseLetters,
      letters: /[ぁ-ゖー]/gu,
      sounds: japaneseSounds,
      noises: [
        // « ある » et « わる » s'écrivent l'un pour l'autre (« こ あるよ » rendu « こわるよ »,
        // « 30 わる 5 » rendu « ある » dans 214 clips) : sans la règle, 7 clips justes
        // sortaient de la lecture sans silence
        { pattern: /ある/gu, by: 'わる' },
        // « 1 かける » écrit « いっかける » (79 clips sur 79 sans silence, 75 entre deux
        // silences), « 6 かける » écrit « ろっかける » (46 puis 41 sur 80), jamais « 8 » ni
        // « 10 かける ». Deux écoutes à mots, Whisper et une écoute à l'aveugle de Gemini,
        // entendent « いちかける », « ろくかける » : c'est le modèle qui contracte (8/12/2026).
        // Le « っ » est déjà retiré par les sons : il reste « いかける », « ろかける », ou
        // « どかける », « のかける » quand le modèle écrit de travers le « ろ » d'attaque.
        { pattern: /^い(?=かける)/gu, by: 'いち' },
        { pattern: /^[ろどの](?=かける)/gu, by: 'ろく' },
      ],
      confused: [],
    },
  ],
  [
    'ko',
    {
      // Seuil haut : ce modèle écrit mal les phrases courtes de calcul (« 다섯 » pour « 답은
      // 영 »), que Whisper entend justes. À deux lectures, écart médian 0,105 ; au-delà de
      // 0,20 : 1 683 clips sur 9 485, de 0,30 : 441, de 0,50 : 22. Il ne signale ici que les
      // écarts grossiers.
      threshold: 0.5,
      // Le modèle avale souvent la syllabe qui précède « 더하기 » ou « 빼기 » (« 십 더하기 »
      // pour « 십일 더하기 » dans 29 clips sur 42 sans silence, que Whisper entend justes), et
      // « 일 » et « 이 », « 삼 » et « 사 » ne diffèrent que d'un son. À un symbole de marge,
      // 944 clips avaient le même voisin plus proche dans les deux lectures ; à deux, 34 ; à
      // trois, aucun.
      neighbourMargin: 3,
      numberWords: koreanNumberWords,
      fold: same,
      read: same,
      letters: /[가-힣]/gu,
      // Sons de chaque syllabe (said/ko-read.mjs), pas son orthographe : le modèle écrit ce
      // qui se prononce (« 다븐 » pour « 답은 », « 배기 » pour « 빼기 »). Une consonne finale
      // mal dite coûte un symbole, pas la syllabe entière.
      sounds: koreanSounds,
      noises: [],
      confused: [],
    },
  ],
  [
    'de',
    {
      threshold: 0.12,
      fold: latinFold,
      read: same,
      letters: /[a-z]/gu,
      sounds: same,
      noises: [
        // « u » bref de « minus » et de « plus », écrit « o » ou « a » pour un son juste :
        // 526 clips « minos » sur 9 942 le 8/12/2026
        { pattern: /min[oa]s?(?=[a-z])/gu, by: 'minus' },
        { pattern: /pl[oa]ss?|plus+|pus(?=[a-z])/gu, by: 'plus' },
      ],
      confused: [
        { wrong: /\bnein\b/gu, right: /\bneun\b/u, reason: '« nein » entendu pour « neun »' },
        { wrong: /\bbis\b/gu, right: /\bplus\b/u, reason: '« bis » entendu pour « plus »' },
      ],
    },
  ],
  [
    'it',
    {
      threshold: 0.1,
      numberWords: italianNumberWords,
      fold: latinFold,
      read: same,
      letters: /[a-z]/gu,
      sounds: same,
      noises: [
        // « tra i più », « tra il più » pour « tre più » en tête de phrase : le modèle l'écrit
        // aussi pour des voix d'autres familles (essai du 7/12/2026), ce n'est pas la voix
        { pattern: /^trail?(?=piu|per)/gu, by: 'tre' },
      ],
      confused: [
        // Cherché dans les lettres collées : le modèle coupe ce mot n'importe où (« von ti
        // tre », « vonti set »), relevé sur les clips remplacés du 8/12/2026
        {
          wrong: /v[oa]n[tsc]i/gu,
          right: /venti/u,
          joined: true,
          reason: '« vonti » ou « vanti » entendu pour « venti »',
        },
      ],
    },
  ],
]);

/** Langues que le juge sait lire */
export const LITERAL_LANGS = Object.freeze([...LANGUAGES.keys()]);

/**
 * Règle d'une langue ; une langue sans règle est refusée
 * @param {string} lang
 */
function ruleOf(lang) {
  const rule = LANGUAGES.get(lang);
  if (!rule) {
    throw new Error(`Lecture littérale : aucune règle pour « ${lang} » (${LITERAL_LANGS})`);
  }
  return rule;
}

/**
 * Seuil d'écart d'une langue
 * @param {string} lang
 * @returns {number}
 */
export function literalThreshold(lang) {
  return ruleOf(lang).threshold;
}

/**
 * Symboles dont un nombre voisin doit être plus proche pour signaler, dans une langue
 * @param {string} lang
 * @returns {number}
 */
export function neighbourMargin(lang) {
  return ruleOf(lang).neighbourMargin ?? 1;
}

/** Nombres en chiffres écrits en lettres ; hors de portée ou sans module, ils restent */
function spellNumbers(text, numberWords) {
  if (!numberWords) return text;
  return text.replaceAll(/\d+/gu, digits => {
    const n = Number(digits);
    return n > MAX_SPELLED ? digits : ` ${numberWords(n)} `;
  });
}

/**
 * Un texte tel que le juge le lit
 * @param {string} text - Texte dit, ou écriture du modèle
 * @param {Object} rule - Règle de la langue
 * @param {(n: number) => string} [numberWords]
 * @returns {{letters: string, words: string, unread: string}} letters : ses lettres seules ;
 *   words : ses mots pliés, séparés d'une espace ; unread : ce que le juge ne sait pas lire
 *   (chiffres restés, kanji hors table, lettres d'une autre écriture)
 */
function readingOf(text, rule, numberWords = rule.numberWords) {
  const folded = rule.fold(rule.read(spellNumbers(String(text), numberWords)));
  const others = folded.replaceAll(rule.letters, ' ');
  return {
    letters: (folded.match(rule.letters) ?? []).join(''),
    words: folded.replaceAll(/[^\p{L}\p{N}]+/gu, ' ').trim(),
    unread: [...new Set(others.match(/[\p{L}\p{N}]/gu) ?? [])].join(''),
  };
}

/**
 * Fin faite d'une même lettre répétée (trois fois ou plus : « eeeee », « ひひひひ ») : pas un son
 * du clip. Le prototype du 8/12/2026 en écrivait dans 20 clips japonais, 1 191 coréens et 44
 * allemands : le modèle les invente sur les trames de remplissage d'un lot, que
 * literal_transcribe.py coupe désormais (plus aucune à la relecture de ces clips). La règle
 * reste pour des écritures faites autrement ; elle ramène cette fin à ce que le texte attendu
 * porte lui-même.
 * @param {string} heard - Lettres entendues
 * @param {string} expected - Lettres attendues
 * @returns {string}
 */
function withoutSilentTail(heard, expected) {
  const letters = [...heard];
  const run = finalRun(letters);
  if (run < SILENT_TAIL) return heard;
  const letter = letters.at(-1);
  const wanted = [...expected];
  const kept = wanted.at(-1) === letter ? Math.min(finalRun(wanted), run) : 0;
  return letters.slice(0, letters.length - run).join('') + letter.repeat(kept);
}

/** Répétitions à partir desquelles une fin en même lettre n'est plus un son du clip */
const SILENT_TAIL = 3;

/**
 * Longueur de la suite finale d'une même lettre (« neeee » : 4 ; rien : 0). Comptée lettre à
 * lettre depuis la fin, en un seul passage.
 * @param {string[]} letters
 * @returns {number}
 */
function finalRun(letters) {
  const last = letters.at(-1);
  let length = 0;
  while (length < letters.length && letters.at(-1 - length) === last) length += 1;
  return length;
}

/** Symboles comptés : les sons des lettres, bruits connus du modèle retirés */
function symbolsOf(letters, rule) {
  return [
    ...rule.noises.reduce(
      (text, { pattern, by }) => text.replaceAll(pattern, by),
      rule.sounds(letters)
    ),
  ];
}

const count = (text, pattern) => (text.match(pattern) ?? []).length;

/** Mots confondus : entendus plus souvent que dits, là où le texte dit le mot juste */
function confusions(expected, heard, rule) {
  return rule.confused
    .filter(({ wrong, right, joined }) => {
      const read = reading => (joined ? reading.letters : reading.words);
      return right.test(read(expected)) && count(read(heard), wrong) > count(read(expected), wrong);
    })
    .map(({ reason }) => reason);
}

const decimal = value => value.toFixed(2).replace('.', ',');

/**
 * Compare un texte dit à ce que le modèle littéral a écrit
 * @param {string} said - Texte dit du clip (manifeste)
 * @param {string} heard - Écriture du modèle
 * @param {string} lang
 * @param {{threshold?: number, numberWords?: (n: number) => string}} [options] - threshold :
 *   autre seuil ; numberWords : nombres en lettres d'une langue dont le module n'est pas ici
 * @returns {{gap: number, distance: number, expected: string, heard: string, reasons: string[],
 *   flagged: boolean}} gap : distance d'édition / longueur attendue ; expected, heard : les
 *   lettres comparées ; reasons : pourquoi le clip sort (vide s'il passe)
 */
export function compareLiteral(said, heard, lang, options = {}) {
  const rule = ruleOf(lang);
  const threshold = options.threshold ?? rule.threshold;
  const expected = readingOf(said, rule, options.numberWords ?? rule.numberWords);
  const written = readingOf(heard, rule);
  const letters = withoutSilentTail(written.letters, expected.letters);
  const want = symbolsOf(expected.letters, rule);
  const distance = editDistance(want, symbolsOf(letters, rule));
  const gap = distance / Math.max(want.length, 1);
  const reasons = confusions(expected, written, rule);
  if (gap > threshold) reasons.unshift(`écart ${decimal(gap)} au-delà de ${decimal(threshold)}`);
  if (expected.unread) reasons.unshift(`illisible par le juge : « ${expected.unread} »`);
  return {
    gap: Math.round(gap * 1000) / 1000,
    distance,
    expected: expected.letters,
    heard: written.letters,
    reasons,
    flagged: reasons.length > 0,
  };
}

/**
 * Phrases voisines d'une phrase : la même, un de ses nombres décalé de un
 * @param {string} text - Phrase de speak(), nombres en chiffres
 * @returns {Array<{number: number, other: number, text: string}>}
 */
export function neighbourTexts(text) {
  return [...text.matchAll(/\d+/gu)].flatMap(match => {
    const number = Number(match.at(0));
    const end = match.index + match.at(0).length;
    return [number - 1, number + 1]
      .filter(other => other >= 0 && other <= MAX_SPELLED)
      .map(other => ({
        number,
        other,
        text: `${text.slice(0, match.index)}${other}${text.slice(end)}`,
      }));
  });
}

/**
 * Nombre voisin dont le texte dit ressemble plus à ce qui est entendu que le texte attendu
 * @param {{text: string, said: string}} clip
 * @param {string} heard
 * @param {string} lang
 * @param {{saidOf: (text: string) => string, numberWords?: (n: number) => string,
 *   neighbourMargin?: number}} options - saidOf : texte dit d'une phrase, par la porte de la
 *   voix ; neighbourMargin : autre marge que celle de la langue
 * @returns {{number: number, other: number, distance: number}|null}
 */
export function closerNeighbour(clip, heard, lang, options) {
  const margin = options.neighbourMargin ?? neighbourMargin(lang);
  const base = compareLiteral(clip.said, heard, lang, options);
  let best = null;
  for (const neighbour of neighbourTexts(clip.text)) {
    const other = compareLiteral(options.saidOf(neighbour.text), heard, lang, options);
    const closest = best ? best.distance : base.distance - margin + 1;
    if (other.distance < closest) best = { ...neighbour, distance: other.distance };
  }
  return best && { number: best.number, other: best.other, distance: best.distance };
}

/**
 * Juge un clip : écart, mots confondus, puis nombre voisin plus proche quand la porte du
 * texte dit est donnée (saidOf)
 * @param {{text: string, said: string}} clip - Entrée du manifeste
 * @param {string} heard - Écriture du modèle
 * @param {string} lang
 * @param {{threshold?: number, numberWords?: (n: number) => string, saidOf?: (text: string) =>
 *   string}} [options]
 * @returns {{gap: number, distance: number, expected: string, heard: string, reasons: string[],
 *   flagged: boolean}}
 */
export function judgeClip(clip, heard, lang, options = {}) {
  const result = compareLiteral(clip.said, heard, lang, options);
  const closer = options.saidOf ? closerNeighbour(clip, heard, lang, options) : null;
  if (!closer) return result;
  const reason = `« ${closer.other} » plus proche de ce qui est entendu que « ${closer.number} »`;
  return { ...result, reasons: [...result.reasons, reason], flagged: true };
}

/**
 * Juge un clip lu plusieurs fois (tel quel, puis entre deux silences : READINGS de
 * literal.mjs). Le modèle se trompe autrement d'une lecture à l'autre, sur la première syllabe
 * sans silence, sur la dernière avec : un clip qu'une des lectures écrit juste est confirmé,
 * comme une seconde écoute de Whisper confirme un clip. Il ne sort que si chaque lecture le
 * fait sortir, avec l'écart et les raisons de sa lecture la plus proche du texte attendu.
 * @param {{text: string, said: string}} clip - Entrée du manifeste
 * @param {string[]} writings - Écritures du modèle, une par lecture
 * @param {string} lang
 * @param {Object} [options] - Celles de judgeClip
 * @returns {{gap: number, distance: number, expected: string, heard: string, reasons: string[],
 *   flagged: boolean, written: string, others: string[]}} written : la lecture la plus
 *   proche ; others : les autres
 */
export function judgeReadings(clip, writings, lang, options = {}) {
  if (writings.length === 0) throw new RangeError('judgeReadings : au moins une lecture attendue');
  const results = writings.map(written => ({
    written,
    ...judgeClip(clip, written, lang, options),
  }));
  const closest = results.reduce(
    (best, result) => (result.distance < best.distance ? result : best),
    results.at(0)
  );
  const flagged = results.every(result => result.flagged);
  const others = results.filter(result => result !== closest).map(result => result.written);
  return { ...closest, reasons: flagged ? closest.reasons : [], flagged, others };
}

/** Bornes hautes de la répartition des écarts affichée par literal.mjs */
const GAP_EDGES = [0.05, 0.1, 0.15, 0.2, 0.3, 0.5, Infinity];

/**
 * Répartition d'écarts par tranches, borne haute comprise : comme le seuil, que seul un écart
 * strictement plus grand dépasse. La tranche « jusqu'à 0,2 » ne compte donc aucun clip sorti
 * au seuil de 0,2.
 * @param {number[]} gaps
 * @returns {Array<{upTo: number, count: number}>} upTo : Infinity pour la dernière tranche
 */
export function gapDistribution(gaps) {
  return GAP_EDGES.map((upTo, index) => {
    const above = index === 0 ? -Infinity : GAP_EDGES.at(index - 1);
    return { upTo, count: gaps.filter(gap => gap > above && gap <= upTo).length };
  });
}
