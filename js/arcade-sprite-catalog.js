/* =====================
   Catalogue des images des jeux d'Arcade
   - Chaque image dessinée vient d'une source haute définition d'assets/images/arcade
     (1024 px pour la plupart), dont scripts/generate-responsive-assets.cjs produit des
     variantes WebP de 64 à 1024 px de large : assets/generated-images/arcade/<source>-<l>.webp.
   - Les adresses se construisent ici, sans attendre image-map.json : une image demandée au
     lancement d'un jeu a déjà sa bonne variante.
   - Repli : le petit PNG du dépôt (assets/images/arcade), quand les variantes manquent
     (développement, CI). Jamais la source de 1,5 Mo, sauf l'herbe qui n'a rien d'autre.
   - Module sans DOM : scripts/precache-list.mjs le lit pour la liste hors ligne, et
     tests-esm/scripts/arcade-variants.test.mjs vérifie que chaque taille est générée.
   ===================== */

import { SEASONS, costumed } from './core/seasons.js';

/** Largeurs des variantes produites par le générateur */
export const VARIANT_WIDTHS = Object.freeze([64, 128, 256, 512, 1024]);
/** Variante de chaque image gardée par le service worker pour jouer hors ligne */
export const OFFLINE_VARIANT_WIDTH = 128;

const GENERATED_DIR = 'assets/generated-images/arcade';
const IMAGE_DIR = 'assets/images/arcade';
// Sources haute définition (1024 px) : toutes les variantes
const HD_MAX_WIDTH = 1024;

/**
 * Description d'une image d'Arcade.
 * @typedef {Object} SpriteSpec
 * @property {string} source - Nom de la source haute définition, sans extension
 * @property {number} maxWidth - Plus grande variante produite pour cette source
 * @property {number} [minWidth] - Plus petite variante produite (64 px sans précision)
 * @property {string[]} fallbacks - Petits PNG du dépôt, essayés dans l'ordre sans variantes
 * @property {'left'|'right'} facing - Côté vers lequel regarde la source
 */

/** @returns {SpriteSpec} */
function spec(source, fallbacks, { maxWidth = HD_MAX_WIDTH, minWidth, facing = 'right' } = {}) {
  return minWidth
    ? { source, maxWidth, minWidth, fallbacks, facing }
    : { source, maxWidth, fallbacks, facing };
}

/**
 * Plus petite variante au moins aussi grande que la taille à l'écran, sur les deux côtés,
 * sans dépasser la plus grande produite pour la source.
 * @param {number} maxWidth - Plus grande variante de la source
 * @param {number} needWidth - Largeur à l'écran (pixels de l'appareil)
 * @param {number} needHeight - Hauteur à l'écran (pixels de l'appareil)
 * @param {number} [aspect=1] - Hauteur / largeur de l'image (1 tant qu'elle n'est pas chargée)
 * @param {number} [minWidth=0] - Plus petite variante de la source, quand elle n'a pas les 64 px
 * @returns {number}
 */
export function variantWidth(maxWidth, needWidth, needHeight, aspect = 1, minWidth = 0) {
  const available = VARIANT_WIDTHS.filter(width => width >= minWidth && width <= maxWidth);
  const enough = available.find(width => width >= needWidth && width * aspect >= needHeight);
  return enough ?? available.at(-1);
}

/**
 * Adresse d'une variante WebP.
 * @param {string} source
 * @param {number} width
 * @returns {string}
 */
export function variantUrl(source, width) {
  return `${GENERATED_DIR}/${source}-${width}.webp`;
}

/**
 * Adresse d'un PNG du dépôt (repli).
 * @param {string} file
 * @returns {string}
 */
export function fallbackUrl(file) {
  return `${IMAGE_DIR}/${file}`;
}

/* --- Monstres : sources tournées vers la droite, retournées au dessin (drawArcadeSprite) --- */

export const MONSTER_COUNT = 155;

/** Monstre classique, numéro de 1 à 155 */
function classicMonster(index) {
  const number = String(index).padStart(2, '0');
  return spec(`monstre${number}_right`, [`monstre${number}_right_128x128.png`]);
}

/**
 * @param {number} index - Numéro du monstre, de 1 à 155
 * @returns {SpriteSpec} Costumé pendant une fête, le monstre classique en repli
 */
export function monsterSpec(index) {
  return wornSpec(classicMonster(index), 'monsters');
}

/* --- Personnages : le renard et l'astronaute regardent à gauche dans leur source --- */

const AVATARS = new Map([
  ['fox', spec('fox', ['fox_left_128x128.png'], { facing: 'left' })],
  ['panda', spec('panda', ['panda_right_128x128.png'])],
  ['unicorn', spec('unicorn', ['unicorn_right_128x128.png'])],
  ['dragon', spec('dragon', ['dragon_right_128x128.png'])],
  ['astronaut', spec('astronaut', ['astronaut_left_128x128.png'], { facing: 'left' })],
]);

