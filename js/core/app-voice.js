/**
 * La voix par langue de l'appli Android, vue du jeu. L'appli ne reçoit à l'installation que
 * la voix enregistrée des langues du téléphone ; son plugin « LeapMultixVoice » dit si celle
 * d'une langue est là et la fait télécharger par Google Play. Aucun navigateur n'a ce
 * plugin : sur le site, tout ce module répond « rien ».
 * Ne dépend que de la liste des langues (js/core/languages.js) : lu au tout début du
 * démarrage (langue de la première ouverture).
 */

import { isOfferedLanguage } from './languages.js';

export const APP_VOICE_PLUGIN = 'LeapMultixVoice';
export const APP_VOICE_EVENT = 'voiceLanguage';

/** Langue d'un téléphone qui ne parle aucune des langues que le jeu offre */
export const FALLBACK_LANGUAGE = 'en';

/**
 * Le plugin de l'appli, ou null (site, appli plus ancienne)
 * @param {Object} [root]
 * @returns {{call: (method: string, options?: Object) => Promise<Object>,
 *   onChange: (handler: (change: Object) => void) => void}|null}
 */
export function appVoice(root = globalThis) {
  const bridge = root?.Capacitor;
  const offered = bridge?.PluginHeaders?.some(header => header.name === APP_VOICE_PLUGIN);
  if (!offered || typeof bridge.nativePromise !== 'function') return null;
  return {
    call: (method, options = {}) => bridge.nativePromise(APP_VOICE_PLUGIN, method, options),
    onChange: handler => {
      const plugin = new Map(Object.entries(bridge.Plugins ?? {})).get(APP_VOICE_PLUGIN);
      plugin?.addListener?.(APP_VOICE_EVENT, handler);
    },
  };
}

/**
 * Première langue du téléphone que le jeu offre, dans l'ordre de ses réglages ; l'anglais
 * quand il n'en offre aucune (une langue encore fermée ne compte pas)
 * @param {readonly string[]|undefined} languages - navigator.languages (« fr-FR », « en-US »…)
 * @returns {string} Code d'une langue du jeu
 */
export function preferredLanguage(languages) {
  const spoken = (languages ?? []).map(tag => String(tag).toLowerCase().split('-')[0]);
  return spoken.find(lang => isOfferedLanguage(lang)) ?? FALLBACK_LANGUAGE;
}

/**
 * Toute première ouverture de l'appli (aucune langue enregistrée, aucun joueur) : le jeu
 * prend la langue du téléphone, celle dont l'appli a reçu la voix, et l'enregistre. Ailleurs
 * (site, joueur déjà là, langue déjà choisie), rien n'est écrit : le jeu garde sa langue.
 * @param {Object} context
 * @param {boolean} context.inApp - Vrai dans l'appli qui livre la voix par langue
 * @param {Object} context.storage - js/core/storage.js
 * @param {readonly string[]|undefined} context.languages - navigator.languages
 * @returns {string|null} La langue enregistrée, ou null si rien n'a été écrit
 */
export function chooseFirstLanguage({ inApp, storage, languages }) {
  if (!inApp) return null;
  if (storage.get('language', null) !== null) return null;
  if (Object.keys(storage.loadPlayers() ?? {}).length > 0) return null;
  const lang = preferredLanguage(languages);
  storage.saveLanguage(lang);
  return lang;
}
