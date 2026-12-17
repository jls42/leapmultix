/**
 * Partie d'Arcade en cours, pour le tableau de bord. Elle s'ouvre au lancement d'un jeu
 * (startArcadeTimer), devient « jouée » au premier coup (un monstre touché, une bulle mangée,
 * une réponse croquée, deux cartes retournées) et se ferme une seule fois : à la fin
 * (vies, temps, victoire, « Abandonner ») ou en quittant le jeu (Accueil, autre écran).
 * Une partie sans aucun coup ne compte pas ; une partie jouée compte avec son score,
 * abandon compris.
 */
import { operatorsKey } from './core/operation-mix.js';
import { playerOperators } from './core/player-operations.js';

const GAMES = new Set([
  'multimiam',
  'multimemory',
  'multisnake',
  'multipop',
  'multigoal',
  'multiturbo',
]);
let session = null;

/**
 * Jeu d'Arcade d'un gameMode : multimiam, multimemory, multisnake, multipop, multigoal,
 * multiturbo, sinon invasion
 * @param {string} mode
 * @returns {string}
 */
export function arcadeGameOf(mode) {
  return GAMES.has(mode) ? mode : 'invasion';
}

/** Une partie commence : son jeu et l'opération de l'accueil (ou son mélange), lue au lancement */
export function openArcadeSession(mode) {
  // Une partie mélangée garde ses scores sous « ×÷ », pas sous l'une de ses opérations
  const operator = operatorsKey(playerOperators());
  session = { game: arcadeGameOf(mode), operator, played: false, closed: false, misses: [] };
}

/** Premier coup (ou suivant) de la partie en cours */
export function noteArcadePlay() {
  if (session && !session.closed) session.played = true;
}

/**
 * Ferme la partie en cours, une seule fois
 * @returns {{game: string, operator: string}|null} La partie si elle a été jouée (à compter)
 */
export function closeArcadeSession() {
  if (!session || session.closed) return null;
  session.closed = true;
  return session.played ? { game: session.game, operator: session.operator } : null;
}

// Calculs ratés gardés pour l'écran de fin : assez pour revoir, pas une liste à rallonge
const MAX_MISSES = 6;

/**
 * Un calcul raté pendant la partie en cours, gardé une fois pour l'écran de fin
 * @param {{operator: string, a: number, b: number}} miss
 */
export function noteArcadeMiss({ operator, a, b }) {
  if (!session || session.closed) return;
  const known = session.misses.some(m => m.operator === operator && m.a === a && m.b === b);
  if (!known && session.misses.length < MAX_MISSES) session.misses.push({ operator, a, b });
}

/**
 * Calculs ratés de la dernière partie, dans l'ordre où ils l'ont été
 * @returns {Array<{operator: string, a: number, b: number}>}
 */
export function arcadeMisses() {
  return session ? session.misses.map(miss => ({ ...miss })) : [];
}
