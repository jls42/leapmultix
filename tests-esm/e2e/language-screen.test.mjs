/**
 * Tests E2E - Écran « Langue », ouvert par la touche « Langue » de la barre du haut :
 * - téléphone : menu, « Langue », une langue ; l'écran prend toute la place, le jeu change de
 *   langue et s'en souvient au rechargement ;
 * - grand écran, au clavier seul : ouvrir, parcourir, choisir, refermer par Échap ;
 * - arabe : la liste se lit de droite à gauche, chaque nom rangé à droite ;
 * - un joueur : seules les langues ouvertes, et une langue fermée restée dans le stockage se
 *   lit en français.
 * Les trois premiers essaient l'écran avec toutes les langues du dépôt, par la porte d'essai
 * des postes de développement (« ?langues=toutes »).
 * @jest-environment node
 */

import { describe, expect, test } from '@jest/globals';
import { chromeSession } from '../helpers/chrome-session.mjs';
import { chooseLanguage } from '../helpers/game-session.mjs';
import { NO_SEASON } from '../../js/core/seasons.js';
import { GAME_LANGS, OPEN_LANGS } from '../helpers/languages.mjs';

const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { width: 1280, height: 800, deviceScaleFactor: 1 };
const BUTTON = '#slide0 .top-bar .language-btn';
const PANEL = '.language-screen .language-screen-panel';

