/**
 * @jest-environment node
 *
 * Liste de préchargement du service worker (scripts/precache-list.mjs) : sur un petit site
 * fabriqué, chaque façon de nommer un fichier ; sur le dépôt réel, une liste à jour dans
 * sw.js, des fichiers qui existent, et chaque script, son, police et traduction dont un mode
 * a besoin (relevés ici par un détecteur indépendant).
 */
import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BLOCK_END,
  BLOCK_START,
  buildPrecacheList,
  describeToken,
  insideRoot,
  matchesName,
  htmlReferences,
  renderPrecacheBlock,
  replacePrecacheBlock,
  toSitePath,
  totalBytes,
} from '../../scripts/precache-list.mjs';
import { SEASONS } from '../../js/core/seasons.js';
import { CLOSED_LANGS, OPEN_LANGS } from '../helpers/languages.mjs';

const ROOT = path.resolve('.');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

describe('lecture des références', () => {
  test('toSitePath : chemin du site, sans paramètres ; rien pour une adresse absolue', () => {
    expect(toSitePath('js/a.js?v=v37')).toBe('/js/a.js');
    expect(toSitePath('../assets/fonts/b.woff2')).toBe('/assets/fonts/b.woff2');
    expect(toSitePath('/manifest.json')).toBe('/manifest.json');
    expect(toSitePath('https://plausible.io/js/script.js')).toBeNull();
    expect(toSitePath('//cdn.example/x.js')).toBeNull();
    expect(toSitePath('data:image/png;base64,AAAA')).toBeNull();
  });

  test('htmlReferences : src, href, et chaque adresse d’un srcset sur plusieurs lignes', () => {
    const html = `<img src="a.png" srcset="\n  b-128.webp 128w,\n  b-256.webp 256w\n" />
      <link rel="stylesheet" href="css/x.css" />`;
    expect(htmlReferences(html)).toEqual(['a.png', 'b-128.webp', 'b-256.webp', 'css/x.css']);
  });

  test('describeToken : chemin, gabarit borné, nom seul ; un gabarit trop large est écarté', () => {
    expect(describeToken('assets/sounds/a.wav')).toEqual({
      kind: 'path',
      path: '/assets/sounds/a.wav',
    });
    const template = describeToken('assets/images/arcade/\uFFFC_head_avatar_128x128.png');
    expect(template.dir).toBe('/assets/images/arcade');
    expect(matchesName(template.parts, 'fox_head_avatar_128x128.png')).toBe(true);
    expect(matchesName(template.parts, 'fox_left_128x128.png')).toBe(false);
    expect(matchesName(describeToken('tete_haut.png').parts, 'tete_haut.png')).toBe(true);
    // « ${nom}.png » viserait toutes les images d'un dossier
    expect(describeToken('assets/images/arcade/\uFFFC.png')).toBeNull();
    expect(describeToken('\uFFFC.png')).toBeNull();
    // Hors des images, le dossier borne le gabarit (traductions)
    expect(matchesName(describeToken('assets/translations/\uFFFC.json').parts, 'fr.json')).toBe(
      true
    );
    // Un trou dans le dossier : rien de sûr
    expect(describeToken('assets/\uFFFC/a.png')).toBeNull();
  });

  test('matchesName : parties fixes dans l’ordre, trous quelconques, jamais de « / »', () => {
    const parts = ['monstre', '_right_', '.png'];
    expect(matchesName(parts, 'monstre01_right_128x128.png')).toBe(true);
    expect(matchesName(parts, 'monstre_right_.png')).toBe(true);
    expect(matchesName(parts, 'monstre01_left_128x128.png')).toBe(false);
    expect(matchesName(parts, 'monstre01_right_128x128.webp')).toBe(false);
    expect(matchesName(['a', '.png'], 'a/b.png')).toBe(false);
    // Le début et la fin ne se chevauchent pas : « ab » n'est pas « ab…b »
    expect(matchesName(['ab', 'b'], 'ab')).toBe(false);
    expect(matchesName(['spaceship_default.png'], 'spaceship_default.png')).toBe(true);
    expect(matchesName(['spaceship_default.png'], 'xspaceship_default.png')).toBe(false);
  });

  test('insideRoot : un chemin du site reste sous la racine, même avec « ../ » de trop', () => {
    const root = path.resolve('/tmp/site');
    expect(insideRoot(root, '/js/a.js')).toBe(path.join(root, 'js/a.js'));
    expect(insideRoot(root, 'index.html')).toBe(path.join(root, 'index.html'));
    expect(insideRoot(root, '/../../etc/passwd')).toBe(path.join(root, 'etc/passwd'));
  });
});

