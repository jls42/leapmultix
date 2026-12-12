/**
 * L'appli Android sur le site ; js/core/android-app.js dit où et quand.
 *
 * Le lien permanent : le badge officiel « Disponible sur Google Play », dans la langue du jeu,
 * vers la fiche de l'appli. Ses blocs sont écrits masqués dans index.html
 * ([data-android-app-link] : fin de « Qui joue ? », pied de l'accueil, « À propos ») et ne se
 * montrent que sur Android et sur ordinateur : si ce module ne se charge pas, ou dans l'appli,
 * ils restent masqués. Chacun est placé là où son arrivée ne pousse rien à l'écran. Sur
 * ordinateur, le bloc de « À propos » montre aussi un code QR de la fiche, à scanner avec son
 * téléphone.
 *
 * L'annonce de l'ouverture : une fenêtre au lancement, sur « Qui joue ? », une seule fois par
 * navigateur (retenue dès qu'elle s'ouvre ; si le navigateur refuse de l'écrire, elle ne
 * s'ouvre pas, plutôt que de revenir à chaque visite). Elle attend son tour : jamais pendant
 * une partie ni par-dessus une autre fenêtre, jamais quand l'enfant a déjà commencé à toucher
 * la page ou à écrire son prénom (elle reviendra au lancement suivant). Elle se ferme d'un
 * geste (croix, « Plus tard », Échap, toucher à côté, ou le badge, qui ouvre la fiche), et
 * rend le focus là où il était. Un toucher commencé avant son ouverture (l'enfant allait
 * toucher son prénom) ne la ferme pas et n'ouvre pas la fiche : seul compte un geste commencé
 * dans la fenêtre, ou le clavier. Aucun son, aucune voix.
 *
 * Les badges ne sont pas gardés hors ligne (scripts/precache-list.mjs) : le lien demande
 * Internet, et le service worker garde celui qui a été affiché (imageResponse de sw.js). Un
 * badge qui ne vient pas retire son lien.
 */
import Storage from '../core/storage.js';
import { eventBus } from '../core/eventBus.js';
import { getCurrentLanguage, translate } from '../i18n-store.js';
import { accessibilityManager } from '../accessibility.js';
import { gameInProgress } from '../game-exit.js';
import { createIcon } from './icons.js';
import { returnFocus } from './confirm-dialog.js';
import {
  ANDROID_APP_URL,
  ANNOUNCED_KEY,
  COMPUTER,
  appOfferPlatform,
  badgeFrame,
  badgeSource,
  currentDevice,
  shouldAnnounce,
} from '../core/android-app.js';

/**
 * Le code QR de la fiche (ANDROID_APP_URL), version 5, correction M : une ligne par rangée,
 * « # » pour un module sombre. Produit une fois avec libqrencode, lu par un lecteur de codes
 * sur la capture de la fenêtre ; il ne change que si l'adresse change.
 */
export const QR_ROWS = Object.freeze([
  '#######..#..##.#.....#...#..#.#######',
  '#.....#..###.....##.#..######.#.....#',
  '#.###.#.##.#...##....###..###.#.###.#',
  '#.###.#.#.#.#######.#.##.###..#.###.#',
  '#.###.#.#.#.##.#.#######....#.#.###.#',
  '#.....#.#..#.##.##...#.....##.#.....#',
  '#######.#.#.#.#.#.#.#.#.#.#.#.#######',
  '........#..#.#...##..###..#.#........',
  '#.#####..###.####....#.####...#####..',
  '....#..###...#.#.##.###.#.#.#..#...#.',
  '.##.###.####..####.#.##.####..#.##.##',
  '..#....#......##...###..#.###.#.##..#',
  '.....##.....##.###.##.#####..####.###',
  '.#####.###..###.#.###..##...#..#.....',
  '.##.####.##..###..#...#....###.###.##',
  '##..##..#.#######...........#.###..##',
  '..#..###.#..#.#...#.####.###.##.#.#..',
  '#.#.....####.####......#.#..##.#..##.',
  '#..#..#...#...#.....#.#...##.#..#..##',
  '.#.##....#..#...#.#..##.#...#.###...#',
  '....####.#...#...#..#.#####..##.###..',
  '...###..##.#.##.########.#..#....#...',
  '#.###.#..###.#####..##....##..####.##',
  '##..#....#.##..#.##..###..#.##.##..#.',
  '.#..###..#....#.#....#.####...#.#.##.',
  '###..#....##...#..#.####..#..#....#..',
  '#..#.##.###.##.##..#....#.##..###.###',
  '#..##.....#..#.#...###....#..###.....',
  '#.#...#.#....#.#.#.#..#.##.######.#.#',
  '........#.##.##.#..##..#...##...##.#.',
  '#######...#..####.#.#.#...#.#.#.#.#.#',
  '#.....#.#.#..###...##..##.###...##.#.',
  '#.###.#.##....##..#####..########.#.#',
  '#.###.#.#.##.#.##....#.#.#...##.##..#',
  '#.###.#.#.#####.....###.######...####',
  '#.....#..#.####.#.#..##.....###.#...#',
  '#######.#.#.##...#.....#####..#.#####',
]);

