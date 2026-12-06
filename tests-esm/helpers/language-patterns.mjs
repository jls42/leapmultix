/**
 * Mots propres à chaque langue que des tests lisent dans les traductions : « jusqu'à N » dans
 * les descriptions de niveau, la plage « de 3 × 1 à 3 × 10 » et l'exemple de somme des
 * chiffres dans les astuces des tables. Une langue sans son motif ferait passer ces tests
 * sans rien vérifier : chaque langue du jeu a donc le sien ici, et les tests refusent une
 * langue absente (tests-esm/written-promises.esm.test.mjs, tests-esm/modes/discovery-tips.esm.test.mjs).
 */

/** « jusqu'à N » : un groupe, le nombre annoncé (avant ou après le mot selon la langue) */
export const UP_TO = new Map([
  ['fr', /jusqu['’]à\s+(\d+)/iu],
  ['en', /up to\s+(\d+)/iu],
  ['es', /hasta\s+(\d+)/iu],
  ['pt', /até\s+(\d+)/iu],
  ['de', /\bbis\s+(\d+)/iu],
  ['it', /fino a\s+(\d+)/iu],
  ['nl', /\btot\s+(\d+)/iu],
  ['sv', /upp till\s+(\d+)/iu],
  ['pl', /w zakresie\s+(\d+)/iu],
  ['ro', /până la\s+(\d+)/iu],
  ['hi', /(\d+)\s+तक/iu],
  ['ar', /حتى\s+(\d+)/iu],
  ['ja', /(\d+)まで/iu],
  ['ko', /(\d+)까지/iu],
  ['zh', /(\d+)\s*以内/iu],
]);

/** « de 3 × 1 à 3 × 10 » : quatre groupes, table, premier facteur, table, dernier facteur */
export const STATED_RANGE = new Map([
  ['fr', /(\d+)\u00a0×\u00a0(\d+) à (\d+)\u00a0×\u00a0(\d+)/gu],
  ['en', /(\d+)\u00a0×\u00a0(\d+) to (\d+)\u00a0×\u00a0(\d+)/gu],
  ['es', /(\d+)\u00a0×\u00a0(\d+) a (\d+)\u00a0×\u00a0(\d+)/gu],
  ['pt', /(\d+)\u00a0×\u00a0(\d+) a (\d+)\u00a0×\u00a0(\d+)/gu],
  ['de', /(\d+)\u00a0×\u00a0(\d+) bis (\d+)\u00a0×\u00a0(\d+)/gu],
  ['it', /(\d+)\u00a0×\u00a0(\d+) a (\d+)\u00a0×\u00a0(\d+)/gu],
  ['nl', /(\d+)\u00a0×\u00a0(\d+) tot (\d+)\u00a0×\u00a0(\d+)/gu],
  ['sv', /(\d+)\u00a0×\u00a0(\d+) till (\d+)\u00a0×\u00a0(\d+)/gu],
  ['pl', /(\d+)\u00a0×\u00a0(\d+) do (\d+)\u00a0×\u00a0(\d+)/gu],
  ['ro', /(\d+)\u00a0×\u00a0(\d+) la (\d+)\u00a0×\u00a0(\d+)/gu],
  ['hi', /(\d+)\u00a0×\u00a0(\d+) से (\d+)\u00a0×\u00a0(\d+)/gu],
  ['ar', /(\d+)\u00a0×\u00a0(\d+) إلى (\d+)\u00a0×\u00a0(\d+)/gu],
  ['ja', /(\d+)\u00a0×\u00a0(\d+)から(\d+)\u00a0×\u00a0(\d+)まで/gu],
  ['ko', /(\d+)\u00a0×\u00a0(\d+)부터 (\d+)\u00a0×\u00a0(\d+)까지/gu],
  ['zh', /(\d+)\u00a0×\u00a0(\d+) 到 (\d+)\u00a0×\u00a0(\d+)/gu],
]);

/**
 * « 3 × 8 = 24, et 2 + 4 = 6 » : cinq groupes (table, facteur, produit, chiffres additionnés,
 * somme). Forme commune : virgule, un mot de la langue, puis la somme
 */
const COMMON_DIGIT_SUM =
  /(\d+)\u00a0×\u00a0(\d+)\u00a0=\u00a0(\d+), [\p{L}\p{M}]+ (\d+(?:\u00a0\+\u00a0\d+)+)\u00a0=\u00a0(\d+)/gu;

const OWN_DIGIT_SUM = new Map([
  [
    'ar',
    /(\d+)\u00a0×\u00a0(\d+)\u00a0=\u00a0(\d+)، \p{L}+ (\d+(?:\u00a0\+\u00a0\d+)+)\u00a0=\u00a0(\d+)/gu,
  ],
  [
    'ja',
    /(\d+)\u00a0×\u00a0(\d+)\u00a0=\u00a0(\d+)で、(\d+(?:\u00a0\+\u00a0\d+)+)\u00a0=\u00a0(\d+)/gu,
  ],
  [
    'zh',
    /(\d+)\u00a0×\u00a0(\d+)\u00a0=\u00a0(\d+)，(\d+(?:\u00a0\+\u00a0\d+)+)\u00a0=\u00a0(\d+)/gu,
  ],
]);

/**
 * L'expression de l'exemple de somme des chiffres pour une langue
 * @param {string} lang
 * @returns {RegExp}
 */
export function digitSumExample(lang) {
  return OWN_DIGIT_SUM.get(lang) ?? COMMON_DIGIT_SUM;
}