/** Petit site : chaque façon dont le jeu nomme un fichier */
const SITE = {
  'index.html': `<script type="module" src="js/entry.js"></script>
    <link rel="stylesheet" href="css/main.css" />
    <img src="assets/images/arcade/fox_head_avatar_128x128.png" />
    <img src="assets/generated-images/arcade/logo-256.webp" />
    <a href="parents.html">Parents</a>
    <script src="https://plausible.io/js/script.js"></script>`,
  'offline.html': '<p>Hors ligne</p>',
  'manifest.json': JSON.stringify({ icons: [{ src: '/assets/icons/panda-192.png' }] }),
  'js/entry.js': `import { a } from './a.js';
    const mode = () => import('./modes/Mode.js');
    const scripts = ['js/lazy.js'];
    // Commentaire : 'assets/sounds/commentaire.wav' n'est pas lu`,
  'js/a.js': `export const a = 1;
    const son = 'assets/sounds/bip.wav';
    const tete = \`assets/images/arcade/\${avatar}_left_128x128.png\`;
    const tout = \`assets/images/arcade/\${nom}.png\`;
    const lang = \`assets/translations/\${l}.json?v=\${v}\`;
    const fete = 'assets/images/arcade/fox_halloween_head_avatar.png';
    const heros = \`assets/social/leapmultix-social-card-\${fete}.webp\`;`,
  'js/modes/Mode.js': `const sprite = loader.loadSpriteSync('chemin', 'ui');
    const corps = this.loadSprite('tete_haut.png');`,
  'js/lazy.js': "export const styles = ['css/optional.css'];",
  'js/unused.js': 'export default 1;',
  'css/main.css': "@font-face { src: url('../assets/fonts/f.woff2') format('woff2'); }",
  'css/optional.css': '.x { color: red; }',
  'assets/fonts/f.woff2': 'f',
  'assets/sounds/bip.wav': 'w',
  'assets/sounds/commentaire.wav': 'w',
  'assets/icons/panda-192.png': 'p',
  'assets/translations/fr.json': '{}',
  'assets/translations/en.json': '{}',
  'assets/images/arcade/fox_head_avatar_128x128.png': 'i',
  'assets/images/arcade/fox_left_128x128.png': 'i',
  'assets/images/arcade/panda_left_128x128.png': 'i',
  'assets/images/arcade/chemin.png': 'i',
  'assets/images/arcade/tete_haut.png': 'i',
  'assets/images/arcade/inutile.png': 'i',
  // Images d'une fête (js/core/seasons.js) : nommées dans le code, jamais préchargées
  'assets/images/arcade/fox_halloween_head_avatar.png': 'i',
  'assets/images/arcade/fox_halloween_left_128x128.png': 'i',
  'assets/social/leapmultix-social-card-halloween.webp': 'h',
  'img/background_fox_halloween_001.webp': 'b',
  'img/background_fox_003.webp': 'b',
  'img/background_fox_010.webp': 'b',
  'img/background_panda_002.webp': 'b',
  'img/background_panda_002.png': 'b',
  'sw.js': `const VERSION = 'v1';\n${BLOCK_START}\n${BLOCK_END}\n`,
};

describe('buildPrecacheList sur un petit site', () => {
  let root;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'precache-'));
    for (const [file, content] of Object.entries(SITE)) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), content);
    }
  });

  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  test('le code atteignable, ses styles, polices, sons, traductions, icônes et un fond par avatar', () => {
    expect(buildPrecacheList(root).core).toEqual([
      '/assets/fonts/f.woff2',
      '/assets/icons/panda-192.png',
      '/assets/sounds/bip.wav',
      '/assets/translations/en.json',
      '/assets/translations/fr.json',
      '/css/main.css',
      '/css/optional.css',
      '/img/background_fox_003.webp',
      '/img/background_panda_002.webp',
      '/index.html',
      '/js/a.js',
      '/js/entry.js',
      '/js/lazy.js',
      '/js/modes/Mode.js',
      '/manifest.json',
      '/offline.html',
    ]);
  });

  test('les images : originaux nommés (gabarit, nom seul, sprite), images générées de la page', () => {
    expect(buildPrecacheList(root).images).toEqual([
      '/assets/generated-images/arcade/logo-256.webp',
      '/assets/images/arcade/chemin.png',
      '/assets/images/arcade/fox_head_avatar_128x128.png',
      '/assets/images/arcade/fox_left_128x128.png',
      '/assets/images/arcade/panda_left_128x128.png',
      '/assets/images/arcade/tete_haut.png',
    ]);
  });

  test('le bloc de sw.js se remplace, et se relit à l’identique', () => {
    const list = buildPrecacheList(root);
    const source = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    const block = renderPrecacheBlock(list);
    const next = replacePrecacheBlock(source, block);
    expect(next).toContain("  '/js/a.js',");
    expect(replacePrecacheBlock(next, block)).toBe(next);
    expect(() => replacePrecacheBlock('const x = 1;', block)).toThrow(/introuvable/);
  });
});