/** Marge claire autour du code, en modules (4 selon la norme) */
const QR_QUIET_ZONE = 4;
const SVG_NS = 'http://www.w3.org/2000/svg';
const LINK_BLOCK = '[data-android-app-link]';
const QR_SLOT = '[data-android-app-qr]';
const BADGE_IMAGE = 'img[data-play-badge]';

/** Fenêtre ouverte : {layer, origin, inerted, pressed}, ou null */
let current = null;
/** Les badges suivent déjà la langue (un seul abonnement) */
let followingLanguage = false;

/**
 * Badge que le réseau ne donne pas (hors ligne, jamais affiché) : son lien, sans objet sans
 * Internet, se retire ; la phrase qui l'accompagne reste
 * @param {Event} event
 */
function hideMissingBadge(event) {
  event.currentTarget.closest('a')?.setAttribute('hidden', '');
}

/** Le badge d'une image suit la langue : image, texte (celui du badge) et cadrage */
function dressBadge(img, lang) {
  img.addEventListener('error', hideMissingBadge);
  img.closest('a')?.removeAttribute('hidden');
  img.src = badgeSource(lang);
  img.alt = translate('android_app_badge');
  img.dataset.badgeFrame = badgeFrame(lang);
}

/**
 * Tracé des modules sombres, rangée par rangée (une suite de modules voisins par rectangle),
 * décalé de la marge claire
 * @param {readonly string[]} rows
 * @returns {string}
 */
export function qrPath(rows) {
  const runs = [];
  rows.forEach((row, y) => {
    for (const match of row.matchAll(/#+/g)) {
      const width = match[0].length;
      runs.push(`M${match.index + QR_QUIET_ZONE} ${y + QR_QUIET_ZONE}h${width}v1h-${width}z`);
    }
  });
  return runs.join('');
}

/**
 * Le code QR en image : fond blanc et marge claire compris, lisible dans les deux thèmes
 * @returns {SVGSVGElement}
 */
export function createQrCode() {
  const size = QR_ROWS.length + 2 * QR_QUIET_ZONE;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'android-app-qr');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', translate('android_app_qr_label'));
  svg.dataset.translateAriaLabel = 'android_app_qr_label';
  const plate = document.createElementNS(SVG_NS, 'rect');
  plate.setAttribute('width', String(size));
  plate.setAttribute('height', String(size));
  plate.setAttribute('fill', '#fff');
  const modules = document.createElementNS(SVG_NS, 'path');
  modules.setAttribute('d', qrPath(QR_ROWS));
  modules.setAttribute('fill', '#000');
  svg.append(plate, modules);
  return svg;
}

/** Élément au texte traduit, retraduit si la langue change pendant l'affichage */
function translatedElement(tagName, key) {
  const element = document.createElement(tagName);
  element.textContent = translate(key);
  element.dataset.translate = key;
  return element;
}

/** Code QR et sa consigne, pour installer depuis un ordinateur */
function qrFigure() {
  const figure = document.createElement('figure');
  figure.className = 'android-app-qr-figure';
  figure.append(createQrCode(), translatedElement('figcaption', 'android_app_qr_caption'));
  return figure;
}

