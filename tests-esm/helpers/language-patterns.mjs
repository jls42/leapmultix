/**
 * Mots propres à chaque langue que des tests lisent dans les traductions : « jusqu'à N » dans
 * les descriptions de niveau, la plage « de 3 × 1 à 3 × 10 » et l'exemple de somme des
 * chiffres dans les astuces des tables. Une langue sans son motif ferait passer ces tests
 * sans rien vérifier : chaque langue du jeu a donc le sien ici, et les tests refusent une
 * langue absente (tests-esm/written-promises.esm.test.mjs, tests-esm/modes/discovery-tips.esm.test.mjs).
 * Les répétitions sont bornées (un nombre du jeu a au plus quatre chiffres) : la recherche
 * reste linéaire quel que soit le texte lu.
 */

/** « jusqu'à N » : un groupe, le nombre annoncé (avant ou après le mot selon la langue) */
export const UP_TO = new Map([
  ['fr', /jusqu['’]à\s{1,3}(\d{1,4})/iu],
  ['en', /up to\s{1,3}(\d{1,4})/iu],
  ['es', /hasta\s{1,3}(\d{1,4})/iu],
  ['pt', /até\s{1,3}(\d{1,4})/iu],
  ['de', /\bbis\s{1,3}(\d{1,4})/iu],
  ['it', /fino a\s{1,3}(\d{1,4})/iu],
  ['nl', /\btot\s{1,3}(\d{1,4})/iu],
  ['sv', /upp till\s{1,3}(\d{1,4})/iu],
  ['pl', /w zakresie\s{1,3}(\d{1,4})/iu],
  ['ro', /până la\s{1,3}(\d{1,4})/iu],
  ['hi', /(\d{1,4})\s{1,3}तक/iu],
  ['ar', /حتى\s{1,3}(\d{1,4})/iu],
  ['ja', /(\d{1,4})まで/iu],
  ['ko', /(\d{1,4})까지/iu],
  ['zh', /(\d{1,4})\s{0,2}以内/iu],
]);

/** « de 3 × 1 à 3 × 10 » : quatre groupes, table, premier facteur, table, dernier facteur */
export const STATED_RANGE = new Map([
  ['fr', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) à (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['en', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) to (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['es', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) a (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['pt', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) a (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['de', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) bis (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['it', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) a (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['nl', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) tot (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['sv', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) till (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['pl', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) do (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['ro', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) la (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['hi', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) से (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['ar', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) إلى (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
  ['ja', /(\d{1,4})\u00a0×\u00a0(\d{1,4})から(\d{1,4})\u00a0×\u00a0(\d{1,4})まで/gu],
  ['ko', /(\d{1,4})\u00a0×\u00a0(\d{1,4})부터 (\d{1,4})\u00a0×\u00a0(\d{1,4})까지/gu],
  ['zh', /(\d{1,4})\u00a0×\u00a0(\d{1,4}) 到 (\d{1,4})\u00a0×\u00a0(\d{1,4})/gu],
]);

/**
 * « 3 × 8 = 24, et 2 + 4 = 6 » : cinq groupes (table, facteur, produit, chiffres additionnés,
 * somme). Forme commune : virgule, un mot de la langue, puis la somme
 */
const COMMON_DIGIT_SUM =
  /(\d{1,4})\u00a0×\u00a0(\d{1,4})\u00a0=\u00a0(\d{1,4}), [\p{L}\p{M}]{1,20} (\d{1,4}(?:\u00a0\+\u00a0\d{1,4}){1,5})\u00a0=\u00a0(\d{1,4})/gu;

const OWN_DIGIT_SUM = new Map([
  [
    'ar',
    /(\d{1,4})\u00a0×\u00a0(\d{1,4})\u00a0=\u00a0(\d{1,4})، \p{L}{1,20} (\d{1,4}(?:\u00a0\+\u00a0\d{1,4}){1,5})\u00a0=\u00a0(\d{1,4})/gu,
  ],
  [
    'ja',
    /(\d{1,4})\u00a0×\u00a0(\d{1,4})\u00a0=\u00a0(\d{1,4})で、(\d{1,4}(?:\u00a0\+\u00a0\d{1,4}){1,5})\u00a0=\u00a0(\d{1,4})/gu,
  ],
  [
    'zh',
    /(\d{1,4})\u00a0×\u00a0(\d{1,4})\u00a0=\u00a0(\d{1,4})，(\d{1,4}(?:\u00a0\+\u00a0\d{1,4}){1,5})\u00a0=\u00a0(\d{1,4})/gu,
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
