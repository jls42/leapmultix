// Comparaison d'un clip transcrit par Whisper avec sa phrase : les nombres entendus
// doivent être ceux de la phrase, dans l'ordre, et le reste doit lui ressembler. Whisper
// écrit les nombres tantôt en chiffres, tantôt en lettres : les deux côtés passent par la
// même normalisation (minuscules, sans ponctuation, nombres en chiffres). Il ne distingue
// pas « un » de « une » : les formes féminines s'écoutent (voir docs/voix-enregistree.md).

import { numberWords as germanNumberWords } from './said/de-numbers.mjs';
import { numberWords as hindiNumberWords } from './said/hi-numbers.mjs';
import { foldJapanese, splitJapanese } from './said/ja-read.mjs';
import { numberWords as italianNumberWords } from './said/it-numbers.mjs';
import { soundKey as koreanSoundKey, splitKorean } from './said/ko-read.mjs';

/** Langues écrites en lettres latines ; les autres ajoutent leur table plus bas (WORDS.set) */
const LATIN_WORDS = {
  fr: {
    units: {
      zéro: 0,
      un: 1,
      une: 1,
      deux: 2,
      trois: 3,
      quatre: 4,
      cinq: 5,
      six: 6,
      sept: 7,
      huit: 8,
      neuf: 9,
      dix: 10,
      onze: 11,
      douze: 12,
      treize: 13,
      quatorze: 14,
      quinze: 15,
      seize: 16,
      vingt: 20,
      vingts: 20,
      trente: 30,
      quarante: 40,
      cinquante: 50,
      soixante: 60,
    },
    hundreds: ['cent', 'cents'],
    thousands: ['mille'],
    joiners: ['et'],
  },
  en: {
    units: {
      zero: 0,
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
      eleven: 11,
      twelve: 12,
      thirteen: 13,
      fourteen: 14,
      fifteen: 15,
      sixteen: 16,
      seventeen: 17,
      eighteen: 18,
      nineteen: 19,
      twenty: 20,
      thirty: 30,
      forty: 40,
      fifty: 50,
      sixty: 60,
      seventy: 70,
      eighty: 80,
      ninety: 90,
    },
    hundreds: ['hundred'],
    thousands: ['thousand'],
    joiners: ['and'],
  },
  es: {
    units: {
      cero: 0,
      un: 1,
      uno: 1,
      una: 1,
      dos: 2,
      tres: 3,
      cuatro: 4,
      cinco: 5,
      seis: 6,
      siete: 7,
      ocho: 8,
      nueve: 9,
      diez: 10,
      once: 11,
      doce: 12,
      trece: 13,
      catorce: 14,
      quince: 15,
      dieciséis: 16,
      diecisiete: 17,
      dieciocho: 18,
      diecinueve: 19,
      veinte: 20,
      veintiún: 21,
      veintiuno: 21,
      veintiuna: 21,
      veintidós: 22,
      veintitrés: 23,
      veinticuatro: 24,
      veinticinco: 25,
      veintiséis: 26,
      veintisiete: 27,
      veintiocho: 28,
      veintinueve: 29,
      treinta: 30,
      cuarenta: 40,
      cincuenta: 50,
      sesenta: 60,
      setenta: 70,
      ochenta: 80,
      noventa: 90,
      cien: 100,
      ciento: 100,
    },
    hundreds: [],
    thousands: ['mil'],
    joiners: ['y'],
  },
  // Portugais du Brésil : « dezesseis », « dezessete », « dezenove », « quatorze » ; les
  // centaines sont des mots entiers (« duzentos »), ajoutés comme les unités
  pt: {
    units: {
      zero: 0,
      um: 1,
      uma: 1,
      dois: 2,
      duas: 2,
      três: 3,
      quatro: 4,
      cinco: 5,
      seis: 6,
      sete: 7,
      oito: 8,
      nove: 9,
      dez: 10,
      onze: 11,
      doze: 12,
      treze: 13,
      quatorze: 14,
      catorze: 14,
      quinze: 15,
      dezesseis: 16,
      dezessete: 17,
      dezoito: 18,
      dezenove: 19,
      vinte: 20,
      trinta: 30,
      quarenta: 40,
      cinquenta: 50,
      sessenta: 60,
      setenta: 70,
      oitenta: 80,
      noventa: 90,
      cem: 100,
      cento: 100,
      duzentos: 200,
      duzentas: 200,
      trezentos: 300,
      trezentas: 300,
      quatrocentos: 400,
      quatrocentas: 400,
      quinhentos: 500,
      quinhentas: 500,
      seiscentos: 600,
      seiscentas: 600,
      setecentos: 700,
      setecentas: 700,
      oitocentos: 800,
      oitocentas: 800,
      novecentos: 900,
      novecentas: 900,
    },
    hundreds: [],
    thousands: ['mil'],
    joiners: ['e'],
  },
};

/**
 * Table des mots-nombres de chaque langue, par son code : une langue inconnue n'en a pas. Une
 * langue s'ajoute par WORDS.set('xx', …) : la table refuse toute propriété, pour que l'ancienne
 * écriture « WORDS.xx = … » lève une erreur au lieu de se perdre sans bruit
 */
const WORDS = Object.preventExtensions(new Map(Object.entries(LATIN_WORDS)));

/**
 * Arabe : une seule écriture par mot avant la comparaison. Les voyelles brèves, le tanwin et le
 * tatweel tombent, la hamza quitte son support (« أ », « إ », « آ » deviennent « ا »), « ة » et
 * « ى » se ramènent à « ه » et « ي », que Whisper écrit souvent à leur place, les chiffres
 * orientaux deviennent ceux du jeu, et un « و » collé à des chiffres s'en détache.
 * @param {string} text
 * @returns {string}
 */
function foldArabic(text) {
  return text
    .normalize('NFD')
    .replaceAll(/[\p{M}ـ]/gu, '')
    .replaceAll('ة', 'ه')
    .replaceAll('ى', 'ي')
    .replaceAll(/[٠-٩]/g, digit => String(digit.codePointAt(0) - 0x660))
    .replaceAll(/و(?=\d)/g, 'و ');
}

/**
 * Hindi : une seule écriture par mot. « ड़ » et « ढ़ » se ramènent à « र », qu'on entend à leur
 * place (« अड़तीस », « अरतीस »), le nukta tombe ailleurs (« हज़ार », « हजार »), le chandrabindu se
 * ramène à l'anusvara (« पाँच », « पांच »), et les chiffres devanagari deviennent ceux du jeu.
 * Les signes voyelles restent : ce sont eux qui distinguent les mots.
 * @param {string} text
 * @returns {string}
 */
function foldHindi(text) {
  return text
    .normalize('NFD')
    .replaceAll(/[डढ]\u093c/g, 'र')
    .replaceAll('\u093c', '')
    .replaceAll('\u0901', '\u0902')
    .normalize('NFC')
    .replaceAll(/[०-९]/g, digit => String(digit.codePointAt(0) - 0x966));
}

/** Écriture commune des mots d'une langue, appliquée aux deux côtés de la comparaison */
const FOLDS = new Map([
  ['ar', foldArabic],
  ['hi', foldHindi],
  ['ja', foldJapanese],
]);

