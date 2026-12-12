/**
 * Tests E2E - L'appli Android sur le site, dans Chrome (js/components/androidAppOffer.js) :
 * l'annonce s'ouvre au lancement sur Android et sur ordinateur, une seule fois, se ferme au
 * clavier comme à la souris et rend le focus ; le badge Google Play reste ensuite, sans rien
 * déplacer à son arrivée. Sur iPhone, et dans l'appli (simulée par l'objet que l'appli pose
 * dans la page), ni annonce ni badge.
 * Chrome piloté se signale (navigator.webdriver) et l'annonce l'ignore : ces tests se
 * présentent comme un navigateur ordinaire, que l'enfant n'a pas encore touché, à une date
 * fixée pendant l'annonce.
 * @jest-environment node
 */

import { describe, expect, test } from '@jest/globals';
import { chromeSession } from '../helpers/chrome-session.mjs';
import { NO_SEASON } from '../../js/core/seasons.js';
import { APP_VOICE_PLUGIN } from '../../js/core/app-voice.js';

const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { width: 1280, height: 800, deviceScaleFactor: 1 };
const TURNED_PHONE = {
  width: 844,
  height: 390,
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const DIALOG = '.android-announce[role="dialog"]';
/** Pendant l'annonce (elle s'arrête le 1er février 2027 à 0 h) */
const DURING = new Date(2027, 0, 15, 17, 0).getTime();
const AFTER = new Date(2027, 1, 1, 0, 0, 30).getTime();

/**
 * Avant tout script : visiteur neuf (au premier chargement seulement), navigateur ordinaire,
 * horloge décalée au jour voulu (le temps continue de passer), appli simulée au besoin
 */
function prepare({ at, app, voicePlugin }) {
  if (!sessionStorage.getItem('seen')) localStorage.clear();
  sessionStorage.setItem('seen', '1');
  localStorage.setItem('language', 'fr');
  Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
  // Puppeteer évalue tout « avec un geste de l'utilisateur » (attendre un sélecteur compte) :
  // la page se croirait touchée, et l'annonce attendrait le lancement suivant
  Object.defineProperty(Navigator.prototype, 'userActivation', {
    get: () => ({ hasBeenActive: false, isActive: false }),
  });
  const shift = at - Date.now();
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + shift);
      else super(...args);
    }
  };
  if (app) {
    // Ce que l'appli pose avant la page : ses plugins (MainActivity les enregistre tous)
    globalThis.Capacitor = {
      PluginHeaders: [{ name: voicePlugin }, { name: 'LeapMultixSpeech' }],
      Plugins: { [voicePlugin]: { addListener() {} } },
      nativePromise: (plugin, method) =>
        Promise.resolve(method === 'status' ? { state: 'installed', percent: 100 } : {}),
    };
  }
}

