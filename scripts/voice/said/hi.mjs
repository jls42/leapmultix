// Texte dit en hindi : la phrase passée à speak(), où chaque nombre écrit en chiffres est écrit
// en toutes lettres, pour que la voix de synthèse ne le lise ni en anglais ni chiffre à chiffre.
//
// Aucune règle de contexte : un cardinal hindi ne change ni avec le genre du nom qui suit
// (« एक डिब्बा », « एक टोली »), ni avec son nombre (« दस गुब्बारे »), ni devant une postposition
// (« दस से विभाज्य », « सात का पहाड़ा »), ni entre deux mots d'opération (« सात गुणा आठ »). Ce sont
// le nom et le verbe qui s'accordent, et la traduction les porte déjà. La liste de tous les
// voisins d'un nombre dans le corpus, avec la décision prise pour chacun, est dans
// tests-esm/voice/said-hi.esm.test.mjs.
//
// Seul choix : 100 se dit « सौ », sans « एक » (« दस गुणा दस बराबर सौ », « हाँ, सौ! »), la forme
// par défaut de numberWords ; 101 à 199 gardent « एक सौ … ».
import { numberWords } from './hi-numbers.mjs';

/** Plus grand nombre que numberWords sait écrire */
const MAX_SPELLED = 9999;

/**
 * Un nombre en chiffres, isolé : ni collé à une lettre ou à un signe voyelle devanagari, ni
 * morceau d'un nombre à virgule ou à point (« 3,5 », « 1.000 »), que cette fonction ne sait pas
 * dire et laisse donc entier, en chiffres
 */
const LONE_NUMBER = /(?<![\p{L}\p{M}\p{N}]|\p{N}[.,])\d+(?![\p{L}\p{M}\p{N}]|[.,]\p{N})/gu;

/**
 * Le nombre en lettres, ou ses chiffres s'il est hors de portée : au-delà de 9999, ou écrit
 * avec un zéro en tête (« 007 » n'est pas « sept »)
 * @param {string} digits
 * @returns {string}
 */
function spelled(digits) {
  const n = Number(digits);
  if (n > MAX_SPELLED || String(n) !== digits) return digits;
  return numberWords(n);
}

/**
 * Texte envoyé à la voix de synthèse pour une phrase de speak() : les mêmes mots, la même
 * ponctuation, les mêmes espaces, chaque nombre en chiffres remplacé par ses mots
 * @param {string} text - Phrase telle que speak() la reçoit
 * @returns {string}
 */
export function said(text) {
  return String(text).replaceAll(LONE_NUMBER, spelled);
}
