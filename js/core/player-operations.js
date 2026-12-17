/**
 * Opérations du joueur courant, pour lancer une partie : celle de l'accueil ou son mélange
 * (operation-mix.js), les tables qu'il a retirées et jusqu'où vont les siennes.
 */
import { UserState } from './userState.js';
import { UserManager } from '../userManager.js';
import { getDifficultySettings } from '../difficulty.js';
import { TablePreferences } from './tablePreferences.js';
import { createOperatorDraw, playedOperators } from './operation-mix.js';
import { STANDARD_MAX_TABLE, maxTableOf, tablesUpTo } from './table-limits.js';

/**
 * Opérations jouées par le joueur courant, × sans profil lisible
 * @returns {string[]}
 */
export function playerOperators() {
  try {
    return playedOperators(UserState.getCurrentUserData());
  } catch {
    // Profil illisible : l'opération par défaut du jeu
    return playedOperators(null);
  }
}

/** Tirage de l'opération de chaque question d'une nouvelle partie */
export const playerOperatorDraw = () => createOperatorDraw(playerOperators());

/**
 * Tables retirées qui valent pour cette opération : en ×, et pour les diviseurs d'une division
 * mêlée à la multiplication (l'enfant qui travaille × 7 et ÷ ne reçoit pas 24 ÷ 3). Une
 * division jouée seule garde toutes ses tables, comme l'addition et la soustraction.
 * @param {string} operator
 * @param {string[]} [operators] - Opérations de la partie
 * @returns {number[]}
 */
export function removedTables(operator, operators = playerOperators()) {
  const applies = operator === '×' || (operator === '÷' && operators.includes('×'));
  if (!applies) return [];
  const user = UserManager.getCurrentUser();
  return TablePreferences.isGlobalEnabled(user) ? TablePreferences.getActiveExclusions(user) : [];
}

/**
 * Jusqu'où vont les tables du joueur courant : 10, ou 12 s'il l'a choisi
 * @returns {number}
 */
export function playerMaxTable() {
  try {
    return maxTableOf(UserState.getCurrentUserData()?.tablePreferences);
  } catch {
    // Profil illisible : les tables du jeu
    return STANDARD_MAX_TABLE;
  }
}

/**
 * Bornes d'un tirage de × ou de ÷ (generateQuestion) : la limite du joueur pour les deux
 * nombres. L'addition et la soustraction ne les lisent pas.
 * @returns {{maxTable: number, maxNum: number}}
 */
export function tableBounds() {
  const max = playerMaxTable();
  return { maxTable: max, maxNum: max };
}

/**
 * Tables d'un niveau d'Arcade, pour le joueur courant : le niveau qui va jusqu'à la table de 10
 * va jusqu'à sa limite ; et s'il a retiré toutes celles du niveau (il ne garde que 11 et 12, en
 * Moyen), celles qu'il garde se jouent, plutôt que celles qu'il a retirées.
 * @param {number[]} tables - Tables du niveau (difficulty.js)
 * @returns {number[]}
 */
function levelTables(tables) {
  const all = tablesUpTo(playerMaxTable());
  const added = tables.includes(STANDARD_MAX_TABLE) ? all.slice(STANDARD_MAX_TABLE) : [];
  const level = [...tables, ...added];
  const removed = removedTables('×');
  if (level.some(table => !removed.includes(table))) return level;
  return all.filter(table => !removed.includes(table));
}

/**
 * Réglages d'un niveau d'Arcade pour le joueur courant : ceux du niveau, ses tables et leurs
 * bornes. Lus une fois, au lancement de la partie.
 * @param {string} level - Niveau de l'Arcade (difficulty.js)
 * @returns {Object}
 */
export function playerLevel(level) {
  const settings = getDifficultySettings(level);
  return { ...settings, tables: levelTables(settings.tables), ...tableBounds() };
}
