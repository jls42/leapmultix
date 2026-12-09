/**
 * Écran « Langue » : ce qu'il liste, dans quel ordre, ce qu'un choix fait, et la tenue au
 * clavier. La langue elle-même ne change pas ici : `changeLanguage` est simulée.
 * L'écran est essayé avec toutes les langues du dépôt, par la porte d'essai des postes de
 * développement (« ?langues=toutes ») ; le dernier bloc le regarde comme un joueur le voit,
 * langues fermées absentes.
 */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import Storage from '../../js/core/storage.js';
import { GAME_LANGS } from '../helpers/languages.mjs';

const changeLanguage = jest.fn();

jest.unstable_mockModule('../../js/utils-es6.js', () => ({
  changeLanguage,
  getTranslation: key => `[${key}]`,
}));

const { LanguageScreen, currentLanguage, deviceLanguages, languageNameIn } = await import(
  '../../js/components/languageScreen.js'
);
const { LANGUAGES, gameLanguage } = await import('../../js/core/languages.js');
const { eventBus } = await import('../../js/core/eventBus.js');

/** Langues réglées sur l'appareil, pour la durée d'un test */
function setDeviceLanguages(tags) {
  Object.defineProperty(globalThis.navigator, 'languages', { get: () => tags, configurable: true });
}

const screen = () => document.querySelector('.language-screen');
const options = () => [...document.querySelectorAll('.language-option')];
const codes = () => options().map(option => option.dataset.lang);
const press = (key, init = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};

let opener;

beforeEach(() => {
  document.body.innerHTML = '<button id="opener" type="button">Langue</button>';
  opener = document.getElementById('opener');
  LanguageScreen.element = null;
  LanguageScreen.isOpen = false;
  changeLanguage.mockReset();
  changeLanguage.mockImplementation(async code => {
    Storage.saveLanguage(code);
    return true;
  });
  Storage.saveLanguage('fr');
  setDeviceLanguages(['fr-FR', 'fr']);
  // jsdom sert la page depuis « localhost » : la porte d'essai y ouvre les langues fermées
  history.replaceState(null, '', '/?langues=toutes');
});

afterEach(() => {
  LanguageScreen.close();
  document.body.innerHTML = '';
  document.body.style.overflow = '';
  history.replaceState(null, '', '/');
});

describe('langues de l’appareil', () => {
  test('celles que le jeu a, dans l’ordre de l’appareil, sans doublon', () => {
    const nav = { languages: ['pt-BR', 'tr-TR', 'en-US', 'pt-PT', 'zh-Hans-CN'] };
    expect(deviceLanguages(nav)).toEqual(['pt', 'en', 'zh']);
  });

  test('un appareil qui ne donne qu’une langue, ou aucune', () => {
    expect(deviceLanguages({ language: 'de-AT' })).toEqual(['de']);
    expect(deviceLanguages({ languages: [], language: 'tr' })).toEqual([]);
    expect(deviceLanguages({})).toEqual([]);
  });
});

describe('nom d’une langue dans la langue du jeu', () => {
  test('donné par le navigateur, absent quand il redit le nom natif', () => {
    const german = languageNameIn(gameLanguage('de'), 'fr');
    expect(german).not.toBe('');
    expect(german.toLowerCase()).not.toBe('deutsch');
    expect(languageNameIn(gameLanguage('fr'), 'fr')).toBe('');
    expect(languageNameIn(gameLanguage('de'), 'de')).toBe('');
  });

  test('navigateur sans Intl.DisplayNames : pas de second nom, pas d’erreur', () => {
    const original = Intl.DisplayNames;
    Intl.DisplayNames = undefined;
    try {
      expect(languageNameIn(gameLanguage('de'), 'fr')).toBe('');
    } finally {
      Intl.DisplayNames = original;
    }
  });
});