describe('Le dépôt', () => {
  const list = buildPrecacheList(ROOT);
  const core = new Set(list.core);

  test('sw.js porte la liste à jour (sinon : npm run precache:update)', () => {
    const source = read('sw.js');
    expect(replacePrecacheBlock(source, renderPrecacheBlock(list))).toBe(source);
  });

  test('chaque fichier de la liste du code existe, et aucun chemin ne porte de guillemet', () => {
    expect(list.core.filter(file => !fs.existsSync(path.join(ROOT, file)))).toEqual([]);
    expect([...list.core, ...list.images].filter(file => /['"\\]/.test(file))).toEqual([]);
  });

  test('chaque script chargé à la demande (modes, Arcade, Multimiam) est gardé', () => {
    const lazy = [...read('js/lazy-loader.js').matchAll(/^\s*'(js\/[^']+\.js)'/gm)].map(
      m => `/${m[1]}`
    );
    const dynamic = [
      'js/mode-orchestrator.js',
      'js/modes/ArcadeMode.js',
      'js/bootstrap.js',
    ].flatMap(file =>
      [...read(file).matchAll(/import\('(\.{1,2}\/[^']+\.js)'\)/g)].map(m =>
        path.posix.join('/', path.posix.dirname(file), m[1])
      )
    );
    expect(lazy.length).toBeGreaterThan(10);
    expect(dynamic).toEqual(
      expect.arrayContaining(['/js/modes/ChronoMode.js', '/js/arcade-multisnake.js'])
    );
    expect([...lazy, ...dynamic].filter(file => !core.has(file))).toEqual([]);
  });

  test('les sons, les polices, les traductions des langues ouvertes et la page hors ligne sont gardés', () => {
    const sounds = [...read('js/core/audio.js').matchAll(/'(assets\/sounds\/[^']+\.wav)'/g)];
    const fonts = [...read('css/general.css').matchAll(/url\('\.\.\/(assets\/fonts\/[^']+)'\)/g)];
    const expected = [...sounds, ...fonts].map(m => `/${m[1]}`);
    expect(expected.length).toBeGreaterThanOrEqual(7);
    for (const lang of OPEN_LANGS) expected.push(`/assets/translations/${lang}.json`);
    expected.push('/index.html', '/offline.html', '/manifest.json');
    expect(expected.filter(file => !core.has(file))).toEqual([]);
    // Une langue encore fermée ne se télécharge pas à l'installation
    expect(CLOSED_LANGS.length).toBeGreaterThan(0);
    expect(CLOSED_LANGS.filter(lang => core.has(`/assets/translations/${lang}.json`))).toEqual([]);
  });

  test('les avatars, sprites des jeux et logos sont des images gardées', () => {
    expect(list.images).toEqual(
      expect.arrayContaining([
        '/assets/images/arcade/fox_head_avatar_128x128.png',
        '/assets/images/arcade/monstre01_right_128x128.png',
        '/assets/images/arcade/spaceship_default.png',
        '/assets/images/arcade/snake_apple.png',
        '/assets/images/arcade/chemin.png',
        '/assets/images/arcade/herbe.png',
        // Cadeaux de l'Aventure, servis en WebP : le service worker garde leurs variantes
        '/assets/images/arcade/cadeau_ferme.png',
        '/assets/images/arcade/cadeau_ouvert.png',
        '/assets/generated-images/arcade/logo_mode_quizz-256.webp',
        // Images haute définition des jeux d'Arcade : une variante chacune (catalogue)
        '/assets/generated-images/arcade/monstre01_right-128.webp',
        '/assets/generated-images/arcade/fox-128.webp',
        '/assets/generated-images/arcade/renard_vaisseau_2-128.webp',
      ])
    );
    const family = /^\/assets\/(?:images\/.+\.png|generated-images\/.+)$/;
    expect(list.images.filter(file => !family.test(file))).toEqual([]);
  });

  test('aucune image de fête : quelques jours par an, l’image classique la remplace hors ligne', () => {
    const seasonal = new RegExp(SEASONS.map(season => season.id).join('|'));
    expect([...list.core, ...list.images].filter(file => seasonal.test(file))).toEqual([]);
  });

  test('aucun badge de Google Play : son lien demande Internet, quinze badges pour une langue affichée', () => {
    // Le code les nomme (index.html, js/components/androidAppOffer.js) : sans la règle, les
    // quinze partiraient à chaque installation
    expect(read('index.html')).toContain('assets/google-play/badge-fr.png');
    expect([...list.core, ...list.images].filter(file => file.includes('/google-play/'))).toEqual(
      []
    );
  });

  // Les traductions des quinze langues pèsent près de 1 Mo sur le disque (bien moins une fois
  // compressées par le serveur) : elles sont toutes gardées, pour qu'un changement de langue
  // marche hors ligne
  test('taille bornée : le code sous 6 Mo, et jamais un dossier d’images entier', () => {
    expect(totalBytes(ROOT, list.core)).toBeLessThan(6 * 1024 * 1024);
    // assets/images/arcade compte plus de 700 images : un gabarit trop large les prendrait
    expect(list.images.length).toBeLessThan(500);
  });

  test('la version du service worker est celle de la page (APP_VERSION)', () => {
    // Hors ligne, un module demandé avec une autre version que celle du service worker
    // n'est pas servi par son préchargement : les deux doivent monter ensemble
    const sw = /^const VERSION = '([^']+)';/m.exec(read('sw.js'))[1];
    const page = /^export const APP_VERSION = '([^']+)';/m.exec(read('js/cache-updater.js'))[1];
    expect(sw).toBe(page);
  });
});