/**
 * Lien vers la fiche, habillé du badge
 * @param {string} lang
 * @returns {HTMLAnchorElement}
 */
function badgeLink(lang) {
  const link = document.createElement('a');
  link.className = 'play-badge-link';
  link.href = ANDROID_APP_URL;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  const img = document.createElement('img');
  img.className = 'play-badge';
  img.width = 646;
  img.height = 250;
  img.dataset.playBadge = '';
  dressBadge(img, lang);
  link.appendChild(img);
  return link;
}

/**
 * Montre les blocs du lien permanent là où l'appli s'installe, les laisse masqués ailleurs
 * @param {'android'|'computer'|null} platform
 * @param {ParentNode} [root]
 */
export function showAppLinks(platform, root = document) {
  const lang = getCurrentLanguage();
  for (const block of root.querySelectorAll(LINK_BLOCK)) {
    block.hidden = platform === null;
    if (platform === null) continue;
    block.querySelectorAll(BADGE_IMAGE).forEach(img => dressBadge(img, lang));
    const slot = block.querySelector(QR_SLOT);
    if (slot && platform === COMPUTER && !slot.firstElementChild) slot.appendChild(qrFigure());
  }
}

/** Les badges affichés (blocs et fenêtre) suivent la langue */
function followLanguage() {
  const lang = getCurrentLanguage();
  document.querySelectorAll(BADGE_IMAGE).forEach(img => dressBadge(img, lang));
}

/** Rend inerte tout ce qui n'est pas la fenêtre, et rend la liste à rétablir */
function makePageInert(layer) {
  const inerted = [];
  for (const child of document.body.children) {
    if (child === layer || child.hasAttribute('inert')) continue;
    child.setAttribute('inert', '');
    inerted.push(child);
  }
  return inerted;
}

/** Ferme la fenêtre, rétablit la page et rend le focus là où il était */
export function closeAnnouncement() {
  if (!current) return;
  const { layer, origin, inerted } = current;
  current = null;
  document.removeEventListener('keydown', closeOnEscape, true);
  layer.remove();
  for (const element of inerted) element.removeAttribute('inert');
  returnFocus(origin);
}

/**
 * Un clic voulu : au clavier (detail 0), ou d'un geste commencé dans la fenêtre ouverte
 * @param {MouseEvent} event
 * @returns {boolean}
 */
function isDeliberate(event) {
  return event.detail === 0 || current?.pressed === true;
}

/** Ferme la fenêtre sur un clic voulu */
function closeOnPress(event) {
  if (isDeliberate(event)) closeAnnouncement();
}

/** Échap ferme la fenêtre, et rien d'autre (Échap ramène sinon à « Qui joue ? ») */
function closeOnEscape(event) {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  closeAnnouncement();
}

/** Croix de fermeture, nommée pour les lecteurs d'écran */
function closeButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'android-announce-close';
  button.setAttribute('aria-label', translate('android_announce_close'));
  button.dataset.translateAriaLabel = 'android_announce_close';
  const icon = createIcon('x');
  if (icon) button.appendChild(icon);
  button.addEventListener('click', closeOnPress);
  return button;
}

/** L'icône de l'appli, telle qu'elle apparaît sur le téléphone (décorative) */
function appIcon() {
  const img = document.createElement('img');
  img.className = 'android-announce-icon';
  img.src = 'assets/icons/panda-128.png';
  img.srcset = 'assets/icons/panda-128.png 128w, assets/icons/panda-256.png 256w';
  img.sizes = '72px';
  img.width = 72;
  img.height = 72;
  img.alt = '';
  return img;
}

/**
 * La fenêtre : icône, titre, phrase, le code QR sur ordinateur, puis le badge et « Plus tard »
 * @param {'android'|'computer'} platform
 * @returns {{layer: HTMLElement, later: HTMLButtonElement}}
 */