describe('Appli Android : annonce et lien permanent (E2E)', () => {
  const chrome = chromeSession();

  /** Une page « Qui joue ? » chargée, et ses erreurs */
  async function open({ ua, viewport, at = DURING, app = false, reducedMotion = false }) {
    const page = await chrome.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', msg => msg.type() === 'error' && errors.push(msg.text()));
    await page.setUserAgent(ua);
    await page.setViewport(viewport);
    if (reducedMotion) {
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    }
    await page.evaluateOnNewDocument(prepare, { at, app, voicePlugin: APP_VOICE_PLUGIN });
    await page.goto(`${chrome.server.url}?saison=${NO_SEASON}`, chrome.server.gotoOptions);
    return { page, errors };
  }

  /** Le démarrage est fini (barre du haut posée, joueurs listés) */
  const started = page =>
    page.waitForFunction(
      () =>
        document.querySelector('#slide0 > .top-bar:not([data-top-bar-placeholder])') &&
        document.getElementById('user-list').textContent.trim() !== '',
      { timeout: 20000 }
    );

  const state = page =>
    page.evaluate(dialog => {
      const visible = el => el.checkVisibility({ checkVisibilityCSS: true });
      return {
        dialog: Boolean(document.querySelector(dialog)),
        focused:
          document.activeElement === document.body
            ? ''
            : (document.activeElement?.textContent.trim() ?? null),
        links: [...document.querySelectorAll('[data-android-app-link]')]
          .filter(block => !block.hidden)
          .map(block => block.closest('section').id),
        badgeShown: [...document.querySelectorAll('#slide0 img[data-play-badge]')].some(
          img => visible(img) && img.complete && img.naturalWidth === 646
        ),
        stored: localStorage.getItem('androidAppAnnounced'),
      };
    }, DIALOG);

  test('Android : l’annonce s’ouvre, Échap la ferme et rend le focus, et elle ne revient pas', async () => {
    const { page, errors } = await open({ ua: ANDROID_UA, viewport: PHONE });
    await page.waitForSelector(DIALOG, { visible: true, timeout: 20000 });
    expect(await state(page)).toMatchObject({
      dialog: true,
      focused: 'Plus tard',
      links: ['slide0', 'slide1', 'slide8'],
      stored: 'true',
    });
    await page.keyboard.press('Escape');
    expect(await state(page)).toMatchObject({ dialog: false, focused: '' });
    // Échap a fermé la fenêtre, sans rien faire d'autre : « Qui joue ? » reste affiché
    expect(await page.$eval('.slide.active-slide', el => el.id)).toBe('slide0');
    // Le badge du pied de « Qui joue ? », dans la langue du jeu
    await page.$eval('#slide0 [data-android-app-link]', el => el.scrollIntoView());
    await page.waitForFunction(
      () => document.querySelector('#slide0 img[data-play-badge]').naturalWidth === 646,
      { timeout: 10000 }
    );
    expect((await state(page)).badgeShown).toBe(true);

    await page.reload(chrome.server.gotoOptions);
    await started(page);
    expect(await state(page)).toMatchObject({ dialog: false, stored: 'true' });
    expect(errors).toEqual([]);
  }, 90000);

  test('à la souris : « Plus tard », puis un toucher à côté ; au clavier : Tab reste dedans', async () => {
    const first = await open({ ua: ANDROID_UA, viewport: PHONE });
    await first.page.waitForSelector(DIALOG, { visible: true, timeout: 20000 });
    await first.page.click(`${DIALOG} .android-announce-actions .btn`);
    expect((await state(first.page)).dialog).toBe(false);

    const second = await open({ ua: DESKTOP_UA, viewport: DESKTOP });
    await second.page.waitForSelector(DIALOG, { visible: true, timeout: 20000 });
    // Tab parcourt la fenêtre (croix, badge, « Plus tard ») et jamais la page, inerte dessous
    const stops = [];
    for (let i = 0; i < 6; i += 1) {
      await second.page.keyboard.press('Tab');
      stops.push(
        await second.page.evaluate(dialog => {
          const active = document.activeElement;
          if (document.getElementById('main-content').contains(active)) return 'page';
          return document.querySelector(dialog).contains(active) ? active.className : 'ailleurs';
        }, DIALOG)
      );
    }
    expect(stops).not.toContain('page');
    expect(stops).toEqual(
      expect.arrayContaining(['android-announce-close', 'play-badge-link', 'btn btn-secondary'])
    );
    // Toucher à côté de la fenêtre (le voile, en haut à gauche)
    await second.page.mouse.click(10, 10);
    expect((await state(second.page)).dialog).toBe(false);
    expect([...first.errors, ...second.errors]).toEqual([]);
  }, 90000);

  test('ordinateur : le code QR de la fiche dans l’annonce, et la croix la ferme', async () => {
    const { page, errors } = await open({ ua: DESKTOP_UA, viewport: DESKTOP });
    await page.waitForSelector(DIALOG, { visible: true, timeout: 20000 });
    expect(await page.$eval(`${DIALOG} .android-app-qr`, el => el.getAttribute('role'))).toBe(
      'img'
    );
    await page.click(`${DIALOG} .android-announce-close`);
    expect(await state(page)).toMatchObject({
      dialog: false,
      links: ['slide0', 'slide1', 'slide8'],
    });
    expect(errors).toEqual([]);
  }, 60000);

  test('mouvement réduit demandé : la fenêtre s’affiche quand même, sans animation', async () => {
    const durations = async reducedMotion => {
      const { page, errors } = await open({ ua: ANDROID_UA, viewport: PHONE, reducedMotion });
      await page.waitForSelector(DIALOG, { visible: true, timeout: 20000 });
      expect(errors).toEqual([]);
      return page.$eval(DIALOG, el =>
        [el, document.querySelector('.android-announce-scrim')].map(node =>
          Number.parseFloat(getComputedStyle(node).animationDuration)
        )
      );
    };
    expect(await durations(false)).toEqual([0.32, 0.32]);
    // Durées ramenées à 0,01 ms (css/themes.css) : la fenêtre est là d'emblée
    for (const seconds of await durations(true)) expect(seconds).toBeLessThan(0.001);
  }, 60000);

  test('après le 31 janvier 2027 : plus d’annonce, le badge reste', async () => {
    const { page, errors } = await open({ ua: ANDROID_UA, viewport: PHONE, at: AFTER });
    await started(page);
    await page.waitForFunction(
      () => !document.querySelector('#slide0 [data-android-app-link]').hidden,
      { timeout: 10000 }
    );
    expect(await state(page)).toMatchObject({ dialog: false, stored: null });
    expect(errors).toEqual([]);
  }, 60000);

  test.each([
    ['iPhone', { ua: IPHONE_UA, app: false }],
    ['l’appli Android (son objet Capacitor)', { ua: ANDROID_UA, app: true }],
  ])(
    '%s : ni annonce ni badge, sur « Qui joue ? » comme dans « À propos »',
    async (_name, how) => {
      const { page, errors } = await open({ ...how, viewport: PHONE });
      await started(page);
      // Le temps que l'annonce se serait ouverte ailleurs
      await new Promise(resolve => setTimeout(resolve, 1500));
      await page.evaluate(async () => (await import('/js/slides.js')).goToSlide(8));
      expect(await state(page)).toMatchObject({ dialog: false, links: [], stored: null });
      expect(
        await page.$$eval('[data-android-app-link]', blocks =>
          blocks.filter(block => block.checkVisibility({ checkVisibilityCSS: true }))
        )
      ).toEqual([]);
      expect(errors).toEqual([]);
    },
    60000
  );

  test('téléphone tourné : la fenêtre tient sans défiler, « Plus tard » en entier', async () => {
    const { page, errors } = await open({ ua: ANDROID_UA, viewport: TURNED_PHONE });
    await page.waitForSelector(DIALOG, { visible: true, timeout: 20000 });
    const fit = await page.$eval(DIALOG, box => {
      const outer = box.getBoundingClientRect();
      const later = document.activeElement.getBoundingClientRect();
      return {
        focused: document.activeElement.textContent.trim(),
        scrolls: box.scrollHeight > box.clientHeight,
        laterInside: later.top >= outer.top && later.bottom <= outer.bottom,
        boxInside: outer.top >= 0 && outer.bottom <= innerHeight,
      };
    });
    expect(fit).toEqual({
      focused: 'Plus tard',
      scrolls: false,
      laterInside: true,
      boxInside: true,
    });
    expect(errors).toEqual([]);
  }, 60000);

  test.each([
    ['téléphone', PHONE],
    ['téléphone tourné', TURNED_PHONE],
    ['ordinateur', DESKTOP],
  ])(
    '%s : le badge arrive sans rien déplacer sur « Qui joue ? »',
    async (_name, viewport) => {
      // Même page avec le badge (Android) et sans (appli) : tout le reste est à la même place
      const layout = async app => {
        const { page } = await open({ ua: ANDROID_UA, viewport, app });
        await started(page);
        await page.waitForFunction(
          expected =>
            !document.querySelector('#slide0 [data-android-app-link]').hidden === expected,
          { timeout: 10000 },
          !app
        );
        return page.evaluate(() => {
          const top = selector =>
            Math.round(document.querySelector(selector).getBoundingClientRect().top);
          return {
            card: top('#slide0 > .content-card'),
            newPlayer: top('#slide0 .new-player'),
            backup: top('#slide0 .players-backup'),
            presentation: top('#slide0 .seo-intro'),
            hero: top('#slide0 .seo-hero'),
          };
        });
      };
      expect(await layout(false)).toEqual(await layout(true));
    },
    90000
  );
});
