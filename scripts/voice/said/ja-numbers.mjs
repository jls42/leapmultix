// Nombres japonais en toutes lettres (hiragana), pour la voix enregistrée.
//
// numberWords(n) rend la lecture d'un nombre tel qu'on le DIT dans un calcul :
// 4 « よん », 7 « なな », 9 « きゅう » (jamais し, しち, く, réservés à la récitation des 九九),
// avec les changements de son des centaines et des milliers (さんびゃく, ろっぴゃく, はっぴゃく,
// さんぜん, はっせん). 1 000 se dit « せん », sans « いち ».
//
// La récitation traditionnelle des tables (九九 : « しちご さんじゅうご » pour 7 × 5) n'est pas
// rendue ici : le jeu dit ses questions et ses corrections comme des calculs.
//
// Module pur, sans dépendance.

/** Unités, rangées par leur chiffre (rien pour 0) */
const UNITS = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
/** Centaines : 300, 600 et 800 changent de son */
const HUNDREDS = [
  '',
  'ひゃく',
  'にひゃく',
  'さんびゃく',
  'よんひゃく',
  'ごひゃく',
  'ろっぴゃく',
  'ななひゃく',
  'はっぴゃく',
  'きゅうひゃく',
];
/** Milliers : 3 000 et 8 000 changent de son */
const THOUSANDS = [
  '',
  'せん',
  'にせん',
  'さんぜん',
  'よんせん',
  'ごせん',
  'ろくせん',
  'ななせん',
  'はっせん',
  'きゅうせん',
];

/** Lectures de zéro : « れい » (celle de l'école) ou « ゼロ » (courante, celle des synthèses) */
const ZERO_WORDS = new Map([
  ['rei', 'れい'],
  ['zero', 'ゼロ'],
]);

/**
 * Compteurs dont la consonne initiale est k (個 « こ », 回 « かい ») : la fin du nombre se
 * contracte devant eux. Chaque entrée : fin du nombre → fin contractée.
 */
const K_ROW_ENDINGS = [
  ['いち', 'いっ'],
  ['ろく', 'ろっ'],
  ['はち', 'はっ'],
  ['じゅう', 'じゅっ'],
  ['ゃく', 'ゃっ'],
];
/** 本 « ほん » : la fin du nombre et le compteur changent ensemble (いっぽん, さんぼん, せんぼん) */
const HON_ENDINGS = [
  ['いち', 'いっぽん'],
  ['さん', 'さんぼん'],
  ['ろく', 'ろっぽん'],
  ['はち', 'はっぽん'],
  ['じゅう', 'じゅっぽん'],
  ['ゃく', 'ゃっぽん'],
  ['ぜん', 'ぜんぼん'],
  ['せん', 'せんぼん'],
];
/** 人 « にん » : 4 se dit « よ » (よにん, じゅうよにん) ; 1 et 2 ont leurs mots (PEOPLE_WORDS) */
const NIN_ENDINGS = [['よん', 'よにん']];
const PEOPLE_WORDS = new Map([
  [1, 'ひとり'],
  [2, 'ふたり'],
]);

/** Dizaines d'un nombre : « じゅう » seul pour 10, « にじゅう », « よんじゅう »… */
function tensWord(tens) {
  if (tens === 0) return '';
  return tens === 1 ? 'じゅう' : `${UNITS.at(tens)}じゅう`;
}

/** Les morceaux dits d'un nombre de 1 à 9 999, du plus grand au plus petit */
function wordParts(n) {
  return [
    THOUSANDS.at(Math.floor(n / 1000)),
    HUNDREDS.at(Math.floor(n / 100) % 10),
    tensWord(Math.floor(n / 10) % 10),
    UNITS.at(n % 10),
  ].filter(Boolean);
}

/**
 * Colle un compteur à un nombre : le dernier morceau prend la première fin qui lui convient
 * dans `endings`, sinon il reste tel quel et reçoit `fallback`
 */
