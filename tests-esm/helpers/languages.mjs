/**
 * Langues du jeu pour les tests : la liste même que le jeu lit (js/core/languages.js). Un
 * test qui vaut pour chaque langue la parcourt, pour qu'une langue ajoutée soit contrôlée
 * sans qu'on ait à penser à l'écrire dans chaque test.
 */
import { LANGUAGE_CODES } from '../../js/core/languages.js';

/** @type {string[]} Codes des langues du jeu, dans l'ordre où le jeu les propose */
export const GAME_LANGS = [...LANGUAGE_CODES];
