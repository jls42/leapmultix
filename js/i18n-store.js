/**
 * i18n-store.js (ESM)
 * Central store for translations and language, independent from window.*
 * Provides helpers to fetch and translate keys. Keeps in sync with legacy i18n when present.
 */

import { VERSION_PARAM } from './cache-updater.js';
import { eventBus } from './core/eventBus.js';
import { pickRandom } from './core/random.js';
import { formatMessage } from './core/message-format.js';
import { gameLanguage, isolateCalculations } from './core/languages.js';

/**
 * Ramène une langue quelconque à une des langues livrées avec l'application.
 * La valeur reçue peut venir d'un événement extérieur ou d'un stockage modifié :
 * ce qui ressort est toujours un code écrit dans js/core/languages.js, jamais la valeur
 * d'entrée, pour qu'aucune adresse arbitraire ne puisse être composée.
 * @param {unknown} lang - 'fr', 'de', ou une variante régionale ('fr-CA', 'pt-BR')
 * @returns {string} Code d'une langue du jeu ; le français pour une langue inconnue
 */
function langueLivree(lang) {
  return gameLanguage(lang).code;
}

let _currentLanguage = 'fr';
let _translations = {};
let _ready = false;

export function getCurrentLanguage() {
  return _currentLanguage;
}

export function setCurrentLanguage(lang) {
  _currentLanguage = lang || 'fr';
}

export function isReady() {
  return _ready;
}

export function setReady(flag) {
  _ready = !!flag;
}

export function getTranslations() {
  return _translations;
}

export function setTranslations(obj) {
  _translations = obj || {};
}

// Utility: resolve nested key like "section.sub.key"
function resolveKey(obj, path) {
  return path.split('.').reduce((acc, seg) => acc?.[seg], obj);
}

// Translate using the local store only
export function translate(key, params = {}) {
  if (!key) return '';
  let value = resolveKey(_translations, key);

  if (value === undefined) value = _translations[key];
  if (value === undefined) return `[${key}]`;
  if (Array.isArray(value)) value = pickRandom(value);
  if (typeof value === 'string' && params && Object.keys(params).length > 0) {
    value = formatMessage(value, params, _currentLanguage);
  }
  // De droite à gauche (arabe), un calcul cité dans une phrase garde son sens d'écriture
  if (typeof value === 'string' && gameLanguage(_currentLanguage).dir === 'rtl') {
    value = isolateCalculations(value);
  }
  return value;
}

// Fetch translations JSON for a language (no global side effects)
export async function fetchTranslations(lang) {
  const l = langueLivree(lang || _currentLanguage);
  // VERSION_PARAM vaut déjà « v=<version> » (cache-updater.js)
  const query = VERSION_PARAM || `v=${Date.now()}`;
  const url = `assets/translations/${l}.json?${query}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch translations: ${l}`);
  return await res.json();
}

// Load into store (preferred ESM path)
export async function loadIntoStore(lang) {
  const l = langueLivree(lang);
  const json = await fetchTranslations(l);
  setTranslations(json);
  setCurrentLanguage(l);
  setReady(true);
  return true;
}

// Sync with legacy window store when language changes via legacy path or EventBus
try {
  const g = globalThis;
  // Initial sync if legacy i18n already loaded
  if (g.i18nReady && g.currentTranslations && Object.keys(g.currentTranslations).length) {
    setTranslations(g.currentTranslations);
    try {
      setCurrentLanguage(
        g.loadLanguage ? g.loadLanguage() : localStorage.getItem('language') || 'fr'
      );
    } catch {
      setCurrentLanguage('fr');
    }
    setReady(true);
  }
  // Keep in sync on languageChanged
  g.addEventListener?.('languageChanged', e => {
    try {
      if (g.currentTranslations) setTranslations(g.currentTranslations);
      const lang = e?.detail?.lang || (g.loadLanguage ? g.loadLanguage() : null);
      if (lang) setCurrentLanguage(lang);
      setReady(true);
    } catch {
      /* ignoré volontairement */
    }
  });
} catch {
  /* ignoré volontairement */
}

try {
  eventBus.on('languageChanged', e => {
    try {
      const lang = e?.detail?.lang || null;
      if (lang) setCurrentLanguage(lang);
      setReady(true);
    } catch {
      /* ignoré volontairement */
    }
  });
} catch {
  /* ignoré volontairement */
}

export default {
  getCurrentLanguage,
  setCurrentLanguage,
  isReady,
  setReady,
  getTranslations,
  setTranslations,
  translate,
  fetchTranslations,
  loadIntoStore,
};
