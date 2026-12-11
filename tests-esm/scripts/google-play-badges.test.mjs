/**
 * @jest-environment node
 *
 * Badges « Disponible sur Google Play » (assets/google-play/) : les images officielles de
 * Google, telles quelles. Leur dessin n'occupe pas la même part de l'image selon la langue ;
 * la feuille de style (css/home.css) en tient compte pour que chacun ait la même hauteur
 * visible, au moins 28 px, et l'espace libre d'un quart de cette hauteur que demande Google.
 * Ce test mesure le dessin dans chaque fichier et le rapproche des nombres de la feuille.
 */
import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { BADGE_LANGUAGES, INSET_BADGES, badgeSource } from '../../js/core/android-app.js';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const css = fs.readFileSync('css/home.css', 'utf8');

/** Cadre du dessin : les pixels assez opaques pour se voir (alpha > 8) */
async function drawnBox(file) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let [left, top, right, bottom] = [info.width, info.height, -1, -1];
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      if (data[(y * info.width + x) * 4 + 3] <= 8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return {
    canvas: [info.width, info.height],
    left,
    top,
    width: right - left + 1,
    height: bottom - top + 1,
  };
}

describe('Badges Google Play', () => {
  test.each([...BADGE_LANGUAGES])(
    '%s : image de 646 × 250, dessin cadré comme la feuille le suppose',
    async lang => {
      const box = await drawnBox(badgeSource(lang));
      expect(box.canvas).toEqual([646, 250]);
      const expected = INSET_BADGES.has(lang)
        ? { left: 41, top: 41, width: 564, height: 168 }
        : { left: 0, top: 29, width: 646, height: 192 };
      expect({ left: box.left, top: box.top, width: box.width, height: box.height }).toEqual(
        expected
      );
    }
  );

  test('la feuille agrandit chaque cadre à la même hauteur visible, avec son espace libre', () => {
    // Dessin sur toute la largeur : 192 px visibles sur 250, 29 px de marge en haut, aucune
    // sur les côtés (l'espace libre d'un quart y est ajouté en entier)
    expect(css).toContain('block-size: calc(var(--badge-visible) * 250 / 192);');
    expect(css).toContain(
      'margin: calc(var(--badge-visible) * (0.25 - 29 / 192)) calc(var(--badge-visible) / 4);'
    );
    // Dessin au milieu : 168 px visibles, 41 px de marge tout autour
    expect(css).toContain("[data-badge-frame='inset']");
    expect(css).toContain('block-size: calc(var(--badge-visible) * 250 / 168);');
    expect(css).toContain('margin: calc(var(--badge-visible) * (0.25 - 41 / 168));');
  });

  test('hauteur visible d’au moins 28 px partout (minimum de Google)', () => {
    const heights = [...css.matchAll(/--badge-visible:\s*(\d+)px/g)].map(([, px]) => Number(px));
    expect(heights.length).toBeGreaterThanOrEqual(2);
    expect(heights.every(px => px >= 28)).toBe(true);
  });
});
