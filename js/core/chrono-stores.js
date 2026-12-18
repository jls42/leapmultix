/**
 * Où Chrono range ses temps et ses calculs à revoir, dans le profil :
 * - `chronoStats` pour la multiplication, au format publié ;
 * - `chronoStatsByOperator` pour l’addition, la soustraction et la division ;
 * - `chronoStatsTo12` pour les tables jusqu’à 12 (× et ÷), créé à la première partie jouée
 *   ainsi. Un champ à part, comme les deux autres : une version précédente du jeu le recopie
 *   sans y toucher, alors qu’elle lirait le classement « 1 à 12 » comme celui de « 1 à 10 » et
 *   effacerait 7 × 12 de la liste à revoir.
 *
 * Une course jusqu’à 12 n’a donc pas les mêmes classements qu’une course jusqu’à 10. La liste
 * à revoir, elle, se suit : jusqu’à 12, elle montre aussi les calculs des tables de 1 à 10 ;
 * chaque calcul reste rangé à sa place.
 */

import {
  isChronoFact,
  normalizeChronoOperatorStats,
  normalizeChronoStats,
  normalizeChronoStatsByOperator,
} from './chrono-stats.js';
import { chronoLimit } from './chrono-questions.js';
import { EXTENDED_MAX_TABLE, STANDARD_MAX_TABLE } from './table-limits.js';

/** Opérations qui ont une réserve jusqu’à 12 */
const EXTENDED_OPERATORS = Object.freeze(['×', '÷']);

/** `chronoStatsTo12` nettoyé : une réserve par opération qui en a une */
function extendedStores(raw) {
  const src = new Map(Object.entries(raw && typeof raw === 'object' ? raw : {}));
  return new Map(
    EXTENDED_OPERATORS.filter(operator => src.has(operator)).map(operator => [
      operator,
      normalizeChronoOperatorStats(src.get(operator), operator, EXTENDED_MAX_TABLE),
    ])
  );
}

/** Réserve jusqu’à 10 d’une opération, normalisée dans le profil */
function standardStore(userData, operator) {
  userData.chronoStats = normalizeChronoStats(userData.chronoStats);
  if (operator === '×') return userData.chronoStats;
  userData.chronoStatsByOperator = normalizeChronoStatsByOperator(userData.chronoStatsByOperator);
  return new Map(Object.entries(userData.chronoStatsByOperator)).get(operator);
}

/** Réserve jusqu’à 12 d’une opération, vide si elle n’a jamais servi */
function extendedStore(userData, operator) {
  return extendedStores(userData.chronoStatsTo12).get(operator) ?? { buckets: [], basket: [] };
}

/**
 * Réserve d’une opération, à la limite des tables du joueur. Celle jusqu’à 12 est une vue :
 * writeChronoStore la range dans le profil.
 * @param {Object} userData - Profil, normalisé sur place
 * @param {string} [operator]
 * @param {number} [max] - Limite des tables du joueur, 10 ou 12
 * @returns {{buckets: Array, basket: Array, max?: number}}
 */
export function readChronoStore(userData, operator = '×', max = STANDARD_MAX_TABLE) {
  const standard = standardStore(userData, operator);
  if (chronoLimit(operator, max) === STANDARD_MAX_TABLE) return standard;
  const { buckets, basket } = extendedStore(userData, operator);
  return { max, buckets, basket: [...standard.basket, ...basket] };
}

/**
 * Range dans le profil une réserve lue par readChronoStore. Jusqu’à 10, elle y est déjà.
 * @param {Object} userData
 * @param {string} operator
 * @param {{buckets: Array, basket: Array, max?: number}} store
 */
export function writeChronoStore(userData, operator, store) {
  if (!store.max) return;
  const isStandard = ({ a, b }) => isChronoFact(operator, a, b);
  standardStore(userData, operator).basket = store.basket.filter(isStandard);
  const stores = extendedStores(userData.chronoStatsTo12);
  stores.set(operator, {
    buckets: store.buckets,
    basket: store.basket.filter(fact => !isStandard(fact)),
  });
  userData.chronoStatsTo12 = Object.fromEntries(stores);
}

/**
 * Tout ce que Chrono a rangé pour une opération, jusqu’à 10 et jusqu’à 12 (tableau de bord).
 * Le profil n’est que lu.
 * @param {Object} userData
 * @param {string} operator
 * @returns {{buckets: Array, basket: Array}}
 */
export function wholeChronoStore(userData, operator) {
  const { chronoStats, chronoStatsByOperator } = userData;
  const standard = standardStore({ chronoStats, chronoStatsByOperator }, operator);
  const extended = extendedStore(userData, operator);
  return {
    buckets: [...standard.buckets, ...extended.buckets],
    basket: [...standard.basket, ...extended.basket],
  };
}
