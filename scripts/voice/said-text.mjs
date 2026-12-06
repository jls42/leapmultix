// Texte dit par la voix enregistrée : la phrase passée à speak(), réécrite là où la
// synthèse risque de mal la prononcer. Le clip reste rangé sous l'empreinte de la phrase
// de speak() ; la voix de l'appareil, en repli, lit toujours cette phrase-là.
//
// Quatre réécritures :
// - l'accord en genre des nombres qui finissent par 1, que les chiffres ne portent pas.
//   « Combien font 1 fois 7 ? » se dit « une fois 7 » (fois est féminin), « 21 pommes » se
//   dit « vingt et une pommes » ; en espagnol « 1 caja » se dit « una caja » et « 21 niños »
//   « veintiún niños ». Un nombre seul garde sa lecture par défaut ;
// - en français, « de » élidé devant « un » et « une » : « 9 boîtes d'une pomme », « 10 groupes
//   d'un enfant » (et non « de une pomme ») ;
// - en espagnol, tous les autres nombres en lettres (« 7 por 8 » : « siete por ocho ») : écrit
//   ainsi, un nombre ne se lit que d'une façon ;
// - un texte imposé (SAID_OVERRIDES) pour une phrase que la voix prononce mal essai après
//   essai : la liste se relit, chaque entrée dit pourquoi.

/**
 * Textes dits imposés, par langue : phrase exacte de speak() → texte envoyé à la synthèse.
 * Seulement après plusieurs essais mal dits à l'écoute ; une entrée qui ne correspond plus
 * à une phrase du corpus fait échouer tests-esm/voice/said-text.esm.test.mjs.
 */
export const SAID_OVERRIDES = {
  fr: new Map([
    // « 108 » en tête de phrase : trois essais sur trois mal dits (écoute du 25/09)
    ['108 divisé par 12 égale 9', 'Cent huit divisé par douze égale neuf'],
  ]),
};

/**
 * Mots qui peuvent suivre un nombre dans une phrase du corpus, par genre. Un mot absent de
 * ces listes fait échouer tests-esm/voice/said-text.esm.test.mjs : le classer ici.
 */
export const WORDS_AFTER_NUMBERS = {
  fr: {
    feminine: ['fois', 'boîte', 'boîtes', 'pomme', 'pommes', 'case', 'cases', 'bille', 'billes'],
    masculine: [
      'groupe',
      'groupes',
      'enfant',
      'enfants',
      'saut',
      'sauts',
      'chocolat',
      'chocolats',
      'oiseau',
      'oiseaux',
      'bonbon',
      'bonbons',
      'ballon',
      'ballons',
      'crayon',
      'crayons',
    ],
    // Mots qui ne sont pas des noms : le nombre garde sa lecture par défaut
    other: [
      'égale',
      'plus',
      'moins',
      'divisé',
      'autre',
      'autres',
      'éclate',
      'éclatent',
      'à',
      'est',
    ],
  },
  es: {
    feminine: ['caja', 'cajas', 'manzana', 'manzanas', 'casilla', 'casillas', 'canica', 'canicas'],
    masculine: [
      'grupo',
      'grupos',
      'niño',
      'niños',
      'salto',
      'saltos',
      'chocolate',
      'chocolates',
      'pájaro',
      'pájaros',
      'caramelo',
      'caramelos',
      'globo',
      'globos',
      'lápiz',
      'lápices',
    ],
    other: ['por', 'más', 'menos', 'dividido', 'es', 'explota', 'explotan', 'a'],
  },
  pt: {
    feminine: [
      'caixa',
      'caixas',
      'maçã',
      'maçãs',
      'criança',
      'crianças',
      'casa',
      'casas',
      'bolinha',
      'bolinhas',
    ],
    masculine: [
      'grupo',
      'grupos',
      'salto',
      'saltos',
      'chocolate',
      'chocolates',
      'pássaro',
      'pássaros',
      'bombom',
      'bombons',
      'balão',
      'balões',
      'lápis',
    ],
    // « vezes » : l'opération se lit avec le nombre seul (« dois vezes três »)
    other: ['vezes', 'mais', 'menos', 'dividido', 'é', 'estoura', 'estouram', 'para'],
  },
  // L'indonésien n'accorde rien : tous les mots gardent le nombre tel quel
  id: {
    feminine: [],
    masculine: [],
    other: [
      'kotak',
      'apel',
      'kelompok',
      'orang',
      'petak',
      'lompatan',
      'cokelat',
      'kelereng',
      'permen',
      'balon',
      'pensil',
      'ekor',
      'kali',
      'ditambah',
      'dikurangi',
      'dibagi',
      'sama',
      'habis',
      'lagi',
      'meletus',
      'kepada',
    ],
  },
};