/**
 * Nombres arabes, toutes formes confondues : genre, cas (« عشرون », « عشرين »), duel avec ou
 * sans son ن, « مئة » et sa graphie ancienne « مائة ». Les unités précèdent les dizaines et
 * s'y ajoutent (« خمسة وعشرون » : 5 + 20) ; « أحد عشر » se lit de même (1 + 10).
 */
const ARABIC_NUMBERS = [
  [0, 'صفر'],
  [1, 'واحد واحدة أحد إحدى'],
  [2, 'اثنان اثنين اثنتان اثنتين اثنا اثني اثنتا اثنتي'],
  [3, 'ثلاثة ثلاث'],
  [4, 'أربعة أربع'],
  [5, 'خمسة خمس'],
  [6, 'ستة ست'],
  [7, 'سبعة سبع'],
  [8, 'ثمانية ثماني ثمان'],
  [9, 'تسعة تسع'],
  [10, 'عشرة عشر'],
  [20, 'عشرون عشرين'],
  [30, 'ثلاثون ثلاثين'],
  [40, 'أربعون أربعين'],
  [50, 'خمسون خمسين'],
  [60, 'ستون ستين'],
  [70, 'سبعون سبعين'],
  [80, 'ثمانون ثمانين'],
  [90, 'تسعون تسعين'],
  [200, 'مئتان مئتين مئتا مئتي مائتان مائتين مائتا مائتي'],
  [300, 'ثلاثمئة ثلاثمائة'],
  [400, 'أربعمئة أربعمائة'],
  [500, 'خمسمئة خمسمائة'],
  [600, 'ستمئة ستمائة'],
  [700, 'سبعمئة سبعمائة'],
  [800, 'ثمانمئة ثمانمائة ثمانيمئة ثمانيمائة'],
  [900, 'تسعمئة تسعمائة'],
  [2000, 'ألفان ألفين ألفا ألفي'],
];

/**
 * Écritures de Whisper pour des nombres bien dits (essai du 6/12/2026, 4 805 clips de Sulafat) :
 * le « ث » rendu « ت » ou la voyelle longue perdue (« تمانية », « ثمنية »), « صفر » écrit
 * « سفر », « اثنين » sans son alif
 */
const ARABIC_HEARD = [
  [0, 'سفر'],
  [2, 'اثنان اثنين ثنين اتنين اثناني'],
  // « ث » rendu « س », comme le disent bien des lecteurs du Levant
  [3, 'تلاتة تلاثة ثلاتة سلاثة سلاسة ثلاسة'],
  [8, 'تمانية ثمنية تمنية'],
  // « ع » rendu « ح » : « ستة حشر », « يساوي حشرة »
  [10, 'حشر حشرة'],
];

// « و » relie chaque rang au suivant, collé au mot (« وعشرون ») : prefixes. « مئة » multiplie ce
// qui précède quand Whisper détache la centaine (« ثلاث مئة »), comme « آلاف » (« ثلاثة آلاف »)
WORDS.set('ar', {
  units: Object.fromEntries(
    [...ARABIC_NUMBERS, ...ARABIC_HEARD].flatMap(([value, forms]) =>
      forms.split(' ').map(form => [foldArabic(form), value])
    )
  ),
  hundreds: ['مئة', 'مائة', 'ميا'].map(foldArabic),
  thousands: ['ألف', 'آلاف'].map(foldArabic),
  joiners: [],
  // « وعشرون », et l'article que Whisper ajoute parfois (« قسمة الثمانية ») ; le plus long d'abord
  prefixes: ['وال', 'ال', 'و'],
});

/**
 * Autres graphies courantes des nombres hindis que Whisper peut écrire : « छः » pour « छह », et
 * celles de la bibliothèque ICU (« पन्द्रह », « चौवालीस », « तिरेपन », « तिरेसठ », « -नबे » de
 * 91 à 99)
 */
const HINDI_VARIANTS = [
  [6, 'छः'],
  // Écritures de Whisper relevées sur les clips de Sulafat : consonne finale ou voyelle voisine
  [6, 'छे'],
  [3, 'तीम'],
  [4, 'चाल'],
  [19, 'उन्नेस'],
  [1, 'इक'],
  [7, 'साद'],
  [13, 'तीरा'],
  [14, 'चादा'],
  [16, 'सोरा'],
  [18, 'ठारा'],
  [72, 'बातर'],
  [15, 'पन्द्रह'],
  [44, 'चौवालीस'],
  [53, 'तिरेपन'],
  [63, 'तिरेसठ'],
  ...Array.from({ length: 9 }, (_, i) => [91 + i, hindiNumberWords(91 + i).replace(/नवे$/, 'नबे')]),
];

/** Lettres hindies ramenées à leur son le plus proche : aspirées, rétroflexes, voyelles longues */
const HINDI_PLAIN = new Map(
  Object.entries({
    ख: 'क',
    घ: 'ग',
    छ: 'च',
    झ: 'ज',
    ठ: 'त',
    ट: 'त',
    ढ: 'द',
    ड: 'द',
    थ: 'त',
    ध: 'द',
    फ: 'प',
    भ: 'ब',
    ण: 'न',
    श: 'स',
    ष: 'स',
    ई: 'इ',
    ऊ: 'उ',
    ऐ: 'ए',
    औ: 'ओ',
    'ी': 'ि',
    'ू': 'ु',
    'ै': 'े',
    'ौ': 'ो',
  })
);

/**
 * Clé sonore d'un mot hindi : Whisper écrit les nombres comme il les entend (« सोला » pour
 * « सोलह », « उन्चास » pour « उनचास », « अरतालीस » pour « अड़तालीस »). Aspirées et rétroflexes
 * rejoignent leur consonne simple, « ड़ » devient « र », les voyelles longues leur brève, le
 * « ह » ou le « ा » final et les lettres doublées tombent. Deux paires de nombres se confondent
 * alors (« सात » et « साठ », « सत्रह » et « सत्तर ») : voir HINDI_SAME_SOUND.
 * @param {string} word
 * @returns {string}
 */
function hindiSoundKey(word) {
  const flat = word
    .normalize('NFD')
    .replaceAll(/[डढ]\u093c/g, 'र')
    .replaceAll(/[\u093c\u0901\u0902\u0903\u094d]/g, '');
  const plain = [...flat].map(letter => HINDI_PLAIN.get(letter) ?? letter).join('');
  return (
    plain
      // « तीज » pour « तीस », « जवालीस » pour « चवालीस » : « ज » final rendu « स », ailleurs « च »
      .replace(/ज$/, 'स')
      .replaceAll('ज', 'च')
      // « उंतीस », « उनतीस » : la nasale devant une consonne s'écrit ou non
      .replaceAll(/न(?=[क-ह])/g, '')
      // « तेईस » entendu « तेस »
      .replaceAll('ेइ', 'े')
      .replace(/ह$/, '')
      .replace(/ा$/, '')
      .replaceAll(/(.)\1+/gu, '$1')
  );
}

