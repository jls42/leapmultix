/**
 * Écran « Langue » dans l'appli Android : le bloc « voix à télécharger » pour la langue du jeu,
 * branché par js/voice-download.js. Il s'affiche quand la voix manque (voix du jeu allumée ou
 * coupée), son bouton la demande, il se tient au clavier. Sur le site, il reste caché.
 * Les vrais modules, sans simulation de utils-es6 (le module du téléchargement en dépend).
 */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import Storage from '../../js/core/storage.js';

const { LanguageScreen, currentLanguage } = await import('../../js/components/languageScreen.js');
const { initVoiceDownload, resetVoiceDownloadForTests } = await import(
  '../../js/voice-download.js'
);
const { eventBus } = await import('../../js/core/eventBus.js');

const screen = () => document.querySelector('.language-screen');
const block = () => screen().querySelector('.language-voice-download');

/**
 * L'appli répond « states » pour chaque langue ; la voix du jeu est allumée ou coupée. Le joueur
 * répond « Plus tard » s'il est questionné : le bloc de l'écran Langue reste sa porte.
 */
async function inApp(states, { voiceEnabled = null } = {}) {
  const download = jest.fn(async () => ({ state: 'downloading' }));
  await initVoiceDownload({
    voice: {
      call: async (method, { lang }) => {
        if (method === 'download') return download({ lang });
        return { lang, state: new Map(Object.entries(states)).get(lang) ?? 'none', percent: 0 };
      },
      onChange: () => {},
    },
    storage: { get: (key, fallback) => (key === 'voiceEnabled' ? voiceEnabled : fallback) },
    eventBus,
    lang: currentLanguage,
    translate: key => `[${key}]`,
    confirm: async () => false,
    notify: () => {},
    progress: () => ({ update: () => {}, finish: () => {} }),
    inGame: () => false,
    reloadIndex: async () => {},
  });
  return download;
}

let opener;

beforeEach(() => {
  document.body.innerHTML = '<button id="opener" type="button">Langue</button>';
  opener = document.getElementById('opener');
  LanguageScreen.element = null;
  LanguageScreen.isOpen = false;
  Storage.saveLanguage('de');
});

afterEach(() => {
  LanguageScreen.close();
  resetVoiceDownloadForTests();
  document.body.innerHTML = '';
  document.body.style.overflow = '';
});

describe('voix à télécharger sur l’écran Langue', () => {
  test('sur le site (sans plugin) : le bloc reste caché', () => {
    LanguageScreen.open(opener);
    expect(block().hidden).toBe(true);
  });

  test.each([[null], [true], [false]])(
    'voix de la langue du jeu absente (voix du jeu : %s) : le bloc s’affiche, son bouton la demande',
    async voiceEnabled => {
      const download = await inApp({ de: 'missing' }, { voiceEnabled });
      LanguageScreen.open(opener);
      expect(block().hidden).toBe(false);
      const button = block().querySelector('button');
      expect(button.disabled).toBe(false);
      button.click();
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(download).toHaveBeenCalledWith({ lang: 'de' });
      expect(button.disabled).toBe(true);
      // L'avancement s'annonce poliment (output : région « status »)
      expect(block().querySelector('output').textContent).toBe('[voice_download_started]');
    }
  );

  test('voix déjà là : pas de bloc', async () => {
    await inApp({ de: 'installed' });
    LanguageScreen.open(opener);
    expect(block().hidden).toBe(true);
  });

  test('écran ouvert avant que l’appli réponde : le bloc suit l’état dès qu’il arrive', async () => {
    LanguageScreen.open(opener);
    expect(block().hidden).toBe(true);
    await inApp({ de: 'missing' });
    expect(block().hidden).toBe(false);
  });

  test('au clavier : le bouton du bloc suit le retour, et la tabulation reste dans l’écran', async () => {
    await inApp({ de: 'missing' });
    LanguageScreen.open(opener);
    const button = block().querySelector('button');
    const back = screen().querySelector('.language-screen-back');
    const focusable = [...screen().querySelectorAll('button')].filter(b => !b.closest('[hidden]'));
    expect(focusable.indexOf(button)).toBe(focusable.indexOf(back) + 1);
    back.focus();
    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    back.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(screen().contains(document.activeElement)).toBe(true);
  });
});
