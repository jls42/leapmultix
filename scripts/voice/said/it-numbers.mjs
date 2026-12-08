// Nombres italiens en toutes lettres, et la forme de « 1 » devant un nom.
//
// Module ES sans dépendance. La voix reçoit presque tous ses nombres en chiffres : said/it.mjs
// n'écrit en lettres que « 1 » et le nombre d'un article élidé (« dell'otto »). numberWords sert
// surtout à la comparaison avec Whisper, qui écrit parfois un nombre en lettres
// (transcript-compare.mjs en tire sa table inverse). En italien, un nombre s'écrit en un seul
// mot (« duemiladuecentotredici ») :
// - la dizaine perd sa voyelle devant « uno » et « otto » (« ventuno », « trentotto ») ;
// - « tre » prend un accent à la fin d'un nombre composé (« ventitré », « centotré ») ;
// - « cento » perd sa voyelle devant « ottanta » (« centottanta »), pas devant « otto » ni
//   « uno » (« centootto », « centouno ») ;
// - 1000 se dit « mille », les milliers suivants « -mila » (« duemila »).

/** 0 à 19 : chaque nombre a son mot */
const UNITS = [
  'zero',
  'uno',
  'due',
  'tre',
  'quattro',
  'cinque',
  'sei',
  'sette',
  'otto',
  'nove',
  'dieci',
  'undici',
  'dodici',
  'tredici',
  'quattordici',
  'quindici',
  'sedici',
  'diciassette',
  'diciotto',
  'diciannove',
];

/** Dizaines, rangées par leur chiffre (rien pour 0 et 1 : ces nombres ont leur mot) */
const TENS = [
  '',
  '',
  'venti',
  'trenta',
  'quaranta',
  'cinquanta',
  'sessanta',
  'settanta',
  'ottanta',
  'novanta',
];

/** Unités devant lesquelles la dizaine perd sa voyelle : « ventuno », « ventotto » */
const ELIDING_UNITS = new Set([1, 8]);

/** 1 à 99 : « dodici », « venti », « ventuno », « ventitre » (l'accent se pose à la fin) */
function belowHundred(n) {
  if (n < 20) return UNITS.at(n);
  const unit = n % 10;
  const tens = TENS.at(Math.floor(n / 10));
  if (unit === 0) return tens;
  return `${ELIDING_UNITS.has(unit) ? tens.slice(0, -1) : tens}${UNITS.at(unit)}`;
}

/** 1 à 999, en un mot : « cento », « centootto », « centottanta », « duecentotredici » */
function belowThousand(n) {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const tail = rest === 0 ? '' : belowHundred(rest);
  if (hundreds === 0) return tail;
  const head = hundreds === 1 ? 'cento' : `${UNITS.at(hundreds)}cento`;
  // « centottanta », « duecentottantotto » : un seul « o » devant « ottanta »
  return `${rest >= 80 && rest < 90 ? head.slice(0, -1) : head}${tail}`;
}

/** Refuse tout ce qui n'est pas un entier de 0 à 9 999 */
function assertInRange(n) {
  if (!Number.isInteger(n) || n < 0 || n > 9999) {
    throw new RangeError(`nombre hors de 0 à 9 999 : ${n}`);
  }
}

/** Le nombre composé finit-il par « tre » ? 23, 103, 1003 ; ni 3 seul, ni 13 (« tredici ») */
function endsWithCompoundThree(n) {
  return n > 3 && n % 10 === 3 && n % 100 !== 13;
}

/**
 * Nombre entier de 0 à 9 999 en toutes lettres, en un mot, tel qu'on le DIT dans un calcul :
 * « uno », « ventitré », « centootto », « mille », « milleuno », « duemiladuecentotredici ».
 * @param {number} n - Entier de 0 à 9 999
 * @returns {string}
 */
export function numberWords(n) {
  assertInRange(n);
  if (n === 0) return 'zero';
  const thousands = Math.floor(n / 1000);
  const head = thousands > 1 ? `${UNITS.at(thousands)}mila` : 'mille';
  const words = `${thousands === 0 ? '' : head}${belowThousand(n % 1000)}`;
  return endsWithCompoundThree(n) ? words.replace(/tre$/, 'tré') : words;
}

/** Débuts de mot devant lesquels le masculin garde « uno » : « uno zaino », « uno scoiattolo » */
const BEFORE_UNO = /^(?:s[^aeiouàèéìòù]|z|gn|ps|pn|x|y|i[aeiouàèéìòù])/u;

/** Mot qui commence par une voyelle : le féminin s'élide (« un'amica »), le « h » ne compte pas */
const STARTS_WITH_VOWEL = /^[aeiouàèéìòù]/u;

/** Genres qu'un nom peut avoir */
const GENDERS = new Set(['m', 'f']);

/**
 * Le nombre 1 devant un nom : l'article indéfini, choisi par le genre du nom et par son début.
 * Masculin : « un » (« un gruppo », « un uccellino », « un altro »), « uno » devant s + consonne,
 * z, gn, ps, pn, x, y et i + voyelle (« uno zaino », « uno scoiattolo »). Féminin : « una »
 * (« una scatola »), « un' » devant une voyelle, collé au nom (« un'amica »).
 * @param {string} noun - Le mot qui suit le nombre
 * @param {'m'|'f'} gender
 * @returns {string} « un », « uno », « una » ou « un' »
 */
export function oneBefore(noun, gender) {
  if (typeof noun !== 'string' || !noun) throw new RangeError('nom attendu');
  if (!GENDERS.has(gender)) throw new RangeError(`genre inconnu : ${gender}`);
  const word = noun.toLowerCase();
  if (gender === 'f') return STARTS_WITH_VOWEL.test(word) ? "un'" : 'una';
  return BEFORE_UNO.test(word) ? 'uno' : 'un';
}