/** Mots de calcul du jeu : Whisper les colle parfois au nombre qui suit (« जमाचार », « भागदो ») */
const HINDI_OPERATORS = ['गुणा', 'जमा', 'घटा', 'भाग', 'बराबर'];
/** Consonnes que Whisper échange dans ces mots (« खटा », « कटा », « चमा », « भाक ») */
const HINDI_LOOSE = new Map(Object.entries({ ग: 'क', ज: 'च', ब: 'प', 'ो': 'ु' }));
const looseHindi = key => [...key].map(letter => HINDI_LOOSE.get(letter) ?? letter).join('');

/**
 * Ce mot de calcul et le nombre collé derrière lui, si le mot commence par lui
 * @param {string} operator - Mot de calcul essayé
 * @param {{key: string, loose: string}} heard - Clé sonore du mot entendu, et la même relâchée
 * @param {Object} words - Table de la langue (units)
 * @returns {string[]|null} null quand le mot ne se coupe pas ainsi
 */
function splitAfterHindiOperator(operator, { key, loose }, words) {
  const head = looseHindi(hindiSoundKey(operator));
  // Le « ा » qui suit le mot de calcul lui appartient (« जमा|चार ») ou ouvre le nombre
  // (« भाग|आठ » écrit « भागाट »)
  const tail = loose.startsWith(head) ? key.slice(head.length) : '';
  // « जमाए », « घटाए » : « एक » avalé dans le mot de calcul
  if (tail === 'ाए' || tail === 'ाइ') return [operator, hindiSoundKey('एक')];
  const rest = [tail.replace(/^ा/, ''), tail.replace(/^ा/, 'आ')].find(
    part => part && Object.hasOwn(words.units, part)
  );
  return rest ? [operator, rest] : null;
}

/**
 * Un mot de calcul collé au nombre qui le suit, rendu en deux mots : « जमाचार » → « जमा », « चार ».
 * Le mot n'est coupé que si ce qui reste est un nombre.
 * @param {string} word
 * @param {Object} words - Table de la langue (units, key)
 * @returns {string[]}
 */
function splitHindiOperator(word, words) {
  const key = hindiSoundKey(word);
  if (Object.hasOwn(words.units, key)) return [word];
  const loose = looseHindi(key);
  for (const operator of HINDI_OPERATORS) {
    const parts = splitAfterHindiOperator(operator, { key, loose }, words);
    if (parts) return parts;
  }
  return [word];
}

/** Nombres que leur clé sonore ne distingue pas : entendre l'un pour l'autre n'est pas une faute */
const HINDI_SAME_SOUND = [
  [7, 60],
  [17, 70],
  // Whisper écrit « 49 » quand il entend « उनतालीस » (39) : mesuré en phonèmes sur les 85 clips
  // de Sulafat concernés, tous disent « un-tā-līs »
  [39, 49],
  // De même « 69 » pour « उनसठ » (59) : les deux clips concernés disent « un-saṭh » en phonèmes,
  // refaits compris
  [59, 69],
];

// Chaque nombre de 0 à 99 a son mot : la table vient du module qui les écrit pour la voix, rangée
// par clé sonore (le plus petit nombre d'abord : « सात » vaut 7, qui seul précède « सौ »).
// « सौ » et « हज़ार » multiplient ce qui précède (« एक सौ आठ », « दो हज़ार दो सौ तेरह »)
WORDS.set('hi', {
  units: Object.fromEntries(
    [
      ...Array.from({ length: 100 }, (_, n) => [hindiSoundKey(hindiNumberWords(n)), n]),
      ...HINDI_VARIANTS.map(([value, form]) => [hindiSoundKey(form), value]),
    ].reverse()
  ),
  hundreds: ['सौ'].map(hindiSoundKey),
  thousands: ['हज़ार'].map(hindiSoundKey),
  joiners: [],
  // « 1000, 10 से विभाज्य है » : la virgule sépare deux nombres que rien d'autre ne sépare
  clauses: /,\s+/,
  key: hindiSoundKey,
  sameSound: HINDI_SAME_SOUND,
  split: splitHindiOperator,
});

/**
 * Nombres allemands, un mot chacun (« siebenundzwanzig ») : la table inverse de ceux que la voix
 * dit, et « 1 » sous les formes qu'il prend devant un mot (« ein mal », « eine Kiste »)
 */
const GERMAN_VALUES = new Map([
  ...Array.from({ length: 10000 }, (_, n) => [germanNumberWords(n), n]),
  ...['ein', 'eine', 'einen', 'einem', 'einer'].map(form => [form, 1]),
]);

/** Nom d'une table : « 7er », « siebener », « siebenerreihe », « einerreihe » */
const GERMAN_TABLE = /^(\d+|\p{L}+?)er(reihe)?$/u;

/** Valeur d'un mot allemand qui est un nombre, en chiffres ou en lettres ; sinon undefined */
function germanValue(word) {
  return /^\d+$/.test(word) ? Number(word) : GERMAN_VALUES.get(word);
}

/**
 * Un mot allemand relu : un nombre en lettres rendu en chiffres, le nom d'une table rendu en
 * nombre, « er » et « reihe » (« 7er-Reihe », « Siebenerreihe », « siebener Reihe »)
 * @param {string} word - Mot en minuscules, sans ponctuation
 * @returns {string[]}
 */
function splitGerman(word) {
  const value = GERMAN_VALUES.get(word);
  if (value !== undefined) return [String(value)];
  const table = GERMAN_TABLE.exec(word);
  const stem = table ? germanValue(table[1]) : undefined;
  if (stem === undefined) return [word];
  return [String(stem), 'er', ...(table[2] ? ['reihe'] : [])];
}

/** Mots de calcul allemands d'une phrase, dans l'ordre */
function germanOperators(text) {
  return tokens(text, 'de').filter(word => GERMAN_OPERATORS.has(word));
}
const GERMAN_OPERATORS = new Set(['mal', 'plus', 'minus', 'geteilt']);

WORDS.set('de', {
  units: {},
  hundreds: [],
  thousands: [],
  joiners: [],
  split: splitGerman,
  operators: germanOperators,
});

/** Mot sans ses accents : Whisper les oublie souvent (« Facil » pour « Fácil ») */
const withoutAccents = word => word.normalize('NFD').replaceAll(/\p{M}/gu, '');

/**
 * Écritures d'un nombre italien, sans accents (Whisper écrit « ventitre », « ventitrè ») : celle
 * de la voix, et les deux graphies de « cento » devant « otto », « ottanta », « uno » et
 * « undici » (« centootto » et « centotto », « centottanta » et « centoottanta », « centuno »)
 */
function italianSpellings(n) {
  const words = withoutAccents(italianNumberWords(n));
  return [
    words,
    words.replaceAll('centoott', 'centott'),
    words.replaceAll('centott', 'centoott'),
    words.replaceAll('centou', 'centu'),
  ];
}

/**
 * Nombres italiens, un mot chacun (« ventotto », « duemiladuecentotredici ») : la table inverse
 * de 0 à 9 999, et « 1 » sous ses formes d'article (« un gruppo », « una scatola », « un'amica »)
 */
const ITALIAN_VALUES = Object.fromEntries([
  ...Array.from({ length: 10000 }, (_, n) => italianSpellings(n).map(form => [form, n])).flat(),
  ['un', 1],
  ['una', 1],
]);

