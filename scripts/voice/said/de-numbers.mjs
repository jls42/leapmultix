// Nombres allemands en toutes lettres, tels qu'on les DIT dans un calcul.
//
// Module ES sans dépendance. En allemand, un nombre s'écrit en un seul mot jusqu'à 999 999,
// l'unité se dit AVANT la dizaine (21 : « einundzwanzig », « un-et-vingt ») et seul « 1 »
// change de forme selon ce qui le suit :
// - seul, dans un calcul ou en fin de nombre : « eins » (« eins plus eins », « hunderteins ») ;
// - devant « mal » : « ein » (« ein mal sieben », d'où le mot « Einmaleins ») ;
// - devant un nom : l'article indéfini, selon le genre et le cas (« ein Apfel », « eine Kiste »,
//   « einen Sprung », « mit einem Kind ») ;
// - à l'intérieur d'un nombre composé : toujours « ein » (« einundzwanzig », « einhundert »).

/** 0 à 19 : chaque nombre a son mot (16 et 17 perdent une syllabe : « sechzehn », « siebzehn ») */
const UNITS = [
  'null',
  'eins',
  'zwei',
  'drei',
  'vier',
  'fünf',
  'sechs',
  'sieben',
  'acht',
  'neun',
  'zehn',
  'elf',
  'zwölf',
  'dreizehn',
  'vierzehn',
  'fünfzehn',
  'sechzehn',
  'siebzehn',
  'achtzehn',
  'neunzehn',
];

/** Dizaines, rangées par leur chiffre (rien pour 0 et 1) : « dreißig » avec ß, « sechzig », « siebzig » */
const TENS = [
  '',
  '',
  'zwanzig',
  'dreißig',
  'vierzig',
  'fünfzig',
  'sechzig',
  'siebzig',
  'achtzig',
  'neunzig',
];

/** « 1 » devant un nom : article indéfini, par genre (m, f, n) et par cas (nom, acc, dat, gen) */
const ONE_BEFORE_NOUN = new Map([
  ['m-nom', 'ein'],
  ['f-nom', 'eine'],
  ['n-nom', 'ein'],
  ['m-acc', 'einen'],
  ['f-acc', 'eine'],
  ['n-acc', 'ein'],
  ['m-dat', 'einem'],
  ['f-dat', 'einer'],
  ['n-dat', 'einem'],
  ['m-gen', 'eines'],
  ['f-gen', 'einer'],
  ['n-gen', 'eines'],
]);

/**
 * Forme du nombre 1 seul, selon le contexte
 * @param {{form?: string, gender?: string, case?: string}} options
 * @returns {string}
 */
function oneWord(options) {
  const { form = 'count', gender = 'm', case: grammaticalCase = 'nom' } = options;
  if (form === 'times') return 'ein';
  if (form === 'count') return 'eins';
  const word = ONE_BEFORE_NOUN.get(`${gender}-${grammaticalCase}`);
  if (!word) throw new RangeError(`genre ou cas inconnu : ${gender}, ${grammaticalCase}`);
  return word;
}

/** Unité placée devant « und » ou devant « hundert », « tausend » : « ein », jamais « eins » */
function unitInCompound(unit) {
  return unit === 1 ? 'ein' : UNITS.at(unit);
}

/** 1 à 99, sans forme particulière pour 1 : « eins », « zwölf », « einundzwanzig », « dreißig » */
function belowHundred(n) {
  if (n < 20) return UNITS.at(n);
  const unit = n % 10;
  const tens = TENS.at(Math.floor(n / 10));
  return unit === 0 ? tens : `${unitInCompound(unit)}und${tens}`;
}

/**
 * 1 à 999, en un mot : « hundert », « hunderteins », « zweihundertdreizehn »
 * @param {number} n
 * @param {boolean} explicitOne - « einhundert » au lieu de « hundert »
 * @returns {string}
 */
