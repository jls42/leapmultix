/**
 * Tests E2E - Illustrations du tableau de bord et de l'Aventure : les logos des 9 rangées du
 * tableau de bord et les cadeaux de l'Aventure viennent en WebP, au moins aussi grands qu'à
 * l'écran × la densité (ordinateur de densité 2, téléphone de densité 3), jamais en PNG de
 * 1024 px ; sans variantes (développement, CI), chaque image passe à son PNG et s'affiche.
 * Avant : PNG de 1,5 à 2,3 Mo, 17,5 Mo pour le tableau de bord, 6,2 Mo pour un niveau
 * d'Aventure.
 * Les têtes des avatars aussi (js/avatar-heads.js), de « Qui joue ? » à l'écran d'échec de
 * l'Aventure : avant, le PNG de 128 px partout (0,44 à 0,89 de la netteté voulue).
 * Hors fête (?saison=aucune), quel que soit le jour ; un test force Halloween pour les têtes
 * et les logos des modes costumés (js/core/seasons.js).
 * @jest-environment node
 */

import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { answerGameDialog, pause } from '../helpers/game-session.mjs';
import { chromeSession } from '../helpers/chrome-session.mjs';
import { NO_SEASON, SEASONS } from '../../js/core/seasons.js';

const ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..');
// Sans les variantes du générateur actuel (CI : npm run assets:generate ne tourne qu'au
// déploiement), seul le repli sur les PNG se vérifie
const GENERATED = fs.existsSync(
  path.join(ROOT, 'assets/generated-images/arcade/cadeau_ouvert-512.webp')
);
const describeGenerated = GENERATED ? describe : describe.skip;
const ANDROID_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36';
const SCREENS = [
  ['ordinateur, densité 2', { width: 1440, height: 900, deviceScaleFactor: 2 }],
  [
    'téléphone, densité 3',
    { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  ],
];
const DASHBOARD_LOGOS = '#slide7 img.score-logo';

/**
 * Zoé, joueuse de tous les modes (tests-esm/helpers/legacy-profiles.mjs, instantané de
 * localStorage d'une version publiée) : son tableau de bord montre toutes les rangées
 */
function zoeSnapshot() {
  const run = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import { legacySnapshot } from './tests-esm/helpers/legacy-profiles.mjs';" +
        'process.stdout.write(JSON.stringify(legacySnapshot()));',
    ],
    { cwd: ROOT, encoding: 'utf8' }
  );
  return JSON.parse(run.stdout);
}

/** Bouton de l'écran affiché (chaque écran a sa barre du haut) */
async function pressShown(page, selector) {
  await page.waitForFunction(
    sel =>
      [...document.querySelectorAll(sel)].some(
        el => el.closest('.slide') && getComputedStyle(el.closest('.slide')).display !== 'none'
      ),
    { timeout: 10000 },
    selector
  );
  await page.evaluate(sel => {
    const shown = [...document.querySelectorAll(sel)].find(
      el => getComputedStyle(el.closest('.slide')).display !== 'none'
    );
    shown.click();
  }, selector);
}

/** Les images d'un sélecteur : adresse, largeur servie, pixels qu'elles occupent à l'écran */
function shownImages(page, selector) {
  return page.evaluate(sel => {
    const ratio = Math.min(3, devicePixelRatio);
    return [...document.querySelectorAll(sel)].map(img => {
      const src = new URL(img.currentSrc).pathname;
      // naturalWidth d'une image de srcset est ramenée à la densité : la largeur est celle
      // de la variante choisie, lue dans son adresse
      const variant = /-(\d+)\.webp$/.exec(src);
      return {
        src,
        served: variant ? Number(variant[1]) : img.naturalWidth,
        needed: Math.round(img.getBoundingClientRect().width * ratio),
        loaded: img.complete && img.naturalWidth > 0,
      };
    });
  }, selector);
}

/** Moins de pixels servis qu'à l'écran (2 % d'arrondi admis) */
const isBlurry = image => image.served < image.needed * 0.98;