const FR_TENS = { 2: 'vingt', 3: 'trente', 4: 'quarante', 5: 'cinquante', 6: 'soixante' };
const FR_HUNDREDS = ['', 'cent', 'deux cent', 'trois cent', 'quatre cent', 'cinq cent'];

/** Français, nombre qui finit par 1 (sauf 11, 71, 91), au féminin : « vingt et une » */
function frenchFeminine(n) {
  const rest = n % 100;
  let tail;
  if (rest === 1) tail = 'une';
  else if (rest === 81) tail = 'quatre-vingt-une';
  else tail = `${FR_TENS[Math.floor(rest / 10)]} et une`;
  const hundreds = Math.floor(n / 100);
  return hundreds ? `${FR_HUNDREDS[hundreds]} ${tail}` : tail;
}

const ES_UNITS = [
  'cero',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
  'veinte',
  'veintiuno',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
];
const ES_TENS = {
  3: 'treinta',
  4: 'cuarenta',
  5: 'cincuenta',
  6: 'sesenta',
  7: 'setenta',
  8: 'ochenta',
  9: 'noventa',
};
const ES_HUNDREDS = [
  '',
  'ciento',
  'doscientos',
  'trescientos',
  'cuatrocientos',
  'quinientos',
  'seiscientos',
  'setecientos',
  'ochocientos',
  'novecientos',
];
/** « 21 » selon la forme de « 1 » en fin de nombre */
const ES_TWENTY_ONE = { uno: 'veintiuno', un: 'veintiún', una: 'veintiuna' };

/** Espagnol, nombre de 0 à 99 ; one : forme de « 1 » en fin de nombre */
function spanishBelowHundred(n, one) {
  if (n === 1) return one;
  if (n === 21) return ES_TWENTY_ONE[one];
  if (n < 30) return ES_UNITS[n];
  const unit = n % 10;
  const tens = ES_TENS[Math.floor(n / 10)];
  if (unit === 0) return tens;
  return `${tens} y ${unit === 1 ? one : ES_UNITS[unit]}`;
}

/**
 * Espagnol, nombre de 0 à 999 en lettres. one : forme de « 1 » en fin de nombre, « uno »
 * seul, « un » ou « una » devant un nom (« veintiún niños », « treinta y una cajas »). Au-delà
 * de 199, « doscientas » s'accorderait aussi devant un nom féminin : aucune phrase n'y arrive.
 */
function spanishBelowThousand(n, one) {
  if (n === 100) return 'cien';
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds === 0) return spanishBelowHundred(rest, one);
  if (rest === 0) return ES_HUNDREDS[hundreds];
  return `${ES_HUNDREDS[hundreds]} ${spanishBelowHundred(rest, one)}`;
}

/**
 * Espagnol, nombre de 0 à 9999 en lettres (« dos mil doscientos trece ») : « mil » seul pour
 * 1000, jamais « un mil » ; one comme pour spanishBelowThousand
 */
function spanishNumber(n, one = 'uno') {
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  if (thousands === 0) return spanishBelowThousand(rest, one);
  const head = thousands === 1 ? 'mil' : `${ES_UNITS[thousands]} mil`;
  return rest === 0 ? head : `${head} ${spanishBelowThousand(rest, one)}`;
}