function withCounter(parts, endings, fallback) {
  const head = parts.slice(0, -1).join('');
  const last = parts.at(-1);
  const rule = endings.find(([ending]) => last.endsWith(ending));
  if (!rule) return `${head}${last}${fallback}`;
  const [ending, replacement] = rule;
  return `${head}${last.slice(0, -ending.length)}${replacement}`;
}

/** Compteurs connus : nom de l'option → lecture du nombre suivi du compteur */
const COUNTERS = new Map([
  // 個 (objets : りんご, あめ, ビー玉, はこ…) : いっこ, ろっこ, はっこ, じゅっこ, ひゃっこ
  ['ko', parts => `${withCounter(parts, K_ROW_ENDINGS, '')}こ`],
  // 回 (fois, sauts) : いっかい, ろっかい, はっかい, じゅっかい
  ['kai', parts => `${withCounter(parts, K_ROW_ENDINGS, '')}かい`],
  // 人 (personnes) : ひとり, ふたり, よにん, ななにん, きゅうにん
  ['nin', (parts, n) => PEOPLE_WORDS.get(n) ?? withCounter(parts, NIN_ENDINGS, 'にん')],
  // 本 (objets longs : えんぴつ) : いっぽん, にほん, さんぼん, ろっぽん, はっぽん, じゅっぽん
  ['hon', parts => withCounter(parts, HON_ENDINGS, 'ほん')],
  // 羽 (oiseaux) : lecture moderne régulière, さんわ, ろくわ, じゅうわ
  ['wa', parts => `${parts.join('')}わ`],
]);

/** Refuse ce qui n'est pas un entier de 0 à 9 999 */
function assertInRange(n) {
  if (!Number.isInteger(n) || n < 0 || n > 9999) {
    throw new RangeError(`numberWords : entier de 0 à 9999 attendu, reçu ${n}`);
  }
}

/** Morceaux dits d'un nombre de 0 à 9 999 ; `zero` choisit la lecture de 0 */
function partsOf(n, zero = 'rei') {
  const zeroWord = ZERO_WORDS.get(zero);
  if (!zeroWord) throw new RangeError(`numberWords : lecture de zéro inconnue « ${zero} »`);
  return n === 0 ? [zeroWord] : wordParts(n);
}

/** Fonction du compteur demandé, ou null sans compteur ; un nom inconnu est refusé */
function counterFor(name) {
  if (name === undefined) return null;
  const counted = COUNTERS.get(name);
  if (!counted) throw new RangeError(`numberWords : compteur inconnu « ${name} »`);
  return counted;
}

/**
 * Nombre entier de 0 à 9 999 en toutes lettres (hiragana), tel qu'on le DIT dans un calcul.
 *
 * Le japonais n'a ni genre ni pluriel ; ce qui change un nombre, c'est le compteur qui le suit.
 * @param {number} n - Entier de 0 à 9 999
 * @param {Object} [options]
 * @param {'rei'|'zero'} [options.zero='rei'] - Lecture de 0 : « れい », celle qu'enseigne
 *   l'école (défaut), ou « ゼロ », la plus courante à l'oral et celle des synthèses vocales
 * @param {'ko'|'kai'|'nin'|'hon'|'wa'} [options.counter] - Compteur dit avec le nombre, compris
 *   dans le texte rendu : 'ko' 個 « こ » (いっこ, ろっこ, はっこ, じゅっこ), 'kai' 回 « かい »
 *   (いっかい, じゅっかい), 'nin' 人 (ひとり, ふたり, よにん), 'hon' 本 (いっぽん, さんぼん,
 *   ろっぽん), 'wa' 羽 (さんわ). Sans compteur, ou devant un mot en katakana (マス, グループ)
 *   ou une particule, le nombre se dit seul.
 * @returns {string}
 */
export function numberWords(n, options = {}) {
  assertInRange(n);
  const counted = counterFor(options.counter);
  const parts = partsOf(n, options.zero);
  return counted ? counted(parts, n) : parts.join('');
}
