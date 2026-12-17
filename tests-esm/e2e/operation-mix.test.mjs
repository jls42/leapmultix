/**
 * Tests E2E - « Mélanger » : allumé à l'accueil avec l'addition et la division, il ne laisse
 * sortir que ces deux opérations dans chaque jeu d'Arcade, et le bouton des tables n'est là
 * que pour la division ; l'Aventure, qui joue une opération à la fois, propose les deux.
 * Sans ×, un jeu qui garderait son opération par défaut se voit aussitôt.
 * @jest-environment node
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from '@jest/globals';
import puppeteer from 'puppeteer';
import { startStaticServer } from '../../tests/utils/static-server.cjs';
import { inSequence } from '../../scripts/lib/in-sequence.cjs';
import {
  backToArcadeMenu,
  createUserAndSkipIntro,
  launchArcadeGame,
  pressButton,
} from '../helpers/game-session.mjs';

// MultiMemory n'a pas de calcul au bandeau : ses paires se vérifient sans navigateur
// (operation-mix-games)
const GAMES = ['invasion', 'multimiam', 'multisnake', 'multipop', 'multigoal', 'multiturbo'];
const MIXED_CALCULATION = /^\d+ [+÷] \d+ = \?$/;

describe('« Mélanger » : addition et division', () => {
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
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(`${server.url}?saison=aucune`, server.gotoOptions);
    await createUserAndSkipIntro(page);
    await pressButton(page, '.operation-btn[data-operator="÷"]');
    await pressButton(page, '.operation-mix-switch');
    await pressButton(page, '.operation-btn[data-operator="+"]');
  }, 40000);

  afterEach(async () => {
    expect(pageErrors).toEqual([]);
    await page.browserContext().close();
  });

  /** Calcul posé au bandeau du jeu affiché */
  async function bannerCalculation() {
    const handle = await page.waitForFunction(
      () => {
        const text = document.querySelector('#game .arcade-question')?.textContent.trim();
        return text?.endsWith('= ?') ? text : false;
      },
      { timeout: 10000 }
    );
    return handle.jsonValue();
  }

  test('chaque jeu d’Arcade ne pose que des additions et des divisions', async () => {
    await pressButton(page, '.mode-btn[data-mode="arcade"]');
    await inSequence(GAMES, async game => {
      await launchArcadeGame(page, game);
      expect([game, await bannerCalculation()]).toEqual([
        game,
        expect.stringMatching(MIXED_CALCULATION),
      ]);
      await backToArcadeMenu(page);
    });
  }, 90000);

  test('les deux touches sont cochées, et les tables ne se règlent pas sans × ni ÷', async () => {
    const readState = () =>
      page.evaluate(() => ({
        pressed: [...document.querySelectorAll('.operation-btn[aria-pressed="true"]')].map(
          button => button.dataset.operator
        ),
        tables: [...document.querySelectorAll('.table-settings-btn')].some(
          button => button.style.display !== 'none'
        ),
      }));
    expect(await readState()).toEqual({ pressed: ['+', '÷'], tables: true });
    await pressButton(page, '.operation-btn[data-operator="÷"]');
    expect(await readState()).toEqual({ pressed: ['+'], tables: false });
  });

  test('l’Aventure propose ses deux histoires et passe de l’une à l’autre', async () => {
    await pressButton(page, '.mode-btn[data-mode="adventure"]');
    await page.waitForSelector('.operation-tab.active[data-operator="÷"]', { visible: true });
    const title = () => page.$eval('#game h1', heading => heading.textContent);
    const division = await title();
    await pressButton(page, '.operation-tab[data-operator="+"]');
    await page.waitForSelector('.operation-tab.active[data-operator="+"]', { visible: true });
    expect(await title()).not.toBe(division);
    expect(await page.$$('.operation-tabs')).toHaveLength(1);
    expect(await page.evaluate(() => document.activeElement?.dataset.operator)).toBe('+');
  });
});