/**
 * Image costumée d'une fête : même taille, même côté, mêmes replis (les PNG classiques,
 * gardés hors ligne), source « <source>_<fête> »
 * @param {SpriteSpec} item
 * @param {string} seasonId
 * @returns {SpriteSpec}
 */
function seasonalSpec(item, seasonId) {
  return { ...item, source: `${item.source}_${seasonId}` };
}

/**
 * La même image, costumée si la fête portée (js/core/seasons.js) apporte cette famille
 * @param {SpriteSpec} item
 * @param {import('./core/seasons.js').CostumeFamily} family
 * @returns {SpriteSpec}
 */
function wornSpec(item, family) {
  const source = costumed(item.source, family);
  return source === item.source ? item : { ...item, source };
}

/**
 * @param {string} name - Avatar du joueur (fox, panda, unicorn, dragon, astronaut)
 * @returns {SpriteSpec} Le renard pour un nom inconnu ; costumé pendant une fête
 */
export function avatarSpec(name) {
  return wornSpec(AVATARS.get(name) ?? AVATARS.get('fox'), 'bodies');
}

/* --- Poses du tireur de MultiGoal --- */

// Deux poses par héros, dessinées tournées vers la droite (validées par le propriétaire le
// 19/11/2026) : la frappe (une jambe lancée vers le ballon, le ballon n'est pas dessiné) et la
// joie après un but (bras levés, petit saut)
const HERO_POSES = new Map([
  ['fox', { kick: spec('fox_frappe', []), joy: spec('fox_joie', []) }],
  ['panda', { kick: spec('panda_frappe', []), joy: spec('panda_joie', []) }],
  ['unicorn', { kick: spec('unicorn_frappe', []), joy: spec('unicorn_joie', []) }],
  ['dragon', { kick: spec('dragon_frappe', []), joy: spec('dragon_joie', []) }],
  ['astronaut', { kick: spec('astronaut_frappe', []), joy: spec('astronaut_joie', []) }],
]);

/**
 * Poses du tireur de MultiGoal pour un avatar, costumées pendant une fête qui les a (famille
 * poses) ; aucune pendant une fête qui costume le corps sans elles : le héros garde son costume
 * @param {string} name - Avatar du joueur
 * @returns {{kick: SpriteSpec, joy: SpriteSpec}|null}
 */
export function heroPoseSpecs(name) {
  const avatar = AVATARS.has(name) ? name : 'fox';
  const poses = HERO_POSES.get(avatar);
  const kick = wornSpec(poses.kick, 'poses');
  if (kick !== poses.kick) return { kick, joy: wornSpec(poses.joy, 'poses') };
  if (avatarSpec(avatar) !== AVATARS.get(avatar)) return null;
  return poses;
}

/* --- Têtes des héros (au volant de la voiture de MultiTurbo) --- */

// Les têtes que le jeu montre partout (js/avatar-heads.js), dessinées ici sur un canevas : leurs
// variantes de 128, 256 et 512 px sortent déjà du générateur avec les illustrations, et leur
// petit PNG est gardé hors ligne. Elles restent donc hors d'arcadeSpriteSpecs.
const HEAD_WIDTHS = Object.freeze({ minWidth: 128, maxWidth: 512 });

/**
 * @param {string} name - Avatar du joueur (fox, panda, unicorn, dragon, astronaut)
 * @returns {SpriteSpec} Le renard pour un nom inconnu ; costumée pendant une fête (famille
 *   heads : « fox_christmas_head_avatar »), la tête classique en repli
 */
export function headSpec(name) {
  const id = AVATARS.has(name) ? name : 'fox';
  return spec(
    `${costumed(id, 'heads')}_head_avatar`,
    [`${id}_head_avatar_128x128.png`],
    HEAD_WIDTHS
  );
}

/** Têtes classiques des héros, pour le contrôle de leurs variantes (test) */
export function headSpriteSpecs() {
  return [...AVATARS.keys()].map(id =>
    spec(`${id}_head_avatar`, [`${id}_head_avatar_128x128.png`], HEAD_WIDTHS)
  );
}

/* --- Karts des héros (MultiTurbo) --- */

// Le héros au volant de son kart, vu un peu de dessus et de l'arrière, la tête tournée vers
// nous (validés par le propriétaire le 30/11/2026). Sans repli : tant que l'image n'est pas
// là, le jeu dessine lui-même une voiture.
const HERO_KARTS = new Map([...AVATARS.keys()].map(id => [id, spec(`${id}_voiture`, [])]));

