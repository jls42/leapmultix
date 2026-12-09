/**
 * Tests E2E - En arabe (de droite à gauche), un calcul s'écrit de gauche à droite, comme à
 * l'école, même posé morceau par morceau dans une boîte flex ou une grille, que
 * « unicode-bidi » ne range pas :
 * - le bandeau des jeux d'Arcade (« 6 × 2 = » puis la case du « ? »), au téléphone et au bureau ;
 * - l'exemple de la Découverte (un élément par nombre et par signe) et le bilan du Chrono (un
 *   calcul par case de grille), posés avec les vraies feuilles de style ;
 * - le texte dessiné dans un canevas (cartes de MultiMemory : « = 49 »), qui suit le sens de
 *   son élément : au pixel près celui d'un canevas de gauche à droite.
 * Avant la v126, le « ? » passait devant le calcul, ces deux calculs se lisaient à rebours, et
 * une carte affichait « 49 = ».
 * @jest-environment node
 */

import { describe, expect, test } from '@jest/globals';
import { chromeSession } from '../helpers/chrome-session.mjs';
import { createUserAndSkipIntro, pressButton, launchArcadeGame } from '../helpers/game-session.mjs';
import { NO_SEASON } from '../../js/core/seasons.js';

const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { width: 1280, height: 800, deviceScaleFactor: 1 };

describe('Calculs de gauche à droite en arabe (E2E)', () => {
  const chrome = chromeSession();

  async function openInArabic(viewport) {
    const page = await chrome.newPage();
    await page.setViewport(viewport);
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('language', JSON.stringify('ar'));
    });
    await page.goto(`${chrome.server.url}?saison=${NO_SEASON}`, chrome.server.gotoOptions);
    await page.waitForFunction(() => document.documentElement.dir === 'rtl');
    return page;
  }

  test.each([
    ['téléphone', PHONE],
    ['bureau', DESKTOP],
  ])(
    'bandeau d’Arcade (%s) : le calcul, puis la case du « ? » à sa droite',
    async (_label, viewport) => {
      const page = await openInArabic(viewport);
      await createUserAndSkipIntro(page);
      await pressButton(page, '.mode-btn[data-mode="arcade"]');
      await launchArcadeGame(page, 'multipop');
      await page.waitForFunction(
        () => /=\s\?$/.test(document.querySelector('#game .arcade-question')?.textContent ?? ''),
        { timeout: 15000 }
      );
      const banner = await page.$eval('#game .arcade-question', question => {
        const head = document.createRange();
        head.selectNodeContents(question.firstChild);
        const box = question.querySelector('.arcade-answer-box').getBoundingClientRect();
        return { headRight: head.getBoundingClientRect().right, boxLeft: box.left };
      });
      expect(banner.boxLeft).toBeGreaterThanOrEqual(banner.headRight - 1);
    },
    60000
  );

  test('Découverte et bilan du Chrono : le premier nombre à gauche du dernier', async () => {
    const page = await openInArabic(PHONE);
    const order = await page.evaluate(() => {
      // Abscisse gauche du premier et du dernier caractère visible d'un élément
      const edges = element => {
        const texts = [];
        const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) if (walk.currentNode.data.trim()) texts.push(walk.currentNode);
        const range = document.createRange();
        const leftOf = (node, index) => {
          range.setStart(node, index);
          range.setEnd(node, index + 1);
          return range.getBoundingClientRect().left;
        };
        const first = texts[0];
        const last = texts.at(-1);
        const trailing = [...last.data].reverse().join('').search(/\S/);
        return {
          first: leftOf(first, first.data.search(/\S/)),
          last: leftOf(last, last.data.length - 1 - trailing),
        };
      };
      const host = document.createElement('div');
      host.innerHTML = `
        <div class="example-equation"><span class="equation" id="discovery"><span class="eq-number">3</span><span class="eq-operator">+</span><span class="eq-number">4</span><span class="eq-equals">=</span><span class="eq-result">7</span></span></div>
        <ol class="chrono-facts"><li class="chrono-fact is-correct"><span class="chrono-fact-eq" id="chrono">7 × 8 = 56</span><span class="chrono-fact-time">1,2 s</span></li></ol>`;
      document.body.prepend(host);
      return Object.fromEntries(
        ['discovery', 'chrono'].map(id => {
          const { first, last } = edges(document.getElementById(id));
          return [id, first < last];
        })
      );
    });
    expect(order).toEqual({ discovery: true, chrono: true });
  }, 60000);

  test('canevas : un calcul s’y dessine comme dans un canevas de gauche à droite', async () => {
    const page = await openInArabic(PHONE);
    const same = await page.evaluate(() => {
      const pixels = direction => {
        const canvas = document.createElement('canvas');
        canvas.width = 200;
        canvas.height = 60;
        if (direction) canvas.style.direction = direction;
        document.body.appendChild(canvas);
        const ctx = canvas.getContext('2d');
        ctx.font = 'bold 32px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('= 49', 100, 30);
        const data = ctx.getImageData(0, 0, 200, 60).data.join(',');
        canvas.remove();
        return data;
      };
      return {
        asLeftToRight: pixels('') === pixels('ltr'),
        asRightToLeft: pixels('') === pixels('rtl'),
      };
    });
    expect(same).toEqual({ asLeftToRight: true, asRightToLeft: false });
  }, 60000);
});