/** Mots de calcul italiens d'une phrase, dans l'ordre, sans accent (Whisper écrit aussi « piu ») */
function italianOperators(text) {
  return tokens(text, 'it')
    .map(withoutAccents)
    .filter(word => ITALIAN_OPERATORS.has(word));
}
const ITALIAN_OPERATORS = new Set(['per', 'piu', 'meno', 'diviso']);

// Un mot par nombre, cherché sans accents (key). Les mots s'additionnent quand Whisper coupe un
// nombre (« mille duecentocinquanta », « cento venti ») ; « cento », « mille » et « mila » écrits
// à part multiplient ce qui précède (« tre cento », « due mila »)
WORDS.set('it', {
  units: ITALIAN_VALUES,
  hundreds: ['cento'],
  thousands: ['mille', 'mila'],
  joiners: [],
  key: withoutAccents,
  operators: italianOperators,
});

// Coréen : chaque mot est découpé en nombres et en syllabes (said/ko-read.mjs), le nombre en
// lettres relu d'un seul tenant : aucune table de mots à additionner ici
WORDS.set('ko', {
  units: {},
  hundreds: [],
  thousands: [],
  joiners: [],
  split: splitKorean,
  // Un mot de calcul entendu pour un autre (« 더하기 » pour « 곱하기 ») ne change que deux
  // syllabes : la ressemblance ne le voit pas, la suite des mots de calcul si
  operators: ['곱하기', '더하기', '빼기', '나누기'],
  // Whisper écrit « 빼기 » de bien des façons qui se prononcent de même (« 46백이사 », « 16배기 2 ») :
  // une transcription de même clé sonore que la phrase dit la phrase
  soundKey: koreanSoundKey,
});

// Japonais : pas d'espaces, trois écritures mêlées. La phrase se compare caractère par caractère
// (said/ja-read.mjs), les nombres en chiffres d'un seul tenant ; les mots de calcul sont ceux
// de la phrase du jeu, en hiragana, auxquels les écritures de Whisper sont ramenées
WORDS.set('ja', {
  units: {},
  hundreds: [],
  thousands: [],
  joiners: [],
  split: splitJapanese,
  operators: ['かける', 'たす', 'ひく', 'わる'],
});