function belowThousand(n, explicitOne) {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const tail = rest === 0 ? '' : belowHundred(rest);
  if (hundreds === 0) return tail;
  const head = hundreds === 1 && !explicitOne ? '' : unitInCompound(hundreds);
  return `${head}hundert${tail}`;
}

/** Refuse tout ce qui n'est pas un entier de 0 à 9 999 */
function assertInRange(n) {
  if (!Number.isInteger(n) || n < 0 || n > 9999) {
    throw new RangeError(`nombre hors de 0 à 9 999 : ${n}`);
  }
}

/** Formes que le nombre 1 peut prendre (option form) */
const FORMS = new Set(['count', 'times', 'noun']);

/** Refuse des options qui ne sont pas un objet, ou une forme inconnue */
function assertOptions(options) {
  if (options === null || typeof options !== 'object') {
    throw new RangeError('options : un objet est attendu');
  }
  if (options.form !== undefined && !FORMS.has(options.form)) {
    throw new RangeError(`forme inconnue : ${options.form}`);
  }
}

/** Milliers ronds : « tausend » (ou « eintausend », forme appuyée), « zweitausend », « siebentausend » */
function thousandsWord(thousands, explicitOne) {
  const head = thousands === 1 && !explicitOne ? '' : unitInCompound(thousands);
  return `${head}tausend`;
}

/**
 * Nombre entier de 0 à 9 999 en toutes lettres, tel qu'on le DIT dans un calcul.
 *
 * Options (toutes facultatives) :
 * - `form` : forme du nombre 1 quand il est SEUL (n === 1). Les autres nombres ne changent
 *   pas : 21 se dit « einundzwanzig » partout, et 101 garde « hunderteins », même devant un
 *   nom au pluriel (« hunderteins Äpfel », l'usage courant ; la forme soutenue « hundertundein
 *   Apfel » veut un nom au singulier, que le jeu n'écrit pas).
 *   - `'count'` (défaut) : « eins ». Nombre seul, réponse, opérande de +, − et ÷, résultat
 *     (« eins plus eins », « zehn geteilt durch eins », « Ja, eins! »).
 *   - `'times'` : « ein ». Devant « mal » (« ein mal sieben ») et devant le nom « Mal ».
 *   - `'noun'` : article indéfini devant un nom, choisi par `gender` et `case`.
 * - `gender` (avec `form: 'noun'`) : `'m'` (défaut, « ein Apfel »), `'f'` (« eine Kiste »),
 *   `'n'` (« ein Kind »).
 * - `case` (avec `form: 'noun'`) : `'nom'` (défaut, sujet : « ein Vogel sitzt »), `'acc'`
 *   (complément direct : « einen Sprung », « eine Kiste », « ein Feld »), `'dat'` (après
 *   « mit », « von », « aus » : « mit einem Kind », « mit einer Kiste »), `'gen'` (« eines »,
 *   « einer »).
 * - `explicitOne` : `true` pour dire le « ein » de tête, « einhundert », « eintausend » (forme
 *   appuyée, pour dicter). Par défaut « hundert », « tausend », comme en calcul mental. À
 *   l'intérieur d'un nombre, « ein » est toujours dit : « tausendeinhundert » (1 100).
 *
 * @param {number} n - Entier de 0 à 9 999
 * @param {{form?: 'count'|'times'|'noun', gender?: 'm'|'f'|'n', case?: 'nom'|'acc'|'dat'|'gen', explicitOne?: boolean}} [options]
 * @returns {string}
 */
export function numberWords(n, options = {}) {
  assertInRange(n);
  assertOptions(options);
  if (n === 0) return 'null';
  if (n === 1) return oneWord(options);
  const explicitOne = options.explicitOne === true;
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  if (thousands === 0) return belowThousand(rest, explicitOne);
  const head = thousandsWord(thousands, explicitOne);
  // Après « tausend », la centaine garde son « ein » : « tausendeinhundert »
  return rest === 0 ? head : `${head}${belowThousand(rest, true)}`;
}