/**
 * Kart du héros dans MultiTurbo, costumé pendant une fête qui a les siens (famille karts) ;
 * aucun pendant une fête qui costume les têtes sans eux : le jeu dessine alors sa voiture, la
 * tête costumée au volant, et le héros garde son costume
 * @param {string} name - Avatar du joueur (fox, panda, unicorn, dragon, astronaut)
 * @returns {SpriteSpec|null} Le kart du renard pour un nom inconnu
 */
export function kartSpec(name) {
  const avatar = AVATARS.has(name) ? name : 'fox';
  const kart = HERO_KARTS.get(avatar);
  const worn = wornSpec(kart, 'karts');
  if (worn !== kart) return worn;
  return costumed(avatar, 'heads') === avatar ? kart : null;
}

/* --- Fusées de MultiInvaders --- */

// Nom des fichiers du menu de l'Arcade (valeur enregistrée « fichier|repli ») → source :
// « spaceship_<avatar> » (Comète) et « spaceship_<avatar>_2 » (Lotus) en sont des réductions
const SPACESHIP_SOURCES = new Map([
  ['spaceship_default', 'spaceship_default'],
  ['spaceship_default_2', 'vaisseau_2'],
  ['spaceship_fox', 'renard_vaisseau'],
  ['spaceship_fox_2', 'renard_vaisseau_2'],
  ['spaceship_panda', 'panda_vaisseau'],
  ['spaceship_panda_2', 'panda_vaisseau_2'],
  ['spaceship_unicorn', 'licorne_vaisseau'],
  ['spaceship_unicorn_2', 'licorne_vaisseau_2'],
  ['spaceship_dragon', 'dragon_vaisseau'],
  ['spaceship_dragon_2', 'dragon_vaisseau_2'],
  ['spaceship_astronaut', 'astronaute_vaisseau'],
  ['spaceship_astronaut_2', 'astronaute_vaisseau_2'],
]);
// Réductions déjà nommées d'après leur source : « renard_vaisseau_2_256x256 »
const REDUCED_SUFFIX = /_(?:128x128|256x256)$/;
const SHIP_SOURCES = new Set(SPACESHIP_SOURCES.values());
// Fusées sans pilote : aucune fête ne les costume
const UNPILOTED_SHIPS = new Set(['spaceship_default', 'vaisseau_2']);
const PILOTED_SHIPS = [...SHIP_SOURCES].filter(source => !UNPILOTED_SHIPS.has(source));

/** Source d'un nom de fichier de fusée ; null s'il n'en a pas */
function shipSource(file) {
  const name = String(file || '')
    .trim()
    .replace(/\.png$/i, '');
  const known = SPACESHIP_SOURCES.get(name);
  if (known) return known;
  const unreduced = name.replace(REDUCED_SUFFIX, '');
  return SPACESHIP_SOURCES.get(unreduced) ?? (SHIP_SOURCES.has(unreduced) ? unreduced : null);
}

/**
 * Fusée choisie dans le menu de l'Arcade. La valeur enregistrée ne change pas : la source se
 * déduit du nom de fichier, et les fichiers eux-mêmes servent de repli.
 * @param {string} [selection] - « fichier.png|repli.png » (ou un seul fichier)
 * @returns {SpriteSpec}
 */
export function spaceshipSpec(selection) {
  const files = String(selection || '')
    .split('|')
    .map(file => file.trim())
    .filter(Boolean);
  const source = files.map(shipSource).find(Boolean);
  if (!source) return spec('spaceship_default', ['spaceship_default_128x128.png']);
  const ship = spec(source, files.length ? files : ['spaceship_default_128x128.png']);
  return UNPILOTED_SHIPS.has(source) ? ship : wornSpec(ship, 'ships');
}

/* --- MultiSnake et textures --- */

// Textures, pomme et maillet : source de 1024 px, petit PNG en repli (l'herbe n'en a pas ;
// le maillet non plus, MultiPop le dessine lui-même tant que son image n'est pas là)
const TEXTURES = new Map([
  ['herbe.png', spec('herbe', ['herbe.png'])],
  ['maillet.png', spec('maillet', [])],
  ['mur.png', spec('mur', ['mur_128x128.png'])],
  ['chemin.png', spec('chemin', ['chemin_128x128.png'])],
  ['snake_apple.png', spec('snake_apple', ['snake_apple_128x128.png'])],
]);
// Textures qu'une fête costume, avec leur jeu : herbe et pomme de MultiSnake, murs de MultiMiam
const COSTUMED_TEXTURES = new Map([
  ['herbe.png', 'snake'],
  ['snake_apple.png', 'snake'],
  ['mur.png', 'miam'],
]);

