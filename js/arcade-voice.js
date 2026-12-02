/**
 * La voix des jeux d'Arcade : chaque question nouvelle du bandeau est lue à voix haute, dite
 * court (« 7 fois 5 ? »). Les six jeux à calcul écrivent leur question au même endroit
 * (js/arcade-question.js), qui l'annonce ; ce module l'écoute, une fois pour tous. Le calcul
 * complet n'est jamais lu, et MultiMemory n'a pas de question.
 * Chaque calcul qu'un jeu peut poser a son clip de voix enregistrée : le test
 * tests-esm/voice/arcade-in-corpus.esm.test.mjs les énumère.
 */
import { eventBus } from './core/eventBus.js';
import { getTranslation } from './i18n.js';
import { speak } from './speech.js';
import { spokenShortQuestion } from './core/spoken-text.js';
import { ARCADE_QUESTION_EVENT } from './arcade-question.js';

/** Texte traduit, ou null si la clé manque (getTranslation rend alors « [clé] ») */
function translatedOrNull(key, params) {
  const value = getTranslation(key, params);
  return typeof value === 'string' && value && !/^\[[^\]]+\]$/.test(value) ? value : null;
}

/**
 * Lit une question à voix haute. Elle coupe la question d'avant : l'enfant entend toujours le
 * calcul qu'il a sous les yeux ; une annonce en cours (le nom du mode) finit d'abord. La voix
 * éteinte ou le son coupé ne disent rien : ce sont les règles de js/speech.js.
 * @param {string} text - Question telle qu'elle est écrite au bandeau, « 7 × 5 = ? »
 */
export function sayArcadeQuestion(text) {
  speak(spokenShortQuestion(text, translatedOrNull));
}

eventBus.on(ARCADE_QUESTION_EVENT, event => sayArcadeQuestion(event.detail?.text));
