/**
 * @jest-environment node
 *
 * Traductions et feuilles de style vérifiées par la CI. `npm run i18n:compare -- --check` sort en
 * erreur dès qu'une langue s'écarte du français (clé manquante, en trop, vide, de type différent),
 * sans réécrire le rapport de docs/ ; le job verify le lance, avec Stylelint.
 */
import { afterAll, describe, expect, test } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPT = 'scripts/compare-translations.mjs';
const LIB = 'scripts/lib/languages.cjs';
const REPORT = 'docs/translations-comparison-report.json';
const WORKFLOW = '.github/workflows/ci.yml';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lmx-i18n-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const FR = { greeting: 'Bonjour', menu: { play: 'Jouer', quit: 'Quitter' } };
const DE = { greeting: 'Hallo', menu: { play: 'Spielen', quit: 'Beenden' } };

/** Copie du script dans un dossier jetable, avec le français et une langue : l'allemand */
function sandbox(name, de) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'assets', 'translations'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs'));
  fs.copyFileSync(SCRIPT, path.join(dir, SCRIPT));
  fs.copyFileSync(LIB, path.join(dir, LIB));
  fs.writeFileSync(path.join(dir, 'assets', 'translations', 'fr.json'), JSON.stringify(FR));
  fs.writeFileSync(path.join(dir, 'assets', 'translations', 'de.json'), JSON.stringify(de));
  return dir;
}

function run(dir, ...args) {
  return spawnSync(process.execPath, [path.join(dir, SCRIPT), ...args], { encoding: 'utf8' });
}

describe('comparaison des traductions', () => {
  test('langues synchronisées : code 0', () => {
    expect(run(sandbox('ok', DE), '--check').status).toBe(0);
  });

  test.each([
    ['clé manquante', { greeting: 'Hallo', menu: { play: 'Spielen' } }],
    ['clé en trop', { ...DE, extra: 'Mehr' }],
    ['valeur vide', { ...DE, greeting: '' }],
    ['type différent', { ...DE, menu: 'Menü' }],
  ])('%s : code 1', (name, de) => {
    const result = run(sandbox(name.replaceAll(' ', '-'), de), '--check');
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('problème(s) détecté(s)');
  });

  test('--check ne réécrit pas le rapport, la commande sans option si', () => {
    const dir = sandbox('rapport', DE);
    run(dir, '--check');
    expect(fs.existsSync(path.join(dir, REPORT))).toBe(false);
    run(dir);
    expect(fs.existsSync(path.join(dir, REPORT))).toBe(true);
  });

  test('les traductions du jeu sont synchronisées avec le français', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--check'], { encoding: 'utf8' });
    expect(result.status).toBe(0);
  });
});

describe('job verify de la CI', () => {
  const text = fs.readFileSync(WORKFLOW, 'utf8');
  const verify = text.slice(text.indexOf('\n  verify:'), text.indexOf('\n  seo-report:'));

  test.each([
    ['les traductions', /^\s+run: npm run i18n:compare -- --check\s*$/m],
    [
      'les feuilles de style, motif entre guillemets',
      /^\s+run: npx stylelint "css\/\*\*\/\*\.css"\s*$/m,
    ],
  ])('vérifie %s', (_name, line) => {
    expect(verify).toMatch(line);
  });
});
