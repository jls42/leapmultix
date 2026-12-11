/**
 * L'appli Android sur le site (js/components/androidAppOffer.js) : le lien permanent (badge
 * Google Play) écrit masqué dans index.html, montré sur Android et sur ordinateur, jamais dans
 * l'appli ni sur iPhone ; l'annonce au lancement, une seule fois, qui se ferme d'un geste et
 * rend le focus. Les blocs essayés sont ceux d'index.html, copiés dans une page réduite.
 */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import fs from 'node:fs';

const gameInProgress = jest.fn(() => null);
const isDialogOpen = jest.fn(() => false);

jest.unstable_mockModule('../../js/game-exit.js', () => ({ gameInProgress }));
jest.unstable_mockModule('../../js/accessibility.js', () => ({
  accessibilityManager: { isDialogOpen },
}));

const offer = await import('../../js/components/androidAppOffer.js');
const {
  ANDROID_APP_URL,
  ANNOUNCED_KEY,
  ANDROID,
  BADGE_LANGUAGES,
  COMPUTER,
  badgeSource,
  currentDevice,
} = await import('../../js/core/android-app.js');
const { APP_VOICE_PLUGIN } = await import('../../js/core/app-voice.js');
const { setTranslations, setCurrentLanguage } = await import('../../js/i18n-store.js');
const { eventBus } = await import('../../js/core/eventBus.js');
const { LANGUAGE_CODES } = await import('../../js/core/languages.js');
const { default: Storage } = await import('../../js/core/storage.js');

const PAGE = new DOMParser().parseFromString(fs.readFileSync('index.html', 'utf8'), 'text/html');
const translations = lang =>
  JSON.parse(fs.readFileSync(`assets/translations/${lang}.json`, 'utf8'));

const ANDROID_PHONE =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const OPENING_DAY = new Date(2026, 11, 11, 18, 0);
/** Ce que l'appli Android pose dans la page avant ses scripts (MainActivity, Capacitor) */
const APP_ROOT = {
  navigator: { userAgent: ANDROID_PHONE, maxTouchPoints: 5 },
  Capacitor: {
    PluginHeaders: [{ name: APP_VOICE_PLUGIN }, { name: 'LeapMultixSpeech' }],
    nativePromise: () => Promise.resolve({}),
  },
};

const device = (userAgent, extra = {}) => ({
  inApp: false,
  userAgent,
  maxTouchPoints: 0,
  automated: false,
  ...extra,
});

/** Page réduite : « Qui joue ? » affiché, et les trois blocs du lien tels qu'index.html les écrit */
function mountPage() {
  const blocks = [...PAGE.querySelectorAll('[data-android-app-link]')];
  document.body.innerHTML = `
    <main id="main-content">
      <section id="slide0" class="slide active-slide">
        <button id="opener" type="button">Avant</button>
        <input id="new-user-name" type="text" />
        <div class="card-0"></div>
      </section>
      <section id="slide1" class="slide"><div class="card-1"></div></section>
      <section id="slide8" class="slide"><div class="card-8"></div></section>
    </main>`;
  blocks.forEach((block, index) => {
    const target = document.querySelector(`.card-${['0', '1', '8'].at(index)}`);
    target.appendChild(document.importNode(block, true));
  });
}

const dialog = () => document.querySelector('.android-announce[role="dialog"]');
const visibleBlocks = () =>
  [...document.querySelectorAll('[data-android-app-link]')].filter(block => !block.hidden);
const badges = () => [...document.querySelectorAll('img[data-play-badge]')];
const press = key => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};
const freshStorage = () => ({
  values: new Map(),
  get(key, fallback) {
    return this.values.has(key) ? this.values.get(key) : fallback;
  },
  trySet(key, value) {
    this.values.set(key, value);
    return true;
  },
});

beforeEach(() => {
  setTranslations(translations('fr'));
  setCurrentLanguage('fr');
  mountPage();
  gameInProgress.mockReset().mockReturnValue(null);
  isDialogOpen.mockReset().mockReturnValue(false);
});

afterEach(() => {
  offer.closeAnnouncement();
  document.body.innerHTML = '';
});