const PT_UNITS = [
  'zero',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
  'dez',
  'onze',
  'doze',
  'treze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove',
];
/** Dizaines, rangées par leur chiffre (rien pour 0 et 1 : ces nombres ont leur mot) */
const PT_TENS = [
  '',
  '',
  'vinte',
  'trinta',
  'quarenta',
  'cinquenta',
  'sessenta',
  'setenta',
  'oitenta',
  'noventa',
];
const PT_HUNDREDS = [
  '',
  'cento',
  'duzentos',
  'trezentos',
  'quatrocentos',
  'quinhentos',
  'seiscentos',
  'setecentos',
  'oitocentos',
  'novecentos',
];
/** « 1 » et « 2 » au féminin, devant un nom féminin (« uma caixa », « vinte e duas bolinhas ») */
const PT_FEMININE = new Map([
  [1, 'uma'],
  [2, 'duas'],
]);

/** Portugais, nombre de 0 à 99 ; feminine : « um » et « dois » finals deviennent « uma », « duas » */
function portugueseBelowHundred(n, feminine) {
  const unitWord = unit => (feminine && PT_FEMININE.get(unit)) || PT_UNITS.at(unit);
  if (n < 3) return unitWord(n);
  if (n < 20) return PT_UNITS.at(n);
  const unit = n % 10;
  const tens = PT_TENS.at(Math.floor(n / 10));
  return unit === 0 ? tens : `${tens} e ${unitWord(unit)}`;
}

/** Portugais, nombre de 0 à 999 : « cem » seul pour 100, « cento e oito », « duzentos e treze » */
function portugueseBelowThousand(n, feminine) {
  if (n === 100) return 'cem';
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds === 0) return portugueseBelowHundred(rest, feminine);
  if (rest === 0) return PT_HUNDREDS.at(hundreds);
  return `${PT_HUNDREDS.at(hundreds)} e ${portugueseBelowHundred(rest, feminine)}`;
}

/**
 * Portugais du Brésil, nombre de 0 à 9999 en lettres. « mil » seul pour 1000 ; « e » après les
 * milliers quand le reste est sous cent ou une centaine ronde (« mil e cinco », « dois mil e
 * trezentos »), pas autrement (« dois mil duzentos e treze »). Au-delà de 199, « duzentas »
 * s'accorderait aussi devant un nom féminin : aucune phrase n'y arrive.
 */
function portugueseNumber(n, feminine = false) {
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  if (thousands === 0) return portugueseBelowThousand(rest, feminine);
  const head = thousands === 1 ? 'mil' : `${PT_UNITS.at(thousands)} mil`;
  if (rest === 0) return head;
  const joined = rest < 100 || rest % 100 === 0 ? ' e ' : ' ';
  return `${head}${joined}${portugueseBelowThousand(rest, feminine)}`;
}

const ID_UNITS = [
  'nol',
  'satu',
  'dua',
  'tiga',
  'empat',
  'lima',
  'enam',
  'tujuh',
  'delapan',
  'sembilan',
];

/** Indonésien, nombre de 0 à 99 : « sepuluh », « sebelas », « dua belas », « dua puluh satu » */
function indonesianBelowHundred(n) {
  if (n < 10) return ID_UNITS.at(n);
  if (n === 10) return 'sepuluh';
  if (n === 11) return 'sebelas';
  if (n < 20) return `${ID_UNITS.at(n - 10)} belas`;
  const unit = n % 10;
  const tens = `${ID_UNITS.at(Math.floor(n / 10))} puluh`;
  return unit === 0 ? tens : `${tens} ${ID_UNITS.at(unit)}`;
}

/** Un compte de centaines ou de milliers : « se » collé pour un (« seratus », « seribu ») */
function indonesianCount(count, word) {
  return count === 1 ? `se${word}` : `${ID_UNITS.at(count)} ${word}`;
}

