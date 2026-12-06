/**
 * Langues du jeu pour les tests : la liste même que le jeu lit (js/core/languages.js). Un
 * test qui vaut pour chaque langue la parcourt, pour qu'une langue ajoutée soit contrôlée
 * sans qu'on ait à penser à l'écrire dans chaque test.
 */
import { LANGUAGE_CODES, LANGUAGES } from '../../js/core/languages.js';

/** @type {string[]} Codes de toutes les langues du dépôt, dans l'ordre de la liste */
export const GAME_LANGS = [...LANGUAGE_CODES];

/** @type {string[]} Langues offertes aux joueurs */
export const OPEN_LANGS = LANGUAGES.filter(language => language.open === true).map(
  language => language.code
);

/** @type {string[]} Langues encore fermées : dans le dépôt, pas dans le jeu */
export const CLOSED_LANGS = GAME_LANGS.filter(code => !OPEN_LANGS.includes(code));