/** Têtes de « Qui joue ? » : tuiles des joueurs et formulaire « Nouveau joueur » */
const SLIDE0_HEADS = '#slide0 .user-tile-face, #slide0 .creation-avatar-selector img';
/** Personnalisation : avatar actuel, avatars du joueur et boutique */
const SLIDE6_HEADS = '#current-avatar-img, #slide6 .avatar-btn img';
const HEAD_VARIANT = /^\/assets\/generated-images\/arcade\/[a-z]+_head_avatar-\d+\.webp$/;
/** Variante WebP d'une tête costumée pour une fête */
const seasonHeadVariant = id =>
  new RegExp(`^/assets/generated-images/arcade/[a-z]+_${id}_head_avatar-\\d+\\.webp$`);
const HEAD_PNG = /^\/assets\/images\/arcade\/[a-z]+_head_avatar_128x128\.png$/;
/** Logos des cartes de modes de l'accueil, et la variante costumée d'un logo (js/logos.js) */
const HOME_MODE_LOGOS = '.mode-btn[data-mode] .mode-icon img';
const seasonLogo = id =>
  new RegExp(`^/assets/generated-images/arcade/logo_[a-z_]+_${id}-\\d+\\.webp$`);
/** Variante d'un logo classique (« logo_mode_defi-128.webp », « logo_multisnake-256.webp ») */
const CLASSIC_LOGO = /^\/assets\/generated-images\/arcade\/logo_(?:mode_)?[a-z]+-\d+\.webp$/;
/**
 * Logos attendus pendant une fête : costumés si elle costume les logos, classiques sinon
 * (une fête dont les logos restent à dessiner)
 */
const festiveLogo = id =>
  SEASONS.find(season => season.id === id).costumes.includes('logos')
    ? seasonLogo(id)
    : CLASSIC_LOGO;

/**
 * Ce qui ne va pas dans des têtes : pas la variante attendue, pas chargée, floue
 * @param {Array<Object>} heads - shownImages
 * @param {RegExp} [expected] - Adresse attendue (variante WebP, ou PNG sans variantes)
 */
function headProblems(heads, expected = HEAD_VARIANT) {
  return {
    count: heads.length > 0,
    unexpected: heads.filter(img => !expected.test(img.src)),
    broken: heads.filter(img => !img.loaded),
    blurry: expected === HEAD_PNG ? [] : heads.filter(isBlurry),
  };
}
const HEADS_OK = { count: true, unexpected: [], broken: [], blurry: [] };

/** Avatar que montrent des têtes, lu dans l'adresse affichée (currentSrc), costumé ou non */
const COSTUMED_HEAD = new RegExp(
  `/([a-z]+)(?:_(?:${SEASONS.map(season => season.id).join('|')}))?_head_avatar`
);
const avatarsOf = heads => heads.map(img => COSTUMED_HEAD.exec(img.src)?.[1]);

/** Têtes qui suivent l'avatar porté : mascotte, avatar actuel, tuile de Zoé */
const WORN_HEADS = '#hero-mascot-img, #current-avatar-img, [data-player="Zoé"] .user-tile-face';