/** Indonésien, nombre de 0 à 9999 en lettres (« dua ribu dua ratus tiga belas ») */
function indonesianNumber(n) {
  if (n < 100) return indonesianBelowHundred(n);
  const thousands = Math.floor(n / 1000);
  const hundreds = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  return [
    thousands && indonesianCount(thousands, 'ribu'),
    hundreds && indonesianCount(hundreds, 'ratus'),
    rest && indonesianBelowHundred(rest),
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Règles de chaque langue. spelled : chaque nombre qui reste en chiffres s'écrit en lettres.
 * La règle est née avec Jane, voix anglaise qui lisait « 7 por 8 » en anglais (« seven »).
 * Sulafat, voix espagnole native, dit juste tous les nombres ainsi écrits, 11 compris (banc du
 * 26/09/2026) : les lettres restent, elles ne laissent aucune lecture au hasard.
 */
/** « de » suivi de « une », ou de « 1 » devant un nom masculin : le mot visé est capturé */
const DE_BEFORE_ONE = /(?<![\p{L}\p{N}])de (1|une)(?=\s+(\p{L}+))/gu;

/**
 * Français, après l'accord : « de » s'élide devant « une » (« d'une pomme ») et devant le « 1 »
 * d'un nom masculin (« d'un enfant »). Un « 1 » devant un autre mot garde sa lecture.
 */
function frenchElided(text, words) {
  return text.replace(DE_BEFORE_ONE, (match, one, word) => {
    if (one === 'une') return "d'une";
    return words.masculine.includes(word.toLowerCase()) ? "d'un" : match;
  });
}

const RULES = {
  fr: {
    invariable: n => [11, 71, 91].includes(n % 100),
    feminine: frenchFeminine,
    masculine: null,
    elided: frenchElided,
    spelled: null,
  },
  es: {
    invariable: n => n % 100 === 11,
    feminine: n => spanishNumber(n, 'una'),
    masculine: n => spanishNumber(n, 'un'),
    spelled: n => (n < 10000 ? spanishNumber(n) : null),
  },
  // « 1 » et « 2 » s'accordent (« uma caixa », « duas caixas », « vinte e duas ») ; l'opération se
  // lit avec le nombre seul, au masculin (« dois vezes três »)
  pt: {
    units: [1, 2],
    invariable: n => [11, 12].includes(n % 100),
    feminine: n => portugueseNumber(n, true),
    masculine: null,
    spelled: n => (n < 10000 ? portugueseNumber(n) : null),
  },
  // Ni genre ni accord : seuls les nombres passent en lettres
  id: {
    units: [],
    invariable: () => true,
    feminine: null,
    masculine: null,
    spelled: n => (n < 10000 ? indonesianNumber(n) : null),
  },
};

/** Un nombre en chiffres, isolé (ni collé à une lettre, ni à un autre chiffre) */
const LONE_NUMBER = /(?<![\p{L}\p{N}])\d+(?![\p{L}\p{N}])/gu;

/** Un nombre en chiffres suivi d'un mot : le mot est capturé sans être consommé */
const NUMBER_BEFORE_WORD = /(?<![\p{L}\p{N}])(\d+)(?=\s+(\p{L}+))/gu;

/**
 * Mots qui suivent un nombre dans une phrase (en minuscules)
 * @param {string} text
 * @returns {string[]}
 */
export function wordsAfterNumbers(text) {
  return [...String(text).matchAll(NUMBER_BEFORE_WORD)].map(match => match[2].toLowerCase());
}

/**
 * Première réécriture : les nombres accordés avec le nom qui les suit, ceux qui finissent par 1
 * (et par 2 en portugais : units)
 */
function agreed(text, rules, words) {
  return String(text).replace(NUMBER_BEFORE_WORD, (digits, _group, word) => {
    const n = Number(digits);
    if (!(rules.units ?? [1]).includes(n % 10) || n > 199 || rules.invariable(n)) return digits;
    const lower = word.toLowerCase();
    if (words.feminine.includes(lower)) return rules.feminine(n);
    if (rules.masculine && words.masculine.includes(lower)) return rules.masculine(n);
    return digits;
  });
}

/**
 * La phrase a-t-elle un nombre accordé en genre (« une fois 7 », « una caja », « veintiún
 * niños ») ? Whisper écrit ces formes en chiffres, sans le genre : elles s'écoutent.
 * @param {string} text - Phrase telle que speak() la reçoit
 * @param {string} lang
 * @returns {boolean}
 */
export function hasAgreement(text, lang) {
  const rules = RULES[lang];
  const words = WORDS_AFTER_NUMBERS[lang];
  if (!rules || !words) return false;
  return agreed(text, rules, words) !== String(text);
}

/**
 * Texte envoyé à la synthèse pour une phrase de speak()
 * @param {string} text - Phrase telle que speak() la reçoit
 * @param {string} lang
 * @returns {string}
 */
export function saidText(text, lang) {
  const imposed = SAID_OVERRIDES[lang]?.get(String(text));
  if (imposed) return imposed;
  const rules = RULES[lang];
  const words = WORDS_AFTER_NUMBERS[lang];
  if (!rules || !words) return text;
  const withAgreement = agreed(text, rules, words);
  const elided = rules.elided ? rules.elided(withAgreement, words) : withAgreement;
  if (!rules.spelled) return elided;
  return elided.replace(LONE_NUMBER, digits => rules.spelled(Number(digits)) ?? digits);
}

/**
 * Mots qu'une voix dit mal, écrits autrement pour elle seule (saidWords de son entrée) : mot
 * entier, casse comprise. Sulafat en français lit « plus » comme l'adverbe (« plu ») ; écrit
 * « plusse », il se dit « pluss ».
 * @param {string} said
 * @param {Object<string, string>} [words]
 * @returns {string}
 */
function respelled(said, words) {
  if (!words) return said;
  const spelled = new Map(Object.entries(words));
  return said
    .split(/(\p{L}+)/u)
    .map(part => spelled.get(part) ?? part)
    .join('');
}

/**
 * Texte dit par une voix : le sien pour une phrase qu'elle seule dit mal (saidOverrides de son
 * entrée dans voices.json ou alternatives.json), sinon celui de la langue ; puis ses mots écrits
 * autrement (saidWords). Les clips des autres voix ne bougent pas : une voix déjà publiée
 * garderait sinon un texte dit périmé.
 * @param {{saidOverrides?: Object<string, string>, saidWords?: Object<string, string>}|null} voice
 * @param {string} text - Phrase telle que speak() la reçoit
 * @param {string} lang
 * @returns {string}
 */
export function voiceSaidText(voice, text, lang) {
  const said = new Map(Object.entries(voice?.saidOverrides ?? {})).get(text);
  const base = typeof said === 'string' && said.trim() ? said : saidText(text, lang);
  return respelled(base, voice?.saidWords);
}

/**
 * Mots écrits autrement pour une voix (saidWords) qu'aucune phrase du corpus ne contient, ou
 * sans graphie : une faute de frappe ne changerait rien sans prévenir
 * @param {{saidWords?: Object<string, string>}} voice
 * @param {Array<{text: string}>} phrases - Corpus de la langue
 * @returns {string[]}
 */
export function unknownSaidWords(voice, phrases) {
  const words = new Set(phrases.flatMap(phrase => phrase.text.match(/\p{L}+/gu) ?? []));
  return Object.entries(voice?.saidWords ?? {})
    .filter(([word, spelled]) => !words.has(word) || typeof spelled !== 'string' || !spelled.trim())
    .map(([word]) => word);
}

/**
 * Phrases des textes dits propres à une voix qui ne sont pas dans le corpus : une faute de
 * frappe ne changerait rien sans prévenir
 * @param {{saidOverrides?: Object<string, string>}} voice
 * @param {Array<{text: string}>} phrases - Corpus de la langue
 * @returns {string[]}
 */
export function unknownOwnSaidTexts(voice, phrases) {
  const texts = new Set(phrases.map(phrase => phrase.text));
  return Object.keys(voice?.saidOverrides ?? {}).filter(text => !texts.has(text));
}
