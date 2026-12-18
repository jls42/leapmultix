/**
 * Tests E2E - Tables jusqu'à 12, sur téléphone : le réglage se trouve dans la fenêtre « Tables »
 * du menu, l'écran affiché derrière elle le suit, et il revient à 10 sans laisser de trace. En
 * division seule, la fenêtre ne propose que la limite. Un enfant qui ne garde que 11 et 12 les
 * retrouve dans les sept jeux d'Arcade : un jeu resté à 10 se voit aussitôt.
 * @jest-environment node
 */

import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import { chromeSession } from '../helpers/chrome-session.mjs';
import { inSequence } from '../../scripts/lib/in-sequence.cjs';
import {
  backToArcadeMenu,
  createUserAndSkipIntro,
  launchArcadeGame,
  pause,
  pressButton,
} from '../helpers/game-session.mjs';

const GAMES = ['invasion', 'multimiam', 'multisnake', 'multipop', 'multigoal', 'multiturbo'];
const MODAL = '.table-settings-modal.visible';
const limit = max => `${MODAL} .table-limit-btn[data-table-limit="${max}"]`;

describe('Tables jusqu’à 12', () => {
  // Un contexte par test : la limite choisie dans un test ne passe pas au suivant
  const chrome = chromeSession(undefined, { isolated: true });
  let page;
  let pageErrors;

  beforeEach(async () => {
    page = await chrome.newPage();
    pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(`${chrome.server.url}?saison=aucune`, chrome.server.gotoOptions);
    await createUserAndSkipIntro(page);
  }, 40000);

  afterEach(() => {
    expect(pageErrors).toEqual([]);
  });

  /** Ouvre le menu ☰ de l'écran affiché, puis la fenêtre des tables */
  async function openTables() {
    await pressButton(page, '.slide.active-slide .burger-menu-btn');
    await pressButton(page, '.slide.active-slide .table-settings-btn');
    await page.waitForSelector(MODAL, { visible: true, timeout: 5000 });
  }

  async function closeTables() {
    await page.keyboard.press('Escape');
    await page.waitForFunction(selector => !document.querySelector(selector), {}, MODAL);
  }

  const tiles = count =>
    page.waitForFunction(
      expected => document.querySelectorAll('.lab-item[data-table]').length === expected,
      { timeout: 5000 },
      count
    );

  const savedPreferences = () =>
    page.evaluate(() => {
      const [profile] = Object.values(JSON.parse(localStorage.getItem('players')));
      return profile.tablePreferences;
    });

  test('au clavier, la liste des tables de la Découverte suit le choix, puis revient', async () => {
    await pressButton(page, '.mode-btn[data-mode="discovery"]');
    await tiles(10);
    const before = await savedPreferences();
    await openTables();
    await page.focus(limit(12));
    await page.keyboard.press('Enter');
    await closeTables();
    await tiles(12);
    expect(await savedPreferences()).toMatchObject({ maxTable: 12 });

    await pressButton(page, '.lab-item[data-table="12"]');
    await page.waitForSelector('.number-line', { visible: true, timeout: 5000 });
    // Déjà ouverte à 10, une table s'allonge elle aussi
    const last = await page.$$eval(
      '.number-line .point-label',
      labels => labels.at(-1).textContent
    );
    expect(last).toBe('144');

    // Revenu à 10 depuis la table de 12, qui n'existe plus : la liste des tables
    await openTables();
    await page.focus(limit(10));
    await page.keyboard.press('Space');
    await closeTables();
    await tiles(10);
    expect(await savedPreferences()).toEqual(before);
  }, 60000);

  test('une table ouverte à 10 gagne ses deux calculs dès que la fenêtre se ferme', async () => {
    const calculations = () =>
      page.$$eval('.multiplication-carousel > *', list => [list.length, list.at(-1).textContent]);
    await pressButton(page, '.mode-btn[data-mode="discovery"]');
    await pressButton(page, '.lab-item[data-table="3"]');
    await page.waitForSelector('.multiplication-carousel', { visible: true, timeout: 5000 });
    expect(await calculations()).toEqual([10, expect.stringContaining('30')]);
    await openTables();
    await pressButton(page, limit(12));
    await closeTables();
    await page.waitForFunction(
      () => document.querySelectorAll('.multiplication-carousel > *').length === 12,
      { timeout: 5000 }
    );
    expect(await calculations()).toEqual([12, expect.stringContaining('36')]);
  }, 60000);

  test('seules 11 et 12 gardées : chaque jeu d’Arcade les pose', async () => {
    await openTables();
    await pressButton(page, limit(12));
    await inSequence([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], table =>
      pressButton(page, `${MODAL} .table-btn[data-table="${table}"]`)
    );
    await closeTables();
    await pressButton(page, '.mode-btn[data-mode="arcade"]');
    await inSequence(GAMES, async game => {
      await launchArcadeGame(page, game);
      const calculation = await page.waitForFunction(
        () => {
          const text = document.querySelector('#game .arcade-question')?.textContent.trim();
          return text?.endsWith('= ?') ? text : false;
        },
        { timeout: 10000 }
      );
      expect([game, await calculation.jsonValue()]).toEqual([
        game,
        expect.stringMatching(/^1[12] × \d+ = \?$/),
      ]);
      await backToArcadeMenu(page);
    });

    // MultiMemory écrit ses calculs sur ses cartes, et dit celle qui se retourne : sur sept
    // cartes (six paires au niveau Moyen), l'une au moins porte un calcul
    await launchArcadeGame(page, 'multimemory');
    await page.focus('#multimemory-canvas');
    await page.evaluate(() => {
      const announcer = document.querySelector('.multimemory-announcer');
      globalThis.heard = [];
      new MutationObserver(() => globalThis.heard.push(announcer.textContent)).observe(announcer, {
        childList: true,
      });
    });
    await inSequence([1, 2, 3, 4, 5, 6, 7], async () => {
      await page.keyboard.press('Enter');
      // Deux cartes différentes restent visibles une seconde avant la suivante
      await pause(1200);
      await page.keyboard.press('ArrowRight');
    });
    const heard = await page.evaluate(() => globalThis.heard);
    const calculations = heard.flatMap(text => text.match(/\d+ × \d+/) ?? []);
    expect(calculations.length).toBeGreaterThan(0);
    expect(calculations.filter(text => !/^1[12] × /.test(text))).toEqual([]);
  }, 120000);

  test('division seule : la limite, sans les tables à retirer ; addition : pas de fenêtre', async () => {
    await pressButton(page, '.operation-btn[data-operator="÷"]');
    await openTables();
    const visible = selector =>
      page.$eval(`${MODAL} ${selector}`, element => element.checkVisibility());
    expect(await visible('.table-limit-btn')).toBe(true);
    expect(await visible('.tables-grid')).toBe(false);
    await closeTables();
    await pressButton(page, '.operation-btn[data-operator="+"]');
    const offered = await page.$$eval('.table-settings-btn', buttons =>
      buttons.some(button => button.style.display !== 'none')
    );
    expect(offered).toBe(false);
  }, 60000);

  test('Chrono : l’ajout à la main va jusqu’à 12 dès que la fenêtre se ferme', async () => {
    await pressButton(page, '.mode-btn[data-mode="chrono"]');
    const options = () => page.$$eval('#chrono-add-a option', list => list.at(-1).value);
    await page.waitForSelector('#chrono-add-a', { visible: true, timeout: 10000 });
    expect(await options()).toBe('10');
    await openTables();
    await pressButton(page, limit(12));
    await closeTables();
    await page.waitForFunction(
      () => document.querySelector('#chrono-add-a option:last-child')?.value === '12',
      { timeout: 5000 }
    );
    await page.select('#chrono-add-a', '12');
    await page.select('#chrono-add-b', '7');
    await pressButton(page, '#chrono-basket-add');
    await page.waitForSelector('.chrono-basket-item', { visible: true, timeout: 5000 });
    const profile = await page.evaluate(
      () => Object.values(JSON.parse(localStorage.getItem('players')))[0]
    );
    // Rangé à part : une version précédente du jeu effacerait 12 × 7 de sa liste
    expect(profile.chronoStats.basket).toEqual([]);
    expect(profile.chronoStatsTo12['×'].basket).toEqual([{ a: 12, b: 7, due: 1 }]);
  }, 60000);
});