describe('Illustrations du tableau de bord et de l’Aventure (E2E)', () => {
  const chrome = chromeSession();
  let page;
  const snapshot = zoeSnapshot();

  /**
   * Le jeu ouvert pour Zoé
   * @param {Object} viewport
   * @param {{withoutVariants?: boolean}} [options] - aucune variante servie, dès la première
   *   page (comme avant npm run assets:generate) : rien ne vient d'une image déjà chargée
   */
  async function openAsZoe(viewport, options) {
    await openGame(viewport, options);
    await chooseZoe();
  }

  /**
   * « Qui joue ? » affiché avec les joueurs de l'instantané, avant tout choix
   * @param {Object} viewport
   * @param {{withoutVariants?: boolean, season?: string}} [options] - season : fête forcée
   *   (?saison=), aucune par défaut
   */
  async function openGame(viewport, { withoutVariants = false, season = NO_SEASON } = {}) {
    page = await chrome.newPage();
    await page.setBypassServiceWorker(true);
    if (viewport.isMobile) await page.setUserAgent(ANDROID_USER_AGENT);
    await page.setViewport(viewport);
    if (withoutVariants) {
      await page.setRequestInterception(true);
      page.on('request', request => {
        if (request.url().includes('/assets/generated-images/')) {
          request.respond({ status: 404, contentType: 'text/plain', body: 'absent' });
        } else {
          request.continue();
        }
      });
    }
    await page.goto(`${chrome.server.url}?saison=${season}`, chrome.server.gotoOptions);
    await page.evaluate(entries => {
      localStorage.clear();
      for (const [key, value] of Object.entries(entries)) {
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      }
    }, snapshot);
    await page.reload(chrome.server.gotoOptions);
    await page.waitForSelector('.user-container .user-tile', { visible: true, timeout: 10000 });
  }

  async function chooseZoe() {
    await page.evaluate(() =>
      [...document.querySelectorAll('.user-container .user-tile')]
        .find(tile => tile.textContent.includes('Zoé'))
        .click()
    );
    await page.waitForSelector('.mode-btn[data-mode="quiz"]', { visible: true, timeout: 10000 });
  }

  /** Les images d'un sélecteur, une fois toutes chargées ou en échec */
  async function settledImages(selector) {
    await page.waitForFunction(
      sel => {
        const images = [...document.querySelectorAll(sel)];
        return images.length > 0 && images.every(img => img.complete);
      },
      { timeout: 15000 },
      selector
    );
    // Un repli vers le PNG relance le chargement : le laisser aboutir
    await pause(300);
    await page.waitForFunction(
      sel => [...document.querySelectorAll(sel)].every(img => img.complete),
      { timeout: 15000 },
      selector
    );
    return shownImages(page, selector);
  }

  /** Personnalisation ouverte (avatar actuel, grille, boutique) */
  async function openPersonalization() {
    await pressShown(page, '.top-bar .personalization-btn');
    await page.waitForFunction(
      () => getComputedStyle(document.getElementById('slide6')).display !== 'none',
      { timeout: 10000 }
    );
  }

  /** Réponses fausses jusqu'à l'écran d'échec du niveau */
  async function loseLevel() {
    for (let turn = 0; turn < 12; turn++) {
      if (await page.$('.adventure-results')) break;
      const question = await page.$eval('#adventure-question', el => el.textContent);
      const [, a, b] = /(\d+)\s*×\s*(\d+)/.exec(question) ?? [];
      const wrong = await page.$$eval(
        '#adventure-options .option[data-value]',
        (options, right) => options.map(o => o.dataset.value).find(v => v !== String(right)),
        a * b
      );
      if (wrong)
        await page.$eval(`#adventure-options .option[data-value="${wrong}"]`, o => o.click());
      await pause(400);
      const next = await page.$('#adventure-continue-btn');
      if (next && (await next.evaluate(el => el.getClientRects().length > 0))) {
        await next.evaluate(el => el.click());
      }
      await nextScreen(question);
    }
    await page.waitForSelector('.adventure-results .results-avatar', { timeout: 15000 });
  }

  /** Tableau de bord ouvert, chaque rangée passée à l'écran (logos chargés à l'approche) */
  async function openDashboard() {
    await pressShown(page, '.top-bar .dashboard-btn');
    await page.waitForFunction(
      selector => document.querySelectorAll(selector).length === 12,
      { timeout: 10000 },
      DASHBOARD_LOGOS
    );
    for (let index = 0; index < 9; index++) {
      await page.evaluate(
        (selector, n) => document.querySelectorAll(selector)[n].scrollIntoView({ block: 'center' }),
        DASHBOARD_LOGOS,
        index
      );
      await pause(100);
    }
    await page.waitForFunction(
      selector =>
        [...document.querySelectorAll(selector)].every(img => img.complete && img.naturalWidth),
      { timeout: 15000 },
      DASHBOARD_LOGOS
    );
    return shownImages(page, DASHBOARD_LOGOS);
  }

  async function startFirstAdventureLevel() {
    await pressShown(page, '.mode-btn[data-mode="adventure"]');
    await page.waitForSelector('.level-card[data-level="1"]', { visible: true, timeout: 10000 });
    await page.$eval('.level-card[data-level="1"]', card => card.click());
    await page.waitForSelector('#adventure-options .option', { visible: true, timeout: 10000 });
    await page.waitForFunction(() => document.querySelector('#adventure-treasure img')?.complete, {
      timeout: 10000,
    });
  }

  /** Réponse juste à la question affichée, lue à l'écran (« a × b = ? ») */
  async function answerShownQuestion() {
    const question = await page.$eval('#adventure-question', el => el.textContent);
    const [, a, b] = /(\d+)\s*×\s*(\d+)/.exec(question) ?? [];
    const option = a ? await page.$(`#adventure-options .option[data-value="${a * b}"]`) : null;
    if (option) await option.evaluate(button => button.click());
    return question;
  }

  /** La question suivante, ou l'écran de fin */
  function nextScreen(previous) {
    return page
      .waitForFunction(
        question =>
          document.querySelector('.results-treasure') ||
          document.querySelector('#adventure-question')?.textContent !== question,
        { timeout: 8000 },
        previous
      )
      .catch(() => null);
  }

  /** Les dix questions du niveau, chacune juste, jusqu'au trésor de l'écran de fin */
  async function winLevel() {
    for (let turn = 0; turn < 20; turn++) {
      if (await page.$('.results-treasure')) break;
      await nextScreen(await answerShownQuestion());
    }
    await page.waitForFunction(
      () => {
        const img = document.querySelector('.results-treasure');
        return img?.complete && img.naturalWidth > 0;
      },
      { timeout: 15000 }
    );
  }

  /**
   * Pendant une fête : logos des six modes de l'accueil, puis des douze rangées du tableau de
   * bord (cinq modes, sept jeux d'Arcade), tous de la variante attendue et nets
   * @param {RegExp} logo - Variante attendue (festiveLogo)
   */
  async function expectFestiveLogos(logo) {
    const homeLogos = await settledImages(HOME_MODE_LOGOS);
    expect(homeLogos).toHaveLength(6);
    expect(homeLogos.filter(img => !img.loaded || isBlurry(img) || !logo.test(img.src))).toEqual(
      []
    );
    const dashboard = await openDashboard();
    expect(dashboard.filter(img => !logo.test(img.src))).toEqual([]);
    expect(dashboard).toHaveLength(12);
  }

  /**
   * Thèmes affichés de la Personnalisation (display, pas l'attribut hidden seul) : ceux de la
   * clarté en cours, quatre ordinaires et un de la fête, aucun des autres fêtes
   * @param {string} season
   */
  async function expectSeasonThemesShown(season) {
    const shown = await page.$$eval('.color-theme-btn', buttons =>
      buttons
        .filter(button => getComputedStyle(button).display !== 'none')
        .map(button => button.dataset.colorTheme)
    );
    const otherSeason = SEASONS.filter(({ id }) => id !== season).flatMap(({ themes }) =>
      Object.values(themes)
    );
    expect(shown).toHaveLength(5);
    expect(shown.filter(theme => otherSeason.includes(theme))).toEqual([]);
  }

  /**
   * Un thème ordinaire retire la fête : les têtes de la Personnalisation et les logos de
   * l'accueil reprennent leur dessin classique
   * @param {string} season
   */
  async function expectClassicAfterOrdinaryTheme(season) {
    await page.$eval('.color-theme-btn[data-color-theme="default"]', button => button.click());
    await page.waitForFunction(
      (selector, id) =>
        [...document.querySelectorAll(selector)].every(img => !img.currentSrc.includes(`_${id}`)),
      { timeout: 10000 },
      SLIDE6_HEADS,
      season
    );
    expect(headProblems(await settledImages(SLIDE6_HEADS))).toEqual(HEADS_OK);
    const logoSources = await page.$$eval(HOME_MODE_LOGOS, imgs =>
      imgs.map(img => img.getAttribute('src'))
    );
    expect(logoSources.filter(src => src.includes(`_${season}`))).toEqual([]);
  }

  describeGenerated('En WebP, aussi nettes qu’à l’écran', () => {
    test.each(SCREENS)(
      '%s : les 12 logos du tableau de bord',
      async (_name, viewport) => {
        await openAsZoe(viewport);
        const logos = await openDashboard();
        expect(logos).toHaveLength(12);
        const notWebp = logos.filter(img => !img.src.startsWith('/assets/generated-images/'));
        expect({
          notWebp,
          broken: logos.filter(img => !img.loaded),
          blurry: logos.filter(isBlurry),
        }).toEqual({ notWebp: [], broken: [], blurry: [] });
      },
      60000
    );

    test.each(SCREENS)(
      '%s : le cadeau de la scène, puis le trésor de l’écran de fin',
      async (_name, viewport) => {
        await openAsZoe(viewport);
        await startFirstAdventureLevel();
        const [closed] = await shownImages(page, '#adventure-treasure img');
        expect(closed.src).toMatch(/^\/assets\/generated-images\/arcade\/cadeau_ferme-\d+\.webp$/);
        expect({ loaded: closed.loaded, blurry: isBlurry(closed) }).toEqual({
          loaded: true,
          blurry: false,
        });
        await winLevel();
        const [treasure] = await shownImages(page, '.results-treasure');
        expect(treasure.src).toMatch(
          /^\/assets\/generated-images\/arcade\/cadeau_ouvert-\d+\.webp$/
        );
        expect({ loaded: treasure.loaded, blurry: isBlurry(treasure) }).toEqual({
          loaded: true,
          blurry: false,
        });
      },
      90000
    );
  });

  describeGenerated('Têtes des avatars en WebP, aussi nettes qu’à l’écran', () => {
    test.each(SCREENS)(
      '%s : « Qui joue ? », accueil et Personnalisation',
      async (_name, viewport) => {
        await openGame(viewport);
        const slide0 = await settledImages(SLIDE0_HEADS);
        // Trois tuiles (Zoé, Léa, Tom) et les cinq avatars du formulaire
        expect(slide0).toHaveLength(8);
        expect(headProblems(slide0)).toEqual(HEADS_OK);
        await chooseZoe();
        const mascot = await settledImages('#hero-mascot-img');
        expect({ problems: headProblems(mascot), avatars: avatarsOf(mascot) }).toEqual({
          problems: HEADS_OK,
          avatars: ['panda'],
        });
        await openPersonalization();
        const slide6 = await settledImages(SLIDE6_HEADS);
        // Avatar actuel, puis les cinq avatars : ceux de Zoé et ceux de la boutique
        expect(slide6).toHaveLength(6);
        expect(headProblems(slide6)).toEqual(HEADS_OK);
        expect(avatarsOf(slide6)).toEqual([
          'panda',
          'fox',
          'panda',
          'unicorn',
          'dragon',
          'astronaut',
        ]);
      },
      60000
    );

    test.each(SCREENS)(
      '%s : acheter puis choisir un avatar change toutes les têtes qui le montrent',
      async (_name, viewport) => {
        await openAsZoe(viewport);
        await openPersonalization();
        await page.$eval('#avatar-shop [data-avatar="dragon"]', button => button.click());
        await answerGameDialog(page, true);
        // L'avatar acheté est porté aussitôt : mascotte, avatar actuel, tuile de « Qui joue ? »
        expect(avatarsOf(await settledImages(WORN_HEADS))).toEqual(['dragon', 'dragon', 'dragon']);
        await page.$eval('#slide6 .avatar-radio[value="fox"]', radio => radio.click());
        const worn = await settledImages(WORN_HEADS);
        expect({ problems: headProblems(worn), avatars: avatarsOf(worn) }).toEqual({
          problems: HEADS_OK,
          avatars: ['fox', 'fox', 'fox'],
        });
      },
      60000
    );

    test.each(SCREENS)(
      '%s : tableau de bord, carte de l’Aventure et écran d’échec',
      async (_name, viewport) => {
        await openAsZoe(viewport);
        await pressShown(page, '.top-bar .dashboard-btn');
        const dashboard = await settledImages('#dashboard-avatar img');
        expect([headProblems(dashboard), avatarsOf(dashboard)]).toEqual([HEADS_OK, ['panda']]);
        await pressShown(page, '.home-btn');
        await pressShown(page, '.mode-btn[data-mode="adventure"]');
        await page.waitForSelector('.level-card[data-level="1"]', {
          visible: true,
          timeout: 10000,
        });
        const map = await settledImages('#adventure-avatar img');
        expect([headProblems(map), avatarsOf(map)]).toEqual([HEADS_OK, ['panda']]);
        await page.$eval('.level-card[data-level="1"]', card => card.click());
        await page.waitForSelector('#adventure-options .option', { visible: true, timeout: 10000 });
        // Le personnage de la scène : sa source haute définition (catalogue des images d'Arcade)
        const [character] = await settledImages('#adventure-character img');
        expect(character.src).toMatch(/^\/assets\/generated-images\/arcade\/panda-\d+\.webp$/);
        expect({ loaded: character.loaded, blurry: isBlurry(character) }).toEqual({
          loaded: true,
          blurry: false,
        });
        await loseLevel();
        const results = await settledImages('.results-avatar');
        expect([headProblems(results), avatarsOf(results)]).toEqual([HEADS_OK, ['panda']]);
      },
      90000
    );

    test.each(SEASONS.map(season => season.id))(
      'pendant la fête %s : têtes et logos costumés nets, classiques dès un thème ordinaire',
      async season => {
        const headVariant = seasonHeadVariant(season);
        await openGame(SCREENS[0][1], { season });
        const slide0 = await settledImages(SLIDE0_HEADS);
        expect(slide0).toHaveLength(8);
        expect(headProblems(slide0, headVariant)).toEqual(HEADS_OK);
        await chooseZoe();
        await expectFestiveLogos(festiveLogo(season));
        await openPersonalization();
        await expectSeasonThemesShown(season);
        const costumed = await settledImages(SLIDE6_HEADS);
        expect({
          problems: headProblems(costumed, headVariant),
          avatars: avatarsOf(costumed),
        }).toEqual({
          problems: HEADS_OK,
          avatars: ['panda', 'fox', 'panda', 'unicorn', 'dragon', 'astronaut'],
        });
        await expectClassicAfterOrdinaryTheme(season);
      },
      90000
    );
  });

  test('sans variantes (développement, CI) : chaque image passe à son PNG et s’affiche', async () => {
    await openGame({ width: 1280, height: 800, deviceScaleFactor: 1 }, { withoutVariants: true });
    expect(headProblems(await settledImages(SLIDE0_HEADS), HEAD_PNG)).toEqual(HEADS_OK);
    await chooseZoe();
    expect(headProblems(await settledImages('#hero-mascot-img'), HEAD_PNG)).toEqual(HEADS_OK);
    await openPersonalization();
    expect(headProblems(await settledImages(SLIDE6_HEADS), HEAD_PNG)).toEqual(HEADS_OK);
    const logos = await openDashboard();
    expect(logos.filter(img => !img.loaded || !img.src.endsWith('.png'))).toEqual([]);
    expect(headProblems(await settledImages('#dashboard-avatar img'), HEAD_PNG)).toEqual(HEADS_OK);
    await pressShown(page, '.home-btn');
    await startFirstAdventureLevel();
    const [closed] = await shownImages(page, '#adventure-treasure img');
    expect(closed).toMatchObject({ src: '/assets/images/arcade/cadeau_ferme.png', loaded: true });
    const [character] = await settledImages('#adventure-character img');
    expect(character).toMatchObject({
      src: '/assets/images/arcade/panda_right_128x128.png',
      loaded: true,
    });
  }, 90000);
});