// Tête du serpent : l'avatar du joueur sous une capuche de serpent, dessinée de face ou
// tournée vers la droite (fox_snake_head.png, panda_snake_head.png, unicorn_snake_head.png,
// dragon_snake_head.png, astronaut_snake_head.png). Sans repli : tant qu'elle n'est pas là,
// le jeu dessine une tête.
const SNAKE_HEADS = new Map([...AVATARS.keys()].map(id => [id, spec(`${id}_snake_head`, [])]));

/**
 * @param {string} name - Avatar du joueur (fox, panda, unicorn, dragon, astronaut)
 * @returns {SpriteSpec} Le renard pour un nom inconnu ; costumé pendant une fête
 */
export function snakeHeadSpec(name) {
  return wornSpec(SNAKE_HEADS.get(name) ?? SNAKE_HEADS.get('fox'), 'snake');
}

/**
 * @param {string} file - herbe.png, mur.png, chemin.png, snake_apple.png ou maillet.png
 * @returns {SpriteSpec}
 */
export function textureSpec(file) {
  const texture = TEXTURES.get(file) ?? TEXTURES.get('chemin.png');
  const family = COSTUMED_TEXTURES.get(file);
  return family ? wornSpec(texture, family) : texture;
}

/* --- Réponses de MultiMiam --- */

// Hors fête, le jeu dessine une pastille sous chaque réponse ; une fête qui costume MultiMiam
// la remplace par une image (Halloween : un bonbon), sans repli : la pastille reste dessous
const ANSWER_TOKEN = 'multimiam_reponse';

/**
 * @returns {SpriteSpec|null} Image posée sous les réponses de MultiMiam pendant une fête ;
 *   null hors fête (la pastille)
 */
export function answerTokenSpec() {
  const source = costumed(ANSWER_TOKEN, 'miam');
  return source === ANSWER_TOKEN ? null : spec(source, []);
}

/* --- Toutes les images --- */

/**
 * Toutes les images que les jeux d'Arcade peuvent dessiner.
 * @returns {SpriteSpec[]}
 */
export function arcadeSpriteSpecs() {
  const monsters = Array.from({ length: MONSTER_COUNT }, (_, i) => classicMonster(i + 1));
  const ships = [...new Set(SPACESHIP_SOURCES.values())].map(source => spec(source, []));
  return [
    ...monsters,
    ...AVATARS.values(),
    ...[...HERO_POSES.values()].flatMap(poses => [poses.kick, poses.joy]),
    ...HERO_KARTS.values(),
    ...SNAKE_HEADS.values(),
    ...ships,
    ...TEXTURES.values(),
  ];
}

// Images classiques que chaque famille costume dans les jeux d'Arcade
const COSTUMED_SPRITES = new Map([
  ['monsters', () => Array.from({ length: MONSTER_COUNT }, (_, i) => classicMonster(i + 1))],
  ['bodies', () => [...AVATARS.values()]],
  ['poses', () => [...HERO_POSES.values()].flatMap(poses => [poses.kick, poses.joy])],
  ['karts', () => [...HERO_KARTS.values()]],
  ['ships', () => PILOTED_SHIPS.map(source => spec(source, []))],
  [
    'snake',
    () => [TEXTURES.get('herbe.png'), TEXTURES.get('snake_apple.png'), ...SNAKE_HEADS.values()],
  ],
  ['miam', () => [TEXTURES.get('mur.png'), spec(ANSWER_TOKEN, [])]],
]);

/**
 * Images costumées des fêtes dans les jeux d'Arcade (corps des personnages, poses du tireur de
 * MultiGoal, karts de MultiTurbo, fusées pilotées, herbe, pomme et têtes du serpent de MultiSnake, murs et réponses
 * de MultiMiam), d'après les familles
 * de chaque fête : leurs variantes se génèrent comme
 * celles des images classiques, mais elles restent hors du préchargement (absentes
 * d'arcadeSpriteSpecs) ; hors ligne, l'image classique les remplace.
 * @returns {SpriteSpec[]}
 */
export function seasonalSpriteSpecs() {
  return SEASONS.flatMap(season =>
    season.costumes
      .flatMap(family => COSTUMED_SPRITES.get(family)?.() ?? [])
      .map(item => seasonalSpec(item, season.id))
  );
}

/**
 * Variantes à garder pour jouer hors ligne (scripts/precache-list.mjs) : une par image de
 * 1024 px (monstres, personnages, karts, têtes du serpent, fusées). Les textures sont gardées par leur nom de fichier,
 * avec toutes leurs variantes, légères.
 * @returns {string[]} Chemins du site
 */
export function arcadeOfflineImages() {
  const kept = arcadeSpriteSpecs().filter(
    item => item.maxWidth === HD_MAX_WIDTH && !TEXTURES.has(`${item.source}.png`)
  );
  return kept.map(item => `/${variantUrl(item.source, OFFLINE_VARIANT_WIDTH)}`);
}
