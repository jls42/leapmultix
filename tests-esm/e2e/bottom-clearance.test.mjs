/**
 * Tests E2E - Les boutons que le jeu amène à l'écran ne se posent jamais sous ceux d'Android.
 * Signalé en décembre 2026 : après une erreur, « Continuer » se calait contre le bord du bas,
 * sous la barre de navigation (48 px), et l'enfant ouvrait la liste des applis. La barre est
 * émulée par Chrome (zone sûre du bas), comme dans la WebView de l'appli ou Chrome bord à bord.
 * @jest-environment node
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from '@jest/globals';
import puppeteer from 'puppeteer';
import { startStaticServer } from '../../tests/utils/static-server.cjs';
import { createUserAndSkipIntro, pause, pressButton } from '../helpers/game-session.mjs';

const ANDROID_BAR = 48;
/** Place laissée au-dessus de la barre : un doigt d'enfant qui vise le bouton ne la touche pas */
const BREATHING = 16;

describe('Boutons amenés à l’écran, au-dessus de ceux d’Android', () => {
  let server;
  let browser;
  let page;
  let pageErrors;

  beforeAll(async () => {
    server = await startStaticServer();
    browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  }, 30000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    const context = await browser.createBrowserContext();
    page = await context.newPage();
    pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    // Le plus petit téléphone courant : la page défile dès que l'explication s'affiche
    await page.setViewport({ width: 360, height: 640, isMobile: true, hasTouch: true });
    const cdp = await page.createCDPSession();
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { bottom: ANDROID_BAR, bottomMax: ANDROID_BAR },
    });
    await page.goto(`${server.url}?saison=aucune`, server.gotoOptions);
    await createUserAndSkipIntro(page);
  }, 40000);

  afterEach(async () => {
    expect(pageErrors).toEqual([]);
    await page.browserContext().close();
  });

  /** Espace entre le bas du bouton et le haut de la barre d'Android, une fois le défilement fini */
  const clearance = async selector => {
    await pause(800);
    return page.$eval(
      selector,
      (button, bar) => window.innerHeight - bar - button.getBoundingClientRect().bottom,
      ANDROID_BAR
    );
  };

  test.each(['quiz', 'adventure'])(
    '%s : « Continuer » après une erreur',
    async mode => {
      await pressButton(page, `.mode-btn[data-mode="${mode}"]`);
      if (mode === 'adventure') await pressButton(page, '.level-card');
      // Des réponses au hasard jusqu'à une erreur : une bonne réponse passe seule à la suivante
      const continueButton = '.game-continue:not([hidden]) .btn';
      const answerUntilWrong = async attempt => {
        const next = await page.waitForSelector(
          `#game .option:not([disabled]), ${continueButton}`,
          {
            visible: true,
            timeout: 5000,
          }
        );
        if ((await next.evaluate(element => element.matches('.btn'))) || attempt > 12) return;
        await page.$$eval('#game .option:not([disabled])', options => options.at(-1).click());
        await pause(1200);
        await answerUntilWrong(attempt + 1);
      };
      await answerUntilWrong(0);
      expect(await clearance(continueButton)).toBeGreaterThanOrEqual(BREATHING);
    },
    40000
  );

  test('Arcade : « Jouer » d’une tuile qui s’ouvre', async () => {
    await pressButton(page, '.mode-btn[data-mode="arcade"]');
    // Une tuile du milieu : sous la dernière, la page s'arrête avant
    const card = '.arcade-game-card[data-game="multipop"]';
    await pressButton(page, `${card} .arcade-game-toggle`);
    expect(await clearance(`${card} .play-arcade-btn`)).toBeGreaterThanOrEqual(BREATHING);
  }, 40000);
});