describe('Écran « Langue » (E2E)', () => {
  const chrome = chromeSession();
  let page;
  let errors;

  /**
   * Le jeu ouvert sur « Qui joue ? », dans la langue de départ du navigateur de test
   * @param {Object} viewport
   * @param {Object} [options]
   * @param {boolean} [options.asPlayer=false] - Sans la porte d'essai : ce que voit un joueur
   * @param {string|null} [options.stored=null] - Langue déjà enregistrée dans le navigateur
   */
  const openGame = async (viewport, { asPlayer = false, stored = null } = {}) => {
    page = await chrome.newPage();
    errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.setViewport(viewport);
    if (stored) {
      await page.evaluateOnNewDocument(language => {
        localStorage.setItem('language', JSON.stringify(language));
      }, stored);
    }
    const door = asPlayer ? '' : '&langues=toutes';
    await page.goto(`${chrome.server.url}?saison=${NO_SEASON}${door}`, chrome.server.gotoOptions);
    await page.waitForSelector('#slide0.active-slide .top-bar:not([data-top-bar-placeholder])');
    return page.evaluate(() => document.documentElement.lang);
  };

  /** L'écran est ouvert et posé : son arrivée (un court glissement) est finie */
  const screenOpen = async () => {
    await page.waitForSelector(PANEL, { visible: true });
    await page.$eval(PANEL, panel =>
      Promise.all(panel.getAnimations().map(animation => animation.finished))
    );
  };

  const screenClosed = () =>
    page.waitForFunction(() => document.querySelector('.language-screen')?.hidden === true);

  test('téléphone : menu, « Langue », une langue ; le jeu change de langue et s’en souvient', async () => {
    const start = await openGame(PHONE);
    await page.tap('#slide0 .burger-menu-btn');
    await page.waitForSelector(BUTTON, { visible: true });
    await page.tap(BUTTON);
    await screenOpen();

    const shown = await page.evaluate(() => {
      const panel = document.querySelector('.language-screen-panel').getBoundingClientRect();
      const options = [...document.querySelectorAll('.language-option')];
      return {
        fullScreen:
          panel.left === 0 &&
          panel.top === 0 &&
          panel.width === innerWidth &&
          panel.height === innerHeight,
        languages: options.length,
        smallTargets: options.filter(option => option.getBoundingClientRect().height < 44).length,
        cutNames: options.filter(option => option.scrollWidth > option.clientWidth + 1).length,
        pageWider: document.documentElement.scrollWidth > innerWidth,
        menuOpen: document.querySelector('.top-bar-nav.is-open') !== null,
        current: options
          .filter(option => option.getAttribute('aria-current') === 'true')
          .map(option => option.dataset.lang),
        focused: document.activeElement?.dataset.lang,
      };
    });
    expect(shown).toEqual({
      fullScreen: true,
      languages: GAME_LANGS.length,
      smallTargets: 0,
      cutNames: 0,
      pageWider: false,
      menuOpen: false,
      current: [start],
      focused: start,
    });

    // La dernière langue de la liste : elle s'atteint en faisant défiler l'écran, pas la page
    const target = GAME_LANGS.at(-1) === start ? GAME_LANGS.at(-2) : GAME_LANGS.at(-1);
    const option = await page.$(`.language-option[data-lang="${target}"]`);
    await option.scrollIntoView();
    await option.tap();
    await page.waitForFunction(expected => document.documentElement.lang === expected, {}, target);
    await screenClosed();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    // Le focus revient au bouton du menu, qui s'est refermé
    expect(
      await page.evaluate(() => document.activeElement?.matches('#slide0 .burger-menu-btn'))
    ).toBe(true);

    // Rechargé, le jeu est resté dans la langue choisie, et la touche la nomme
    await page.reload(chrome.server.gotoOptions);
    await page.waitForSelector('#slide0.active-slide .top-bar:not([data-top-bar-placeholder])');
    expect(
      await page.evaluate(() => ({
        lang: document.documentElement.lang,
        button: document.querySelector('#slide0 .language-btn-value')?.lang,
      }))
    ).toEqual({ lang: target, button: target });
    expect(errors).toEqual([]);
  }, 60000);

  test('grand écran, au clavier seul : ouvrir, parcourir, choisir, puis Échap referme sans quitter l’écran', async () => {
    const start = await openGame(DESKTOP);
    await page.waitForSelector(BUTTON, { visible: true });
    await page.focus(BUTTON);
    await page.keyboard.press('Enter');
    await screenOpen();
    // Une fenêtre posée sur la page, pas un écran entier ; le focus est sur la langue en cours
    const shown = await page.evaluate(() => {
      const panel = document.querySelector('.language-screen-panel').getBoundingClientRect();
      return {
        window: panel.width < innerWidth && panel.height <= innerHeight && panel.top >= 0,
        focused: document.activeElement?.dataset.lang,
      };
    });
    expect(shown).toEqual({ window: true, focused: start });

    await page.keyboard.press('ArrowDown');
    const next = await page.evaluate(() => document.activeElement?.dataset.lang);
    expect(GAME_LANGS).toContain(next);
    expect(next).not.toBe(start);
    await page.keyboard.press('Enter');
    await page.waitForFunction(expected => document.documentElement.lang === expected, {}, next);
    await screenClosed();
    expect(await page.evaluate(sel => document.activeElement?.matches(sel), BUTTON)).toBe(true);
    expect(await page.$eval('#slide0 .language-btn-value', value => value.lang)).toBe(next);

    // Rouvert puis Échap : l'écran se ferme, « Qui joue ? » reste affiché, la langue aussi
    await page.keyboard.press('Enter');
    await screenOpen();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await screenClosed();
    expect(
      await page.evaluate(sel => {
        return {
          screen: document.querySelector('.slide.active-slide')?.id,
          lang: document.documentElement.lang,
          focusBack: document.activeElement?.matches(sel),
        };
      }, BUTTON)
    ).toEqual({ screen: 'slide0', lang: next, focusBack: true });
    expect(errors).toEqual([]);
  }, 60000);

  test('arabe : la liste se lit de droite à gauche, chaque nom rangé du côté droit', async () => {
    await openGame(PHONE);
    await chooseLanguage(page, 'ar');
    await page.tap('#slide0 .burger-menu-btn');
    await page.waitForSelector(BUTTON, { visible: true });
    await page.tap(BUTTON);
    await screenOpen();
    const layout = await page.evaluate(() => {
      const options = [...document.querySelectorAll('.language-option')];
      const back = document.querySelector('.language-screen-back').getBoundingClientRect();
      const title = document.querySelector('.language-screen-title').getBoundingClientRect();
      const current = document.querySelector('.language-option[aria-current="true"]');
      const check = current.querySelector('.language-option-check').getBoundingClientRect();
      const name = current.querySelector('.language-option-native').getBoundingClientRect();
      return {
        dir: document.documentElement.dir,
        // Tous les noms, latins compris, partent du bord droit de leur ligne
        namesOnTheLeft: options.filter(option => {
          const row = option.getBoundingClientRect();
          // Le texte lui-même, pas sa boîte (qui peut occuper toute la ligne)
          const text = document.createRange();
          text.selectNodeContents(option.querySelector('.language-option-native'));
          return row.right - text.getBoundingClientRect().right > 24;
        }).length,
        backRightOfTitle: back.left > title.right - 1,
        checkLeftOfName: check.right < name.left,
        pageWider: document.documentElement.scrollWidth > innerWidth,
      };
    });
    expect(layout).toEqual({
      dir: 'rtl',
      namesOnTheLeft: 0,
      backRightOfTitle: true,
      checkLeftOfName: true,
      pageWider: false,
    });
    expect(errors).toEqual([]);
  }, 60000);

  test('un joueur : seules les langues ouvertes ; une langue fermée déjà enregistrée se lit en français', async () => {
    expect(OPEN_LANGS).not.toContain('de');
    const start = await openGame(PHONE, { asPlayer: true, stored: 'de' });
    expect(start).toBe('fr');
    await page.tap('#slide0 .burger-menu-btn');
    await page.waitForSelector(BUTTON, { visible: true });
    expect(await page.$eval('#slide0 .language-btn-value', value => value.lang)).toBe('fr');
    await page.tap(BUTTON);
    await screenOpen();
    const shown = await page.evaluate(() => ({
      languages: [...document.querySelectorAll('.language-option')].map(o => o.dataset.lang),
      current: document.querySelector('.language-option[aria-current="true"]')?.dataset.lang,
      // Le choix enregistré n'est pas récrit : la langue reviendra à son ouverture
      stored: JSON.parse(localStorage.getItem('language')),
      requested: performance
        .getEntriesByType('resource')
        .map(entry => /translations\/([a-z]{2})\.json/.exec(entry.name)?.[1])
        .filter(Boolean),
    }));
    expect([...shown.languages].sort((a, b) => a.localeCompare(b))).toEqual(
      [...OPEN_LANGS].sort((a, b) => a.localeCompare(b))
    );
    expect(shown.current).toBe('fr');
    expect(shown.stored).toBe('de');
    // Les textes français sont bien chargés, et aucune traduction d'une langue fermée n'est
    // demandée au serveur
    expect(shown.requested).toContain('fr');
    expect(shown.requested.filter(code => !OPEN_LANGS.includes(code))).toEqual([]);
    expect(errors).toEqual([]);
  }, 60000);
});
