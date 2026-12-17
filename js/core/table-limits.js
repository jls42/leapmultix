/**
 * Jusqu'où vont les tables du joueur : 10 par défaut, ou 12 s'il l'a choisi dans la fenêtre des
 * tables (les tables s'apprennent jusqu'à 12 au Royaume-Uni). Vaut en × et en ÷, pour les deux
 * nombres : 7 × 12 comme 12 × 7. L'Aventure garde ses dix niveaux.
 *
 * Profil (`tablePreferences`) : `maxTable` n'existe qu'à 12. Les tables retirées à cette limite
 * vont dans `extendedExclusions`, à côté de `globalExclusions` : une version précédente du jeu
 * ne connaît que les dix premières tables, et remettrait tout à zéro chez un enfant qui ne garde
 * que 11 et 12. Les deux listes se suivent tant qu'il reste une des dix premières tables ; si
 * elles diffèrent, une version précédente a changé la sienne entre-temps : c'est elle qui vaut.
 */
export const STANDARD_MAX_TABLE = 10;
export const EXTENDED_MAX_TABLE = 12;
/** Limites proposées, dans l'ordre de la fenêtre des tables */
export const TABLE_LIMITS = Object.freeze([STANDARD_MAX_TABLE, EXTENDED_MAX_TABLE]);

/**
 * Tables de 1 à la limite
 * @param {number} [max]
 * @returns {number[]}
 */
export const tablesUpTo = (max = STANDARD_MAX_TABLE) =>
  Array.from({ length: max }, (_, i) => i + 1);

/**
 * @param {{maxTable?: number}|null|undefined} preferences - `tablePreferences` du profil
 * @returns {number} 10 ou 12
 */
export function maxTableOf(preferences) {
  return preferences?.maxTable === EXTENDED_MAX_TABLE ? EXTENDED_MAX_TABLE : STANDARD_MAX_TABLE;
}

/** Numéros de tables valides, dans l'ordre */
function validTables(tables, max) {
  const list = Array.isArray(tables) ? tables : [];
  return list.filter(t => Number.isInteger(t) && t >= 1 && t <= max).sort((a, b) => a - b);
}

const sameTables = (left, right) => left.join(',') === right.join(',');

/**
 * Tables retirées, à la limite du joueur
 * @param {Object|null|undefined} preferences
 * @returns {number[]}
 */
export function exclusionsOf(preferences) {
  const standard = Array.isArray(preferences?.globalExclusions) ? preferences.globalExclusions : [];
  const extended = preferences?.extendedExclusions;
  if (maxTableOf(preferences) === STANDARD_MAX_TABLE || !Array.isArray(extended)) {
    return [...standard];
  }
  const tables = validTables(extended, EXTENDED_MAX_TABLE);
  const firstTen = tables.filter(t => t <= STANDARD_MAX_TABLE);
  const followed =
    firstTen.length === STANDARD_MAX_TABLE ||
    sameTables(firstTen, validTables(standard, STANDARD_MAX_TABLE));
  if (followed) return tables;
  const beyond = tables.filter(t => t > STANDARD_MAX_TABLE);
  return validTables([...standard, ...beyond], EXTENDED_MAX_TABLE);
}

/**
 * Champs du profil pour une nouvelle liste de tables retirées, à la limite du joueur
 * @param {Object} preferences
 * @param {number[]} tables
 * @returns {{globalExclusions?: number[], extendedExclusions?: number[]}}
 */
export function exclusionFields(preferences, tables) {
  const standard = validTables(tables, STANDARD_MAX_TABLE);
  if (maxTableOf(preferences) === EXTENDED_MAX_TABLE) {
    const extendedExclusions = validTables(tables, EXTENDED_MAX_TABLE);
    // Les dix premières tables retirées : la liste à 10 garde la dernière qui se joue
    const playable = standard.length < STANDARD_MAX_TABLE;
    return playable ? { extendedExclusions, globalExclusions: standard } : { extendedExclusions };
  }
  if (!Array.isArray(preferences?.extendedExclusions)) return { globalExclusions: standard };
  const beyond = preferences.extendedExclusions.filter(t => t > STANDARD_MAX_TABLE);
  return {
    globalExclusions: standard,
    extendedExclusions: validTables([...standard, ...beyond], EXTENDED_MAX_TABLE),
  };
}
