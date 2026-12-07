/**
 * i18n helpers (ESM)
 * Now prefers an internal store, while keeping safe fallbacks to legacy window.*
 */
import Storage from './core/storage.js';
import { updateSpeechVoice as esmUpdateSpeechVoice } from './speech.js';
import { translate as storeTranslate, loadIntoStore } from './i18n-store.js';
const _warnedMissing = new Set();
import { eventBus } from './core/eventBus.js';
import { gameLanguage, isOfferedLanguage, offeredLanguage } from './core/languages.js';

export function getTranslation(key, params = {}) {
  const v = storeTranslate(key, params);
  if (typeof v === 'string' && /^\[[^\]]+\]$/.test(v)) {
    if (!_warnedMissing.has(key)) {
      _warnedMissing.add(key);
      try {
        console.warn(`i18n: missing key '${key}'`);
      } catch {
        /* ignoré volontairement */
      }
    }
  }
  return v;
}

export async function loadTranslations(lang) {
  try {
    await loadIntoStore(lang);
    return true;
  } catch {
    return false;
  }
}

export function applyStaticTranslations() {
  try {
    // data-translate: safe text
    document.querySelectorAll('[data-translate]')?.forEach(el => {
      const key = el.dataset.translate;
      if (!key) return;
      const val = getTranslation(key);
      if (typeof val === 'string' && !val.startsWith('[')) el.textContent = val;
    });
    // data-translate-title
    document.querySelectorAll('[data-translate-title]')?.forEach(el => {
      const key = el.dataset.translateTitle;
      if (!key) return;
      const val = getTranslation(key);
      if (typeof val === 'string' && !val.startsWith('[')) el.title = val;
    });
    // data-translate-placeholder
    document.querySelectorAll('[data-translate-placeholder]')?.forEach(el => {
      const key = el.dataset.translatePlaceholder;
      if (!key) return;
      const val = getTranslation(key);
      if (typeof val === 'string' && !val.startsWith('[')) el.setAttribute('placeholder', val);
    });
    // data-translate-aria-label
    document.querySelectorAll('[data-translate-aria-label]')?.forEach(el => {
      const key = el.dataset.translateAriaLabel;
      if (!key) return;
      const val = getTranslation(key);
      if (typeof val === 'string' && !val.startsWith('[')) el.setAttribute('aria-label', val);
    });
  } catch {
    /* ignoré volontairement */
  }
}

export function updateLanguageButtons() {
  try {
    // La touche « Langue » de chaque barre nomme la langue en cours, dans son écriture
    const { code, name } = offeredLanguage(Storage.loadLanguage?.());
    document.querySelectorAll('.language-btn-value')?.forEach(value => {
      value.lang = code;
      value.textContent = name;
    });
  } catch {
    /* ignoré volontairement */
  }
}

/**
 * Langue du document : <html lang> (prononciation des lecteurs d'écran, césure), sens de
 * lecture (<html dir>, de droite à gauche en arabe) et titre de l'onglet, qui est aussi le
 * nom de la page pour les lecteurs d'écran.
 * @param {string} langCode - Code d'une langue du jeu ('fr', 'ar'…)
 */
export function applyDocumentLanguage(langCode) {
  try {
    if (langCode) {
      document.documentElement.lang = langCode;
      document.documentElement.dir = gameLanguage(langCode).dir;
    }
    const title = getTranslation('document_title');
    if (typeof title === 'string' && title && !title.startsWith('[')) document.title = title;
  } catch {
    /* ignoré volontairement */
  }
}

// Use ESM speech helper directly
export const updateSpeechVoice = esmUpdateSpeechVoice;

export async function changeLanguage(langCode) {
  // Une langue que le jeu n'offre pas (encore fermée, ou inconnue) ne se choisit pas : rien
  // n'est enregistré, la langue en place reste
  if (!isOfferedLanguage(langCode)) return false;
  try {
    Storage.saveLanguage(langCode);
  } catch {
    /* ignoré volontairement */
  }
  try {
    const ok = await loadTranslations(langCode);
    if (ok) {
      try {
        updateSpeechVoice(langCode);
      } catch {
        /* ignoré volontairement */
      }
      try {
        applyStaticTranslations();
      } catch {
        /* ignoré volontairement */
      }
      applyDocumentLanguage(langCode);
      try {
        updateLanguageButtons();
      } catch {
        /* ignoré volontairement */
      }
      try {
        eventBus.emit('languageChanged', { lang: langCode });
      } catch {
        /* ignoré volontairement */
      }
      try {
        globalThis.dispatchEvent(
          new CustomEvent('languageChanged', { detail: { lang: langCode } })
        );
      } catch {
        /* ignoré volontairement */
      }
      return true;
    }
  } catch {
    /* ignoré volontairement */
  }
  return false;
}

export default {
  getTranslation,
  loadTranslations,
  applyStaticTranslations,
  applyDocumentLanguage,
  updateLanguageButtons,
  updateSpeechVoice,
  changeLanguage,
};