describe('Le lien permanent dans index.html', () => {
  const blocks = [...PAGE.querySelectorAll('[data-android-app-link]')];

  test('trois blocs, écrits masqués : rien ne se montre avant que le jeu sache où il est', () => {
    expect(blocks.map(block => block.closest('section')?.id)).toEqual([
      'slide0',
      'slide1',
      'slide8',
    ]);
    expect(blocks.every(block => block.hidden)).toBe(true);
  });

  test('chacun mène à la fiche, dans un nouvel onglet, avec le badge en français', () => {
    for (const block of blocks) {
      const link = block.querySelector('a.play-badge-link');
      expect(link.getAttribute('href')).toBe(ANDROID_APP_URL);
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
      const img = link.querySelector('img[data-play-badge]');
      expect(img.getAttribute('src')).toBe('assets/google-play/badge-fr.png');
      expect([img.getAttribute('width'), img.getAttribute('height')]).toEqual(['646', '250']);
      expect(img.alt).toBe(translations('fr').android_app_badge);
      expect(img.dataset.skipVersion).toBe('true');
    }
  });

  test('« Qui joue ? » : le bloc est le dernier de la carte, son arrivée ne pousse rien', () => {
    const card = PAGE.querySelector('#slide0 > .content-card');
    expect(card.lastElementChild.matches('[data-android-app-link]')).toBe(true);
  });
});

describe('Où le lien se montre', () => {
  test('sur Android : les trois blocs, sans code QR', () => {
    offer.showAppLinks(ANDROID);
    expect(visibleBlocks()).toHaveLength(3);
    expect(document.querySelector('.android-app-qr')).toBeNull();
    expect(badges().map(img => img.alt)).toEqual(Array(3).fill('Disponible sur Google Play'));
  });

  test('sur ordinateur : les trois blocs, et le code QR dans « À propos »', () => {
    offer.showAppLinks(COMPUTER);
    offer.showAppLinks(COMPUTER);
    expect(visibleBlocks()).toHaveLength(3);
    const qr = document.querySelectorAll('.android-app-qr');
    expect(qr).toHaveLength(1);
    expect(qr[0].closest('section').id).toBe('slide8');
    expect(qr[0].getAttribute('role')).toBe('img');
    expect(qr[0].getAttribute('aria-label')).toBe('Code QR de LeapMultix sur Google Play');
  });

  test('nulle part ailleurs (appli, iPhone, iPad) : tout reste masqué', () => {
    offer.showAppLinks(null);
    expect(visibleBlocks()).toEqual([]);
  });

  test('le badge suit la langue du jeu, et l’anglais remplace une langue sans badge', () => {
    offer.initAndroidAppOffer({
      device: device(ANDROID_PHONE),
      now: OPENING_DAY,
      storage: { get: () => true, trySet: () => true },
    });
    setTranslations(translations('ar'));
    setCurrentLanguage('ar');
    eventBus.emit('languageChanged', { lang: 'ar' });
    expect(badges().map(img => img.getAttribute('src'))).toEqual(
      Array(3).fill('assets/google-play/badge-ar.png')
    );
    expect(badges()[0].alt).toBe('احصل عليه من Google Play');
    // Badge arabe : dessin posé au milieu de l'image, agrandi par la feuille de style
    expect(badges()[0].dataset.badgeFrame).toBe('inset');
    setCurrentLanguage('ja');
    eventBus.emit('languageChanged', { lang: 'ja' });
    expect(badges()[0].getAttribute('src')).toBe('assets/google-play/badge-ja.png');
    expect(badges()[0].dataset.badgeFrame).toBe('full');
    expect(badgeSource('xx')).toBe('assets/google-play/badge-en.png');
  });

  test('un badge qui ne vient pas (hors ligne) retire son lien ; la langue suivante le rend', () => {
    offer.initAndroidAppOffer({
      device: device(ANDROID_PHONE),
      now: OPENING_DAY,
      storage: { get: () => true, trySet: () => true },
    });
    const [first] = badges();
    first.dispatchEvent(new Event('error'));
    expect(first.closest('a').hidden).toBe(true);
    // La phrase reste
    expect(first.closest('[data-android-app-link]').hidden).toBe(false);
    eventBus.emit('languageChanged', { lang: 'fr' });
    expect(badges().some(img => img.closest('a').hidden)).toBe(false);
  });

  test('chaque langue du jeu a son badge dans le dépôt', () => {
    expect([...BADGE_LANGUAGES].sort()).toEqual([...LANGUAGE_CODES].sort());
    for (const lang of LANGUAGE_CODES) expect(fs.existsSync(badgeSource(lang))).toBe(true);
  });
});