/** Mots d'une phrase : minuscules, sans ponctuation (tirets compris), écriture de la langue */
function tokens(text, lang) {
  const fold = FOLDS.get(lang);
  return (fold ? fold(String(text)) : String(text))
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * Ajoute un mot-nombre à la valeur en cours (null si le mot ne s'y enchaîne pas). « mille »
 * multiplie ce qui précède (« deux mille » : 2000) ; « cent » ne multiplie que la partie sous
 * mille (« deux mille deux cent treize » : 2213, pas 200 213)
 */
function extend(value, token, words, previous) {
  if (words.thousands.includes(token)) return (value || 1) * 1000;
  if (words.hundreds.includes(token)) {
    const belowThousand = value % 1000;
    return value - belowThousand + (belowThousand || 1) * 100;
  }
  const unit = words.units[token];
  if (unit === undefined) return null;
  // Français : « quatre-vingt(s) » vaut 80, pas 4 + 20
  if (unit === 20 && previous === 'quatre') return value - 4 + 80;
  return value + unit;
}

/** Le mot est-il un mot-nombre de la langue ? */
function isNumberWord(token, words) {
  return (
    Object.hasOwn(words.units, token) ||
    words.hundreds.includes(token) ||
    words.thousands.includes(token)
  );
}

/**
 * Le mot-nombre qui suit un mot de liaison collé devant (prefixes), le premier qui convient
 * @returns {string|null} null quand aucun mot de liaison ne laisse un mot-nombre
 */
function withoutPrefix(token, words) {
  for (const prefix of words.prefixes) {
    const bare = token.startsWith(prefix) ? token.slice(prefix.length) : '';
    if (bare && isNumberWord(bare, words)) return bare;
  }
  return null;
}

/**
 * Mot-nombre porté par un mot : lui-même, ou ce qui suit un mot de liaison collé devant
 * (arabe : « وعشرون » se lit « عشرون », « الثمانية » « ثمانية » ; « واحد », nombre à lui seul,
 * reste entier)
 */
function numberToken(token, words) {
  if (words?.key) {
    const key = words.key(token);
    return isNumberWord(key, words) ? key : token;
  }
  if (!words?.prefixes || isNumberWord(token, words)) return token;
  return withoutPrefix(token, words) ?? token;
}

/**
 * Proposition normalisée : minuscules, sans ponctuation, chaque nombre écrit en lettres
 * remplacé par ses chiffres (« une fois sept » → « 1 fois 7 »).
 * @param {string} text
 * @param {string} lang
 * @returns {string[]} mots
 */
function normalizeClause(text, lang) {
  const words = WORDS.get(lang);
  const out = [];
  let value = null;
  let previous = null;
  const flush = () => {
    if (value !== null) out.push(String(value));
    value = null;
  };
  const split = words?.split;
  const heard = split ? tokens(text, lang).flatMap(word => split(word, words)) : tokens(text, lang);
  for (const word of heard) {
    const token = numberToken(word, words);
    const joins = value !== null && words?.joiners.includes(token);
    const next = words ? extend(value ?? 0, token, words, previous) : null;
    if (joins) {
      // « vingt et un » : « et » continue le nombre sans rien ajouter
    } else if (next !== null) {
      value = next;
    } else {
      flush();
      out.push(word);
    }
    previous = token;
  }
  flush();
  return out;
}

/**
 * Phrase normalisée, proposition par proposition quand la langue coupe ses nombres à la virgule
 * (clauses) : deux nombres voisins ne s'additionnent alors pas (hindi : « एक हज़ार, दस »)
 * @param {string} text
 * @param {string} lang
 * @returns {string[]} mots
 */
export function normalizeForComparison(text, lang) {
  const clauses = WORDS.get(lang)?.clauses;
  if (!clauses) return normalizeClause(text, lang);
  return String(text)
    .split(clauses)
    .flatMap(clause => normalizeClause(clause, lang));
}

const numbersOf = words => words.filter(word => /^\d+$/.test(word)).map(Number);

/**
 * Mots d'une liste trouvés dans un texte, dans l'ordre du texte ; à une même place, le premier
 * de la liste l'emporte, et la recherche reprend après lui
 * @param {string} text
 * @param {string[]} words
 * @returns {string[]}
 */
function wordsFound(text, words) {
  const found = [];
  let at = 0;
  while (at < text.length) {
    const word = words.find(candidate => text.startsWith(candidate, at));
    if (word) found.push(word);
    at += word ? word.length : 1;
  }
  return found;
}

/**
 * Mots de calcul d'une phrase, dans l'ordre, pour les langues qui les déclarent (operators).
 * Les espaces ne comptent pas : Whisper écrit aussi « 곱 하기 ».
 * @param {string} text
 * @param {string} lang
 * @returns {string[]}
 */
function operatorsOf(text, lang) {
  const operators = WORDS.get(lang)?.operators;
  if (!operators) return [];
  // Une langue dont les mots de calcul s'écrivent de plusieurs façons les reconnaît elle-même
  if (typeof operators === 'function') return operators(text);
  return wordsFound(String(text).replaceAll(/\s+/g, ''), operators);
}

/**
 * Mots de calcul du français, de l'anglais, de l'espagnol et du portugais : écriture sans accent
 * (Whisper écrit aussi « mas ») → signe. « diviser » s'entend comme « divisé ». « mois » pour
 * « moins » n'y est pas, exprès : rien ne dit si c'est Whisper ou la voix, le clip s'écoute.
 */
const LATIN_OPERATORS = new Map([
  ['fr', { fois: '×', plus: '+', moins: '−', divise: '÷', diviser: '÷' }],
  ['en', { times: '×', plus: '+', minus: '−', divided: '÷' }],
  ['es', { por: '×', mas: '+', menos: '−', dividido: '÷' }],
  ['pt', { vezes: '×', mais: '+', menos: '−', dividido: '÷' }],
]);
// Des mots entiers, dans l'ordre : « plus » ne se cherche pas dans « plusieurs »
for (const [lang, signs] of LATIN_OPERATORS) {
  const signOf = new Map(Object.entries(signs));
  WORDS.get(lang).operators = text =>
    tokens(text, lang)
      .map(word => signOf.get(withoutAccents(word)))
      .filter(Boolean);
}

/**
 * Mots de calcul arabes, dans l'écriture pliée et tels que Whisper les écrit aussi : « و » ou
 * l'article collés devant, hamza tombée (« زايد »), « ك » pour « ق » (« ناكص », « الكسمة »), nom ou verbe
 * de la même racine (« القسمة », « تقسيم », « نقص »)
 */
const ARABIC_OPERATORS = [
  ['ضرب', /^(?:و|ال)?ضرب/u],
  ['زائد', /^و?زا[ئيءى]?د/u],
  ['ناقص', /^و?(?:نا[قك]ص|نقص)/u],
  ['قسمة', /^(?:ال|و|ت)?[قك]سم/u],
];

/** Mots de calcul d'une phrase arabe, dans l'ordre, chacun sous son nom */
function arabicOperators(text) {
  return tokens(text, 'ar')
    .map(word => ARABIC_OPERATORS.find(([, pattern]) => pattern.test(word))?.at(0))
    .filter(Boolean);
}
WORDS.get('ar').operators = arabicOperators;

/**
 * Mots de calcul d'une phrase hindie, dans l'ordre : reconnus à leur clé sonore, consonnes
 * voisines comprises (« खटा », « चमा », « भाक »), collés ou non au nombre qui suit
 */
function hindiOperators(text) {
  const names = HINDI_OPERATORS.filter(word => word !== 'बराबर').map(word => [
    word,
    looseHindi(hindiSoundKey(word)),
  ]);
  return tokens(text, 'hi')
    .flatMap(word => splitHindiOperator(word, WORDS.get('hi')))
    .map(word => {
      const key = looseHindi(hindiSoundKey(word));
      return names.find(([, name]) => key.startsWith(name))?.at(0);
    })
    .filter(Boolean);
}
WORDS.get('hi').operators = hindiOperators;

export function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/**
 * Ressemblance en dessous de laquelle un clip est à réécouter, même avec les bons nombres.
 * Basse exprès : Whisper confond souvent des homophones (« éclatent » / « éclates »,
 * « reste-t-il » / « restent-ils ») ; ce sont les nombres et les signes qui signalent un vrai
 * défaut : « 3 plus 4 » pour « 3 fois 4 » garde 0,67 de ressemblance.
 */
export const MIN_SIMILARITY = 0.5;

/**
 * Langues au contrôle strict : ressemblance d'au moins 0,85, et pas plus d'un mot en trop.
 * Réglé sur les 7 437 clips anglais de Jane (Mistral), le 26/09/2026 : la règle de base
 * laissait passer une attaque de mot ratée (« Try again! » entendu « Cry again ») et un
 * charabia inventé par la synthèse, que les nombres ne trahissent pas. Le français garde la
 * règle de base : sans transcriptions pour le régler, ses homophones le noieraient d'alertes.
 */
const STRICT = { minSimilarity: 0.85, maxExtraWords: 1 };
/**
 * Coréen : la phrase se compare syllabe par syllabe (said/ko-read.mjs), donc le même seuil, et
 * deux syllabes en trop au plus. Réglé sur les 8 000 premiers clips de Sulafat, le 7/12/2026 :
 * 7 718 des 7 788 clips aux bons nombres ressemblent à 1 ; sous 0,85 il n'en reste que 9, dont
 * « 모험 모델 » pour « 모험 모드 » et « 받셈 » pour « 덧셈 ».
 */
const STRICT_SYLLABLES = { minSimilarity: 0.85, maxExtraWords: 2 };
// Japonais : comparé caractère par caractère lui aussi (said/ja-read.mjs). Sur les 1 738 premiers
// clips de Sulafat, le 7/12/2026, une fois les écritures de Whisper ramenées à celles du jeu,
// 1 730 ressemblent à 1 ; les huit autres ont un nombre ou un mot de calcul mal entendu.
export const STRICT_LANGS = {
  en: STRICT,
  es: STRICT,
  pt: STRICT,
  ko: STRICT_SYLLABLES,
  ja: STRICT_SYLLABLES,
};
const STRICT_BY_LANG = new Map(Object.entries(STRICT_LANGS));

/**
 * Écritures de Whisper sans défaut de voix, ramenées aux mots de la phrase avant la
 * comparaison : « watt » pour le « what » des questions à trou, « 18-4 » pour « 18 minus 4 »,
 * « 8 x 10 » pour « 8 times 10 », en espagnol « 30 y 1 » pour « treinta y uno » (31), et le
 * séparateur des milliers de chaque langue (« 2,213 », « 2.213 », « 2 213 » pour 2213). Un
 * séparateur n'est retiré que devant trois chiffres exactement : « 3,45 » ou « 10 11 » restent
 * deux nombres. Une langue s'ajoute par WHISPER_SPELLINGS.set('xx', […]) : comme WORDS, la table
 * refuse l'ancienne écriture « WHISPER_SPELLINGS.xx = … ».
 * @type {Map<string, Array<[RegExp, string | ((match: string, ...groups: string[]) => string)]>>}
 */
const WHISPER_SPELLINGS = Object.preventExtensions(
  new Map(
    Object.entries({
      // Les signes, relevés sur les trois voix le 22/12/2026 : « 6 x 3 », « 12-7 » (le « + » une
      // fois, collé au premier nombre : « 3+, 18 »)
      fr: [
        [/(?<=\d)[ \u00a0\u202f](?=\d{3}(?!\d))/g, ''],
        [/(\d)\s*[x×]\s*(?=\d)/gi, '$1 fois '],
        [/(\d)\s*-\s*(?=\d)/g, '$1 moins '],
        [/(\d)\s*\+[\s,]*(?=\d)/g, '$1 plus '],
      ],
      en: [
        [/(?<=\d),(?=\d{3}(?!\d))/g, ''],
        [/\bwatt\b/gi, 'what'],
        [/(\d)\s*-\s*(\d)/g, '$1 minus $2'],
        [/(\d)\s*[x×]\s*(\d)/gi, '$1 times $2'],
        [/(\d)\s*\+[\s,]*(?=\d)/g, '$1 plus '],
      ],
      es: [
        [/(?<=\d)\.(?=\d{3}(?!\d))/g, ''],
        [/\b([2-9]0) y ([1-9])\b/g, (_match, tens, unit) => String(Number(tens) + Number(unit))],
        [/(\d)\s*-\s*(\d)/g, '$1 menos $2'],
        [/(\d)\s*[x×]\s*(\d)/gi, '$1 por $2'],
        [/(\d)\s*\+[\s,]*(?=\d)/g, '$1 más '],
      ],
      // « Quanto a 4 mais 17? » pour « Quanto é… » (68 clips de Sulafat sur 1 907 : en phonèmes, ils se
      // disent comme ceux que Whisper écrit « é ») et « taboada », autre graphie de « tabuada »
      pt: [
        [/(?<=\d)\.(?=\d{3}(?!\d))/g, ''],
        [/\bquanto a(?= \d)/gi, 'quanto é'],
        [/\btaboada\b/gi, 'tabuada'],
        [/\b([2-9]0) e ([1-9])\b/g, (_match, tens, unit) => String(Number(tens) + Number(unit))],
        [/(\d)\s*-\s*(\d)/g, '$1 menos $2'],
        [/(\d)\s*[x×]\s*(\d)/gi, '$1 vezes $2'],
        [/(\d)\s*\+[\s,]*(?=\d)/g, '$1 mais '],
      ],
    })
  )
);

/** Dizaines arabes en lettres, écriture pliée : « 4 وستون » se lit 64 */
const ARABIC_TENS = new Map(
  ARABIC_NUMBERS.filter(([value]) => value >= 20 && value <= 90).flatMap(([value, forms]) =>
    forms.split(' ').map(form => [foldArabic(form), value])
  )
);
/** Unités arabes de 1 à 9 en lettres, écriture pliée : « أربعة 10 » se lit 14 */
const ARABIC_UNIT_WORDS = new Set([
  ...[...ARABIC_NUMBERS, ...ARABIC_HEARD]
    .filter(([value]) => value >= 1 && value <= 9)
    .flatMap(([, forms]) => forms.split(' ').map(foldArabic)),
  'احد',
  'احدي',
]);

/**
 * La dizaine que porte le mot qui suit des centaines : lui-même, ou ce qui suit un « و » collé
 * devant (« وستون ») quand aucun « و » détaché ne le précède déjà (« و ستون »)
 * @param {string} word
 * @param {boolean} afterAnd - Un « و » détaché précède le mot
 * @returns {number|undefined}
 */
function arabicTensAfterHundreds(word, afterAnd) {
  const glued = !afterAnd && word.startsWith('و');
  return ARABIC_TENS.get(glued ? word.slice(1) : word);
}

// Arabe : Whisper écrit souvent un nombre composé comme il s'entend, l'unité puis la dizaine
// (« 3 و 30 », « 6.90 », « 4 وستون » pour 33, 96, 64 ; « 4 10 », « 9 عشر » pour 14, 19), et les
// signes à la place des mots. Deux unités (« 3 و 6 ») restent deux nombres : le clip s'écoute.
WHISPER_SPELLINGS.set('ar', [
  // « 700 وستون », « 3500 واحد » : les centaines en chiffres, la suite en lettres (760, 3501)
  [
    /(?<!\d)(\d*[1-9]00)(\s*و\s+|\s*)(\p{L}+)(?![\p{L}\p{N}])/gu,
    (match, hundreds, gap, word) => {
      const tens = arabicTensAfterHundreds(word, gap.includes('و'));
      return tens === undefined ? match : String(Number(hundreds) + tens);
    },
  ],
  [
    /(?<!\d)(\d*[1-9]00)\s+و?(?:واحد|احد)(?![\p{L}\p{N}])/gu,
    (_match, hundreds) => String(Number(hundreds) + 1),
  ],
  // « 507 و60 » : la centaine et l'unité, puis la dizaine (567)
  [/(?<!\d)([1-9])0([1-9])\s*و\s*([2-9])0(?!\d)/g, '$1$3$2'],
  // « 32 و 30 » : le nombre déjà écrit, puis sa dizaine redite
  [/(?<!\d)([2-9])([1-9])\s*و\s*\1(?:0)(?!\d)/g, '$1$2'],
  // « أربعة 10 », « أحد 10 » : l'unité en lettres, « عشر » en chiffres
  [
    /(?<![\p{L}\p{N}])(\p{L}+)\s+10(?!\d)/gu,
    (match, word) => (ARABIC_UNIT_WORDS.has(word) ? `${word} عشر` : match),
  ],
  [/(\d)\s*-\s*(?=\d|كم)/g, '$1 ناقص '],
  [/(\d)\s*[x×]\s*(?=\d)/gi, '$1 ضرب '],
  [/(\d)\s*\+\s*(?=\d)/g, '$1 زائد '],
  [/(\d)\s*[÷/]\s*(?=\d)/g, '$1 قسمة '],
  [/(\d)\s*=\s*(?=\d)/g, '$1 يساوي '],
  [
    /(?<!\d)([1-9])(?:\s*و\s*|[.,]\s*|\s+)([2-9]0)(?!\d)/g,
    (_match, unit, tens) => String(Number(tens) + Number(unit)),
  ],
  [
    /(?<!\d)([1-9])-?\s*و\s*(\p{L}+)(?![\p{L}\p{N}])/gu,
    (match, unit, word) => {
      const tens = ARABIC_TENS.get(word);
      return tens === undefined ? match : String(tens + Number(unit));
    },
  ],
  [
    /(?<!\d)([1-9])(?:[.,]\s*|\s+)(?:10|عشر|عشره|حشر|حشره)(?![\p{L}\p{N}])/gu,
    (_match, unit) => String(10 + Number(unit)),
  ],
]);

// Hindi : Whisper écrit en lettres latines les mots venus de l'anglais, et les signes à la place
// des mots
WHISPER_SPELLINGS.set('hi', [
  [/\bquiz\b/gi, 'क्विज़'],
  [/\bstopwatch\b/gi, 'स्टॉपवॉच'],
  [/\badventure\b/gi, 'एडवेंचर'],
  [/\barcade\b/gi, 'आर्केड'],
  [/\bmode\b/gi, 'मोड'],
  [/(\d)\s*[x×*]\s*(?=\d)/gi, '$1 गुणा '],
  [/(\d)\s*\+\s*(?=\d)/g, '$1 जमा '],
  [/(\d)\s*-\s*(?=\d)/g, '$1 घटा '],
  [/(\d)\s*[÷/]\s*(?=\d)/g, '$1 भाग '],
  [/(\d)\s*=\s*(?=\d)/g, '$1 बराबर '],
  [/(?<=\d),(?=\d{3}(?!\d))/g, ''],
]);

/** Unités sino-coréennes : syllabe → valeur (« 일 » : 1 … « 구 » : 9) */
const KOREAN_UNITS = new Map([...'일이삼사오육칠팔구'].map((syllable, i) => [syllable, i + 1]));

// Coréen, relevé sur les clips de Sulafat : Whisper écrit souvent la dizaine en chiffres et
// l'unité en lettres (« 10일 » pour « 십일 », 11 ; « 10이와 » pour « 십이와 », 12 와), une
// lettre latine pour un nombre d'une syllabe dit seul (« E » pour « 이 », « O » pour « 오 »),
// « 백이 » ou « 배기 » pour « 빼기 » (seule la tension de la consonne les sépare), et les signes à
// la place des mots
WHISPER_SPELLINGS.set('ko', [
  [/(?<=\d),(?=\d{3}(?!\d))/g, ''],
  [
    /(?<!\d)(\d*[1-9]0)([일이삼사오육칠팔구])(?=[와과]?(?![가-힣\d]))/g,
    (_match, tens, unit) => String(Number(tens) + KOREAN_UNITS.get(unit)),
  ],
  [/(?<![\p{L}\p{N}])E(?![\p{L}\p{N}])/gu, '2'],
  [/(?<![\p{L}\p{N}])O(?![\p{L}\p{N}])/gu, '5'],
  [/(\d)\s*-\s*100이(?![가-힣])/g, '$1 빼기'],
  [/(\d)\s*(?:백이|배기)(?![가-힣])/g, '$1 빼기'],
  // « 4x 얼마가 » : le signe, même sans nombre après lui (question à trou)
  [/(\d)\s*[x×*](?![a-z])\s*/gi, '$1 곱하기 '],
  [/(\d)\s*\+\s*(?=\d)/g, '$1 더하기 '],
  [/(\d)\s*[-−]\s*(?=\d)/g, '$1 빼기 '],
  [/(\d)\s*[÷/]\s*(?=\d)/g, '$1 나누기 '],
  [/(\d)\s*=\s*(?=\d)/g, '$1 답은 '],
]);

/**
 * Japonais : mots que le jeu écrit en hiragana pour les enfants, et que Whisper écrit en kanji
 * (ou autrement en katakana) : son écriture → celle des phrases du jeu. Relevé sur les clips
 * de Sulafat du 7/12/2026 ; une phrase nouvelle du jeu peut demander ses mots ici.
 */
const JAPANESE_SPELLINGS = [
  ['個', 'こ'],
  ['枝', 'えだ'],
  ['止ま', 'とま'],
  ['飛ん', 'とん'],
  ['全部', 'ぜんぶ'],
  ['鉛筆', 'えんぴつ'],
  ['友達', '友だち'],
  ['残り', 'のこり'],
  ['風船', 'ふうせん'],
  ['割れ', 'われ'],
  ['作っ', 'つくっ'],
  ['子供', '子ども'],
  ['カゴ', 'かご'],
  ['リンゴ', 'りんご'],
  ['箱', 'はこ'],
  ['進む', 'すすむ'],
  ['残念', 'ざんねん'],
  ['正解', 'せいかい'],
  ['お見事', 'おみごと'],
  ['素晴らしい', 'すばらしい'],
  ['凄い', 'すごい'],
  ['発見', 'はっけん'],
  ['冒険', 'ぼうけん'],
  ['宇宙', 'うちゅう'],
  ['出発', 'しゅっぱつ'],
  ['不思議', 'ふしぎ'],
  ['世界', 'せかい'],
  ['探検', 'たんけん'],
  ['選ん', 'えらん'],
  ['一緒', 'いっしょ'],
  ['足し算', 'たし算'],
  ['引き算', 'ひき算'],
  ['割り算', 'わり算'],
  ['難しい', 'むずかしい'],
  ['簡単', 'かんたん'],
  ['普通', 'ふつう'],
  ['キャンディー', 'キャンディ'],
  ['調子', 'ちょうし'],
  ['打たない', 'うたない'],
  ['間違い', 'まちがい'],
  ['始め', 'はじめ'],
  ['魔法', 'まほう'],
  ['過ご', 'すご'],
  ['減っ', 'へっ'],
  ['出来', 'でき'],
  ['良く', 'よく'],
];

// Japonais, relevé sur les clips de Sulafat du 7/12/2026 : Whisper écrit les signes à la place
// des mots de calcul (« 7×4は29 », « 20-16は3 »), ou leur kanji (« 足す », « 割る », « 12割2 »),
// « ゼロ » pour 0, et le kanji des mots que le jeu écrit en hiragana. « 線は » : « せん » (1000)
// en tête de phrase, écrit comme le mot « ligne »
WHISPER_SPELLINGS.set('ja', [
  [/(?<=\d),(?=\d{3}(?!\d))/g, ''],
  [/ゼロ|零/g, '0'],
  [/(\d)\s*[x×*]\s*/gi, '$1かける'],
  [/(\d)\s*\+\s*/g, '$1たす'],
  [/(\d)\s*[-−–]\s*(?=\d|いくつ)/g, '$1ひく'],
  [/(\d)\s*[÷/]\s*/g, '$1わる'],
  [/掛ける/g, 'かける'],
  [/足す/g, 'たす'],
  [/引く/g, 'ひく'],
  [/割る/g, 'わる'],
  [/(?<=\d)割、?(?=\d|いくつ)/g, 'わる'],
  [/割り切れる/g, 'わりきれる'],
  [/の段/g, 'のだん'],
  [/^線は(?=\d+でわりきれる)/g, '1000は'],
  ...JAPANESE_SPELLINGS,
]);
// Allemand, relevé sur les 9 942 clips de Sulafat (8/12/2026) : le séparateur des milliers, le
// nombre collé à « mal » (« zweimal fünf », « Achtmal. Wie viel ist 48? »), « jedesmal », les
// intitulés à trait d'union écrits en un mot ou coupés ailleurs, et les signes à la place des mots
WHISPER_SPELLINGS.set('de', [
  [/(?<=\d)\.(?=\d{3}(?!\d))/g, ''],
  // Seulement devant un autre mot, même après un point ou un point d'interrogation que Whisper
  // ajoute : « Versuch es noch einmal. » en fin de phrase reste un mot
  [
    /\b(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf)mal(?=[,.?]?\s+(?:\d|\p{L}))/giu,
    '$1 mal',
  ],
  // « jedes Mal » des énoncés, écrit en un mot : le « Mal » compte parmi les mots de calcul
  [/\bjedesmal\b/gi, 'jedes Mal'],
  // « Stoppuhr-Modus » écrit « Stopp-Uhrmodus », « Abenteuer-Modus » écrit « Abenteuermodus »
  [/\bStopp-\s?Uhr/gi, 'Stoppuhr'],
  [/(?<=\p{L})modus\b/giu, ' Modus'],
  // « 10. Reihe » : « Zehnerreihe », que Whisper écrit comme un rang (une écoute à l'aveugle
  // entend bien « Zehnerreihe »)
  [/(?<=\d)\.\s*Reihe\b/g, 'er-Reihe'],
  [/(\d)\s*[x×*]\s*(?=\d)/gi, '$1 mal '],
  [/(\d)\s*\+\s*(?=\d)/g, '$1 plus '],
  [/(\d)\s*[-−–]\s*(?=\d)/g, '$1 minus '],
  [/(\d)\s*[÷/:]\s*(?=\d)/g, '$1 geteilt durch '],
  [/(\d)\s*=\s*(?=\d)/g, '$1 ist '],
]);

// Italien : le séparateur des milliers, et les signes à la place des mots, question à trou
// comprise (« 7 x quanto fa 21 » : le signe n'y est pas suivi d'un chiffre)
WHISPER_SPELLINGS.set('it', [
  [/(?<=\d)\.(?=\d{3}(?!\d))/g, ''],
  [/(\d)\s*[x×*]\s*(?=\d|quanto\b)/gi, '$1 per '],
  [/(\d)\s*\+\s*(?=\d|quanto\b)/gi, '$1 più '],
  [/(\d)\s*[-−]\s*(?=\d|quanto\b)/gi, '$1 meno '],
  [/(\d)\s*[÷/:]\s*(?=\d|quanto\b)/gi, '$1 diviso '],
  [/(\d)\s*=\s*(?=\d)/g, '$1 fa '],
]);

/**
 * Vocabulaire donné à Whisper pour une seconde écoute : les mots de calcul et les nombres de la
 * langue, jamais une phrase du jeu. Il fixe l'écriture (« 빼기 » plutôt que « 백이 »), pas ce
 * qui est dit.
 */
const LISTENING_VOCABULARY = new Map(
  Object.entries({
    ar: 'حساب. ضرب، زائد، ناقص، قسمة، يساوي، كم يساوي. صفر، واحد، اثنان، ثلاثة، أربعة، خمسة، ستة، سبعة، ثمانية، تسعة، عشرة، أحد عشر، اثنا عشر، عشرون، ثلاثون، أربعون، خمسون، ستون، سبعون، ثمانون، تسعون، مئة، ألف.',
    hi: 'गणित। गुणा, जमा, घटा, भाग, बराबर, कितना होता है। शून्य, एक, दो, तीन, चार, पाँच, छह, सात, आठ, नौ, दस, ग्यारह, बारह, तेरह, चौदह, पंद्रह, सोलह, सत्रह, अठारह, उन्नीस, बीस, तेईस, तीस, चालीस, पचास, साठ, सत्तर, अस्सी, नब्बे, सौ, हज़ार।',
    ko: '수학. 곱하기, 더하기, 빼기, 나누기, 답은, 얼마일까요, 같을까요, 나누어떨어져요. 영, 일, 이, 삼, 사, 오, 육, 칠, 팔, 구, 십, 십일, 십이, 이십, 삼십, 사십, 오십, 육십, 칠십, 팔십, 구십, 백, 천.',
    ja: '算数。かける、たす、ひく、わる、いくつ、になる、わりきれる、のだん。0、1、2、3、4、5、6、7、8、9、10、11、12、20、30、40、50、100、1000。',
  })
);

/** Silence mis autour du clip à la seconde écoute : Whisper avale parfois un premier mot net */
const LEAD_SILENCE_SECONDS = 0.6;

/**
 * Secondes écoutes d'une langue, dans l'ordre : le clip entre deux silences, puis de même avec
 * le vocabulaire de la langue. Aucune pour une langue qui n'en déclare pas : sa première écoute
 * fait seule foi.
 * @param {string} lang
 * @returns {Array<{name: string, leadSilence: number, prompt?: string}>}
 */
export function secondListenings(lang) {
  const prompt = LISTENING_VOCABULARY.get(lang);
  if (!prompt) return [];
  return [
    { name: 'silence', leadSilence: LEAD_SILENCE_SECONDS },
    { name: 'vocabulaire', leadSilence: LEAD_SILENCE_SECONDS, prompt },
  ];
}

/** Transcription aux écritures de Whisper ramenées (voir WHISPER_SPELLINGS) */
function respelled(heard, lang) {
  // Les écritures se cherchent dans l'écriture commune de la langue (arabe : sans voyelles)
  const fold = FOLDS.get(lang);
  return (WHISPER_SPELLINGS.get(lang) ?? []).reduce(
    (text, [pattern, replacement]) => text.replaceAll(pattern, replacement),
    fold ? fold(String(heard)) : String(heard)
  );
}

/**
 * Même son : le même nombre, ou les mêmes centaines et deux derniers chiffres que la langue
 * confond à l'oreille (hindi : 270 « दो सौ सत्तर » relu 217)
 * @param {number} n
 * @param {number} m
 * @param {string} lang
 * @returns {boolean}
 */
function soundsSame(n, m, lang) {
  if (n === m) return true;
  const pairs = WORDS.get(lang)?.sameSound ?? [];
  return (
    Math.floor(n / 100) === Math.floor(m / 100) &&
    pairs.some(pair => pair.includes(n % 100) && pair.includes(m % 100))
  );
}

/**
 * Les nombres entendus sont ceux de la phrase, dans l'ordre, à un même son près
 * @param {number[]} expected
 * @param {number[]} heard
 * @param {string} lang
 * @returns {boolean}
 */
function sameNumbers(expected, heard, lang) {
  return (
    expected.length === heard.length && expected.every((n, i) => soundsSame(n, heard.at(i), lang))
  );
}

/**
 * Transcription trop éloignée de la phrase : selon le contrôle strict de la langue si elle en a
 * un (STRICT_LANGS), sinon selon la ressemblance de base
 * @param {number} similarity
 * @param {number} extraWords
 * @param {string} lang
 * @returns {boolean}
 */
function isDoubtful(similarity, extraWords, lang) {
  const strict = STRICT_BY_LANG.get(lang);
  if (!strict) return similarity < MIN_SIMILARITY;
  return similarity < strict.minSimilarity || extraWords > strict.maxExtraWords;
}

/**
 * Compare la transcription d'un clip à sa phrase
 * @param {string} expected - Phrase de speak() (ou texte dit)
 * @param {string} heard - Transcription
 * @param {string} lang
 * @returns {{numbersMatch: boolean, operatorsMatch: boolean, sameSounds: boolean, similarity: number, extraWords: number, flagged: boolean, expectedNumbers: number[], heardNumbers: number[]}}
 */
export function compareTranscript(expected, heard, lang) {
  const read = respelled(heard, lang);
  const a = normalizeForComparison(expected, lang);
  const b = normalizeForComparison(read, lang);
  const operatorsMatch =
    operatorsOf(expected, lang).join(' ') === operatorsOf(read, lang).join(' ');
  const expectedNumbers = numbersOf(a);
  const heardNumbers = numbersOf(b);
  const numbersMatch = sameNumbers(expectedNumbers, heardNumbers, lang);
  // Les accents ne comptent pas dans la ressemblance ; les nombres, déjà lus, ne changent pas
  const similarity =
    1 -
    editDistance(a.map(withoutAccents), b.map(withoutAccents)) / Math.max(a.length, b.length, 1);
  const extraWords = b.length - a.length;
  const doubtful = isDoubtful(similarity, extraWords, lang);
  // Même suite de sons que la phrase (langues qui ont une clé sonore) : le clip dit la phrase,
  // quoi que la transcription ait écrit
  const key = WORDS.get(lang)?.soundKey;
  const sameSounds = Boolean(key) && key(expected) === key(heard);
  return {
    numbersMatch,
    operatorsMatch,
    sameSounds,
    similarity: Math.round(similarity * 1000) / 1000,
    extraWords,
    flagged: !sameSounds && (!numbersMatch || !operatorsMatch || doubtful),
    expectedNumbers,
    heardNumbers,
  };
}