describe('écran « Langue »', () => {
  test('fermé tant qu’on ne l’ouvre pas ; ouvert, c’est une fenêtre nommée', () => {
    expect(screen()).toBeNull();
    LanguageScreen.open(opener);
    expect(screen().hidden).toBe(false);
    const panel = screen().querySelector('[role="dialog"]');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    const title = document.getElementById(panel.getAttribute('aria-labelledby'));
    expect(title.dataset.translate).toBe('language_selector_label');
    // Traduction absente : le repli français, jamais une clé entre crochets
    expect(title.textContent).toBe('Langue');
    expect(screen().querySelector('.language-screen-back').getAttribute('aria-label')).toBe(
      'Retour'
    );
    expect(document.body.style.overflow).toBe('hidden');
  });

  test('toutes les langues du jeu, celles de l’appareil d’abord, sous deux titres', () => {
    setDeviceLanguages(['ja-JP', 'en-US']);
    LanguageScreen.open(opener);
    expect(codes()).toEqual([
      'ja',
      'en',
      ...GAME_LANGS.filter(code => !['ja', 'en'].includes(code)),
    ]);
    const headings = [...screen().querySelectorAll('.language-heading')];
    expect(headings.map(heading => heading.dataset.translate)).toEqual([
      'language_device_heading',
      'language_other_heading',
    ]);
    const lists = [...screen().querySelectorAll('.language-list')];
    expect(lists.map(list => list.children.length)).toEqual([2, GAME_LANGS.length - 2]);
  });

  test('aucune langue de l’appareil dans le jeu : une seule liste, sans titre, dans l’ordre du jeu', () => {
    setDeviceLanguages(['tr-TR']);
    LanguageScreen.open(opener);
    expect(codes()).toEqual(GAME_LANGS);
    expect(screen().querySelector('.language-heading')).toBeNull();
    expect(screen().querySelectorAll('.language-list')).toHaveLength(1);
  });

  test('chaque langue : son nom natif marqué de sa langue, une seule est la langue en cours', () => {
    Storage.saveLanguage('ar');
    LanguageScreen.open(opener);
    for (const option of options()) {
      const language = LANGUAGES.find(({ code }) => code === option.dataset.lang);
      const native = option.querySelector('.language-option-native');
      expect(native.tagName).toBe('BDI');
      expect(native.lang).toBe(language.code);
      expect(native.textContent).toBe(language.name);
      expect(option.type).toBe('button');
    }
    const current = options().filter(option => option.getAttribute('aria-current') === 'true');
    expect(current.map(option => option.dataset.lang)).toEqual(['ar']);
    // La langue en cours n'est pas renommée dans elle-même ; les autres le sont
    expect(current[0].querySelector('.language-option-local')).toBeNull();
    expect(
      options().filter(option => option.querySelector('.language-option-local')).length
    ).toBeGreaterThan(10);
    expect(document.activeElement).toBe(current[0]);
  });

  test('choisir une langue : elle change, l’écran se ferme, le focus revient au bouton', async () => {
    LanguageScreen.open(opener);
    options()
      .find(option => option.dataset.lang === 'ko')
      .querySelector('.language-option-native')
      .click();
    await Promise.resolve();
    await Promise.resolve();
    expect(changeLanguage).toHaveBeenCalledTimes(1);
    expect(changeLanguage).toHaveBeenCalledWith('ko');
    expect(screen().hidden).toBe(true);
    expect(LanguageScreen.isOpen).toBe(false);
    expect(document.activeElement).toBe(opener);
    expect(document.body.style.overflow).toBe('');
    expect(currentLanguage()).toBe('ko');

    // Rouvert : la nouvelle langue est la langue en cours
    LanguageScreen.open(opener);
    expect(document.activeElement.dataset.lang).toBe('ko');
  });

  test('la langue en cours choisie de nouveau : l’écran se ferme sans rien recharger', async () => {
    LanguageScreen.open(opener);
    options()
      .find(option => option.dataset.lang === 'fr')
      .click();
    await Promise.resolve();
    expect(changeLanguage).not.toHaveBeenCalled();
    expect(screen().hidden).toBe(true);
  });

  test('changement refusé (traduction introuvable) : l’écran reste ouvert sur la langue en place', async () => {
    changeLanguage.mockResolvedValue(false);
    LanguageScreen.open(opener);
    options()
      .find(option => option.dataset.lang === 'hi')
      .click();
    await Promise.resolve();
    await Promise.resolve();
    expect(screen().hidden).toBe(false);
    expect(
      options()
        .filter(option => option.hasAttribute('aria-current'))
        .map(o => o.dataset.lang)
    ).toEqual(['fr']);
  });

  test('deux touchers de suite : un seul changement de langue', async () => {
    let finish;
    changeLanguage.mockImplementation(
      () =>
        new Promise(resolve => {
          finish = resolve;
        })
    );
    LanguageScreen.open(opener);
    const [, second, third] = options();
    second.click();
    third.click();
    expect(changeLanguage).toHaveBeenCalledTimes(1);
    finish(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(screen().hidden).toBe(true);
  });

  test('Échap ferme l’écran et ne remonte pas au raccourci global', () => {
    const globalShortcut = jest.fn();
    document.addEventListener('keydown', globalShortcut);
    LanguageScreen.open(opener);
    const event = press('Escape');
    document.removeEventListener('keydown', globalShortcut);
    expect(screen().hidden).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(globalShortcut).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
    // Fermé, il n'écoute plus : Échap retrouve le raccourci global
    document.addEventListener('keydown', globalShortcut);
    press('Escape');
    document.removeEventListener('keydown', globalShortcut);
    expect(globalShortcut).toHaveBeenCalledTimes(1);
  });

  test('la flèche de retour et le voile ferment l’écran', () => {
    LanguageScreen.open(opener);
    screen().querySelector('.language-screen-back').click();
    expect(screen().hidden).toBe(true);
    LanguageScreen.open(opener);
    screen().querySelector('.language-screen-scrim').click();
    expect(screen().hidden).toBe(true);
    expect(changeLanguage).not.toHaveBeenCalled();
  });

  test('Tab reste dans l’écran ; les flèches parcourent les langues en boucle', () => {
    LanguageScreen.open(opener);
    const back = screen().querySelector('.language-screen-back');
    const all = options();
    all.at(-1).focus();
    expect(press('Tab').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(back);
    expect(press('Tab', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(all.at(-1));
    // Au milieu de la liste, Tab suit son cours normal
    all.at(3).focus();
    expect(press('Tab').defaultPrevented).toBe(false);

    press('ArrowDown');
    expect(document.activeElement).toBe(all.at(4));
    press('ArrowUp');
    press('ArrowUp');
    expect(document.activeElement).toBe(all.at(2));
    all.at(-1).focus();
    press('ArrowDown');
    expect(document.activeElement).toBe(all.at(0));
    press('ArrowUp');
    expect(document.activeElement).toBe(all.at(-1));
  });

  test('focus sorti de l’écran : Tab l’y ramène', () => {
    LanguageScreen.open(opener);
    opener.focus();
    expect(press('Tab').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(screen().querySelector('.language-screen-back'));
  });
});

describe('langues fermées : ce que voit un joueur', () => {
  const OPEN = LANGUAGES.filter(language => language.open === true).map(language => language.code);

  beforeEach(() => {
    history.replaceState(null, '', '/');
  });

  test('seules les langues ouvertes sont proposées, dans l’ordre du jeu', () => {
    setDeviceLanguages(['tr-TR']);
    LanguageScreen.open(opener);
    expect(codes()).toEqual(OPEN);
    expect(OPEN).not.toContain('nl');
    // Coréen et japonais sont ouverts depuis la v121, allemand et italien depuis la v122
    expect(OPEN).toEqual(expect.arrayContaining(['de', 'it', 'ja', 'ko']));
  });

  test('une langue fermée réglée sur l’appareil ne compte pas', () => {
    expect(OPEN).not.toContain('nl');
    expect(OPEN).not.toContain('zh');
    expect(deviceLanguages({ languages: ['nl-NL', 'en-US', 'zh-CN'] })).toEqual(['en']);
    setDeviceLanguages(['nl-NL', 'en-US']);
    LanguageScreen.open(opener);
    expect(codes()).toEqual(['en', ...OPEN.filter(code => code !== 'en')]);
  });

  test('une langue ouverte réglée sur l’appareil compte, à sa place dans l’ordre de l’appareil', () => {
    expect(deviceLanguages({ languages: ['ko-KR', 'nl-NL', 'ja-JP'] })).toEqual(['ko', 'ja']);
    setDeviceLanguages(['ko-KR', 'nl-NL', 'ja-JP']);
    LanguageScreen.open(opener);
    expect(codes()).toEqual(['ko', 'ja', ...OPEN.filter(code => !['ko', 'ja'].includes(code))]);
    // Allemand et italien de même, d'où qu'ils viennent (« de-AT », « it-CH »)
    expect(deviceLanguages({ languages: ['it-CH', 'nl-NL', 'de-AT'] })).toEqual(['it', 'de']);
  });

  test('une langue fermée restée dans le stockage se lit comme le français, sans y être récrite', () => {
    expect(OPEN).not.toContain('nl');
    Storage.saveLanguage('nl');
    expect(currentLanguage()).toBe('fr');
    LanguageScreen.open(opener);
    expect(
      options().find(option => option.getAttribute('aria-current') === 'true').dataset.lang
    ).toBe('fr');
    expect(Storage.loadLanguage()).toBe('nl');
  });

  test('une langue ouverte restée dans le stockage est la langue en cours', () => {
    for (const code of ['ko', 'de', 'it']) {
      Storage.saveLanguage(code);
      expect(currentLanguage()).toBe(code);
      LanguageScreen.open(opener);
      expect(
        options().find(option => option.getAttribute('aria-current') === 'true').dataset.lang
      ).toBe(code);
      LanguageScreen.close();
    }
  });
});

describe('bloc « voix à télécharger »', () => {
  test('posé caché sous le titre, avec son texte, son bouton et son avancement ; annoncé une fois', () => {
    const built = jest.fn();
    eventBus.on('language-screen:built', built);
    LanguageScreen.open(opener);
    LanguageScreen.close();
    LanguageScreen.open(opener);
    const block = screen().querySelector('.language-voice-download');
    expect(block.hidden).toBe(true);
    // Entre la barre du titre et la liste : visible sans faire défiler sur un téléphone
    expect(block.previousElementSibling.classList.contains('language-screen-bar')).toBe(true);
    // Traduction absente : le repli français, jamais une clé entre crochets
    expect(block.querySelector('p').textContent).toBe(
      "La voix enregistrée de cette langue n'est pas sur cet appareil."
    );
    const button = block.querySelector('button.voice-download-btn');
    expect(button.type).toBe('button');
    expect(button.textContent).toBe('Télécharger la voix');
    expect(block.querySelector('output.voice-download-progress')).not.toBeNull();
    // Annoncé au reste du jeu, qui le branche (js/voice-download.js), une seule fois
    expect(built).toHaveBeenCalledTimes(1);
    expect(built.mock.calls[0][0].detail.block).toBe(block);
    eventBus.off?.('language-screen:built', built);
  });
});
