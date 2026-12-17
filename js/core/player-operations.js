/**
 * Opérations du joueur courant, pour lancer une partie : celle de l'accueil ou son mélange
 * (operation-mix.js), et les tables qu'il a retirées.
 */
import { UserState } from './userState.js';
import { UserManager } from '../userManager.js';
import { TablePreferences } from './tablePreferences.js';
import { createOperatorDraw, playedOperators } from './operation-mix.js';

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