describe('Le code QR de la fiche', () => {
  test('37 rangées de 37 modules, les trois repères de coin en place (version 5)', () => {
    const rows = offer.QR_ROWS;
    expect(rows).toHaveLength(37);
    expect(rows.every(row => /^[#.]{37}$/.test(row))).toBe(true);
    const finder = ['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######'];
    const corner = (top, left) => rows.slice(top, top + 7).map(row => row.slice(left, left + 7));
    expect(corner(0, 0)).toEqual(finder);
    expect(corner(0, 30)).toEqual(finder);
    expect(corner(30, 0)).toEqual(finder);
  });

  test('le tracé reprend chaque module sombre, décalé de la marge claire', () => {
    expect(offer.qrPath(['#.##', '....'])).toBe('M4 4h1v1h-1zM6 4h2v1h-2z');
    const svg = offer.createQrCode();
    expect(svg.getAttribute('viewBox')).toBe('0 0 45 45');
    const dark = offer.QR_ROWS.join('')
      .split('')
      .filter(cell => cell === '#').length;
    const drawn = [
      ...svg
        .querySelector('path')
        .getAttribute('d')
        .matchAll(/h(\d+)v1/g),
    ];
    expect(drawn.reduce((sum, [, width]) => sum + Number(width), 0)).toBe(dark);
  });
});

describe('L’annonce au lancement', () => {
  test('sur Android : la fenêtre s’ouvre, retenue tout de suite, focus sur « Plus tard »', () => {
    const storage = freshStorage();
    expect(
      offer.initAndroidAppOffer({ device: device(ANDROID_PHONE), now: OPENING_DAY, storage })
    ).toBe(true);
    const box = dialog();
    expect(box.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(box.getAttribute('aria-labelledby')).textContent).toBe(
      'Nouveau : LeapMultix est sur Android !'
    );
    expect(document.getElementById(box.getAttribute('aria-describedby')).textContent).toBe(
      'Joue sur ton téléphone ou ta tablette, même sans Internet.'
    );
    expect(storage.get(ANNOUNCED_KEY, false)).toBe(true);
    expect(document.activeElement.textContent).toBe('Plus tard');
    expect(document.getElementById('main-content').hasAttribute('inert')).toBe(true);
    // Sur Android, le badge s'installe ici : pas de code QR
    expect(box.querySelector('.android-app-qr')).toBeNull();
    expect(box.querySelector('a.play-badge-link').href).toBe(ANDROID_APP_URL);
  });

  test('sur ordinateur : le code QR de la fiche, à scanner avec son téléphone', () => {
    offer.initAndroidAppOffer({
      device: device(WINDOWS),
      now: OPENING_DAY,
      storage: freshStorage(),
    });
    expect(dialog().querySelector('.android-app-qr')).not.toBeNull();
    expect(dialog().dataset.platform).toBe('computer');
  });

  test('une seule fois par navigateur, avec le vrai stockage du jeu', () => {
    const options = { device: device(ANDROID_PHONE), now: OPENING_DAY };
    expect(offer.initAndroidAppOffer(options)).toBe(true);
    offer.closeAnnouncement();
    expect(Storage.get(ANNOUNCED_KEY, false)).toBe(true);
    expect(offer.initAndroidAppOffer(options)).toBe(false);
    expect(dialog()).toBeNull();
  });

  test.each([
    ['la croix', () => document.querySelector('.android-announce-close').click()],
    ['« Plus tard »', () => document.activeElement.click()],
    ['un toucher à côté', () => document.querySelector('.android-announce-scrim').click()],
  ])('se ferme par %s, et le focus revient où il était', (_name, close) => {
    document.getElementById('opener').focus();
    offer.initAndroidAppOffer({
      device: device(ANDROID_PHONE),
      now: OPENING_DAY,
      storage: freshStorage(),
    });
    close();
    expect(dialog()).toBeNull();
    expect(document.getElementById('main-content').hasAttribute('inert')).toBe(false);
    expect(document.activeElement.id).toBe('opener');
  });

  test('Échap la ferme, et rien d’autre : Échap ne ramène pas en plus à « Qui joue ? »', () => {
    const elsewhere = jest.fn();
    document.addEventListener('keydown', elsewhere);
    document.getElementById('opener').focus();
    offer.initAndroidAppOffer({
      device: device(WINDOWS),
      now: OPENING_DAY,
      storage: freshStorage(),
    });
    const event = press('Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(dialog()).toBeNull();
    expect(elsewhere).not.toHaveBeenCalled();
    expect(document.activeElement.id).toBe('opener');
    document.removeEventListener('keydown', elsewhere);
    // Fenêtre fermée : Échap reprend son rôle
    press('Escape');
    expect(elsewhere).not.toHaveBeenCalled();
  });

  test('un toucher commencé avant l’ouverture ne la ferme pas et n’ouvre pas la fiche', () => {
    offer.initAndroidAppOffer({
      device: device(ANDROID_PHONE),
      now: OPENING_DAY,
      storage: freshStorage(),
    });
    // Fin d'un toucher commencé sur la page : clic sans appui dans la fenêtre (detail 1)
    const strayClick = target => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
      target.dispatchEvent(event);
      return event;
    };
    strayClick(document.querySelector('.android-announce-scrim'));
    expect(strayClick(dialog().querySelector('a.play-badge-link')).defaultPrevented).toBe(true);
    strayClick(document.querySelector('.android-announce-close'));
    expect(dialog()).not.toBeNull();
    // Un geste commencé dans la fenêtre compte
    const scrim = document.querySelector('.android-announce-scrim');
    scrim.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    strayClick(scrim);
    expect(dialog()).toBeNull();
  });

  test('le badge ouvre la fiche, puis la fenêtre se ferme', async () => {
    offer.initAndroidAppOffer({
      device: device(ANDROID_PHONE),
      now: OPENING_DAY,
      storage: freshStorage(),
    });
    const link = dialog().querySelector('a.play-badge-link');
    link.addEventListener('click', event => event.preventDefault());
    link.click();
    // Pendant son clic, le lien reste en place : retiré, il ne mènerait nulle part
    expect(dialog()).not.toBeNull();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(dialog()).toBeNull();
  });
});

describe('Quand l’annonce ne s’ouvre pas', () => {
  const tryOpen = (overrides = {}) =>
    offer.initAndroidAppOffer({
      device: device(ANDROID_PHONE),
      now: OPENING_DAY,
      storage: freshStorage(),
      ...overrides,
    });

  test('dans l’appli Android : ni annonce ni lien, l’appli reconnue comme au premier lancement', () => {
    const app = currentDevice(APP_ROOT);
    expect(app.inApp).toBe(true);
    expect(tryOpen({ device: app })).toBe(false);
    expect(dialog()).toBeNull();
    expect(visibleBlocks()).toEqual([]);
  });

  test('sur iPhone et sur iPad : ni annonce ni lien', () => {
    expect(tryOpen({ device: device(IPHONE, { maxTouchPoints: 5 }) })).toBe(false);
    const ipad = device('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', { maxTouchPoints: 5 });
    expect(tryOpen({ device: ipad })).toBe(false);
    expect(dialog()).toBeNull();
    expect(visibleBlocks()).toEqual([]);
  });

  test('après le 31 janvier 2027 : plus d’annonce, le lien reste', () => {
    expect(tryOpen({ now: new Date(2027, 1, 1, 0, 0, 1) })).toBe(false);
    expect(dialog()).toBeNull();
    expect(visibleBlocks()).toHaveLength(3);
  });

  test('déjà montrée dans ce navigateur', () => {
    const storage = freshStorage();
    storage.trySet(ANNOUNCED_KEY, true);
    expect(tryOpen({ storage })).toBe(false);
  });

  test('navigateur piloté par un programme (tests de bout en bout, outils de capture)', () => {
    expect(tryOpen({ device: device(WINDOWS, { automated: true }) })).toBe(false);
  });

  test('pendant une partie, par-dessus une autre fenêtre, ou hors de « Qui joue ? »', () => {
    gameInProgress.mockReturnValueOnce({});
    expect(tryOpen()).toBe(false);
    isDialogOpen.mockReturnValueOnce(true);
    expect(tryOpen()).toBe(false);
    document.getElementById('slide0').classList.remove('active-slide');
    document.getElementById('slide1').classList.add('active-slide');
    expect(tryOpen()).toBe(false);
    expect(dialog()).toBeNull();
  });

  test('l’enfant a déjà touché la page, ou écrit son prénom : ce sera au lancement suivant', () => {
    const storage = freshStorage();
    Object.defineProperty(globalThis.navigator, 'userActivation', {
      value: { hasBeenActive: true },
      configurable: true,
    });
    expect(tryOpen({ storage })).toBe(false);
    delete globalThis.navigator.userActivation;
    document.getElementById('new-user-name').focus();
    expect(tryOpen({ storage })).toBe(false);
    // Rien n'est retenu : elle s'ouvrira au lancement suivant
    expect(storage.get(ANNOUNCED_KEY, false)).toBe(false);
  });

  test('le navigateur refuse de retenir qu’elle a été montrée : elle ne s’ouvre pas', () => {
    expect(tryOpen({ storage: { get: () => false, trySet: () => false } })).toBe(false);
    expect(dialog()).toBeNull();
  });
});