function buildAnnouncement(platform) {
  const layer = document.createElement('div');
  layer.className = 'android-announce-layer';
  const scrim = document.createElement('div');
  scrim.className = 'android-announce-scrim';
  scrim.addEventListener('click', closeOnPress);
  const box = document.createElement('section');
  box.className = 'android-announce';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'android-announce-title');
  box.setAttribute('aria-describedby', 'android-announce-text');
  box.dataset.platform = platform;
  const title = translatedElement('h2', 'android_announce_title');
  title.id = 'android-announce-title';
  const text = translatedElement('p', 'android_announce_text');
  text.id = 'android-announce-text';
  const actions = document.createElement('div');
  actions.className = 'android-announce-actions';
  const link = badgeLink(getCurrentLanguage());
  link.addEventListener('click', event => {
    if (!isDeliberate(event)) {
      event.preventDefault();
      return;
    }
    // Le lien s'ouvre d'abord : retiré pendant son clic, il ne mènerait nulle part
    setTimeout(closeAnnouncement, 0);
  });
  const later = translatedElement('button', 'android_announce_later');
  later.type = 'button';
  later.className = 'btn btn-secondary';
  later.addEventListener('click', closeOnPress);
  actions.append(link, later);
  box.append(closeButton(), appIcon(), title, text);
  if (platform === COMPUTER) box.appendChild(qrFigure());
  box.appendChild(actions);
  layer.append(scrim, box);
  return { layer, later };
}

/**
 * Ouvre la fenêtre et place le focus sur « Plus tard », le bouton sans conséquence
 * @param {'android'|'computer'} platform
 */
export function openAnnouncement(platform) {
  if (current) return;
  const origin = document.activeElement;
  const { layer, later } = buildAnnouncement(platform);
  document.body.appendChild(layer);
  current = { layer, origin, inerted: makePageInert(layer), pressed: false };
  // Un geste commencé dans la fenêtre : les clics qui suivent sont voulus
  layer.addEventListener('pointerdown', () => current && (current.pressed = true), true);
  document.addEventListener('keydown', closeOnEscape, true);
  later.focus({ preventScroll: true });
}

/** Un champ où l'enfant écrit a le focus */
function isTyping() {
  const active = document.activeElement;
  return Boolean(active?.matches?.('input, textarea, select, [contenteditable="true"]'));
}

/**
 * La page est-elle libre pour l'annonce ? « Qui joue ? » affiché, sans partie, sans autre
 * fenêtre, et l'enfant n'a encore rien touché ni commencé à écrire
 * @returns {boolean}
 */
export function pageIsFree() {
  if (document.querySelector('.slide.active-slide')?.id !== 'slide0') return false;
  if (gameInProgress() || accessibilityManager.isDialogOpen()) return false;
  if (globalThis.navigator?.userActivation?.hasBeenActive === true) return false;
  return !isTyping();
}

/**
 * Au lancement : montre le lien permanent là où il a sa place, puis ouvre l'annonce si c'est
 * le moment
 * @param {Object} [deps] - Pour les tests
 * @param {Object} [deps.device] - Voir currentDevice
 * @param {Date} [deps.now]
 * @param {Object} [deps.storage] - js/core/storage.js
 * @returns {boolean} Vrai si l'annonce s'est ouverte
 */
export function initAndroidAppOffer({
  device = currentDevice(),
  now = new Date(),
  storage = Storage,
} = {}) {
  const platform = appOfferPlatform(device);
  showAppLinks(platform);
  followLanguageOnce();
  return announceIfDue(platform, { device, now, storage });
}

/** Les badges suivent la langue du jeu : un seul abonnement, même si le lancement se répète */
function followLanguageOnce() {
  if (followingLanguage) return;
  eventBus.on('languageChanged', followLanguage);
  followingLanguage = true;
}

/**
 * Ouvre l'annonce si c'est le moment : appareil concerné, avant la date de fin, jamais vue,
 * page libre (accueil, aucune partie, aucune fenêtre, aucun geste encore)
 * @returns {boolean} Vrai si l'annonce s'est ouverte
 */
function announceIfDue(platform, { device, now, storage }) {
  const announced = storage.get(ANNOUNCED_KEY, false) === true;
  if (!shouldAnnounce({ platform, now, announced, automated: device.automated })) return false;
  if (!pageIsFree()) return false;
  // Retenue avant de s'ouvrir : un navigateur qui refuse de l'écrire ne la reverra pas à
  // chaque visite
  if (!storage.trySet(ANNOUNCED_KEY, true)) return false;
  openAnnouncement(platform);
  return true;
}
