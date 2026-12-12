/**
 * L'appli Android sur Google Play, vue du site : où le jeu en parle, et quand. Aucun accès au
 * DOM ni au stockage : tout se reçoit, pour être vérifié sans navigateur
 * (tests-esm/core/android-app.esm.test.mjs).
 * - Le lien vers la fiche (badge « Disponible sur Google Play ») : sur Android, où l'appli
 *   s'installe, et sur ordinateur, où un parent peut l'envoyer sur son téléphone. Jamais sur
 *   iPhone ni sur iPad, où il ne mène à rien d'utile, ni dans l'appli elle-même, qui embarque
 *   le site : l'appli se reconnaît comme au premier lancement (js/core/mainInit.js), par son
 *   plugin de voix (appVoice de js/core/app-voice.js).
 * - L'annonce de l'ouverture : aux mêmes endroits, une seule fois par navigateur, jusqu'au
 *   31 janvier 2027 inclus, jamais à un navigateur qui se dit piloté par un programme
 *   (navigator.webdriver : tests de bout en bout, outils de capture). Lighthouse ne se
 *   signale pas ainsi : il la voit.
 */
import { appVoice } from './app-voice.js';

/** Fiche de l'appli sur Google Play */
export const ANDROID_APP_URL = 'https://play.google.com/store/apps/details?id=org.jls42.leapmultix';

/**
 * Fin de l'annonce : le 1er février 2027 à 0 h, heure de l'appareil (mois comptés depuis 0).
 * Une date écrite « 2027-02-01 » se lirait en temps universel, une heure plus tôt en France.
 */
export const ANNOUNCE_END = new Date(2027, 1, 1);

/** Clé du stockage : l'annonce a déjà été montrée dans ce navigateur */
export const ANNOUNCED_KEY = 'androidAppAnnounced';

/** Où le lien a un sens : installer ici, ou depuis un ordinateur sur son téléphone */
export const ANDROID = 'android';
export const COMPUTER = 'computer';

/** Langues qui ont leur badge (assets/google-play/badge-<langue>.png), les 15 du jeu */
export const BADGE_LANGUAGES = new Set([
  'fr',
  'en',
  'es',
  'pt',
  'de',
  'it',
  'nl',
  'sv',
  'pl',
  'ro',
  'hi',
  'ar',
  'ja',
  'ko',
  'zh',
]);

/**
 * Badges dont le dessin est posé au milieu de l'image avec sa marge (les autres prennent toute
 * la largeur) : la feuille de style les agrandit d'autant, pour que tous les badges aient la
 * même hauteur visible (tests-esm/scripts/google-play-badges.test.mjs les mesure)
 */
export const INSET_BADGES = new Set(['en', 'ar']);

/** Langue du badge : celle du jeu, ou l'anglais pour une langue sans badge */
const badgeLanguage = lang => (BADGE_LANGUAGES.has(lang) ? lang : 'en');

/**
 * Adresse du badge de chaque langue, écrite d'avance : l'adresse rendue vient de cette table,
 * jamais de la langue reçue
 */
const BADGE_SOURCES = new Map(
  [...BADGE_LANGUAGES].map(code => [code, `assets/google-play/badge-${code}.png`])
);

/**
 * Adresse du badge d'une langue
 * @param {string} lang
 * @returns {string}
 */
export function badgeSource(lang) {
  return BADGE_SOURCES.get(badgeLanguage(lang));
}

/**
 * Cadrage du dessin dans l'image du badge, lu par la feuille de style
 * @param {string} lang
 * @returns {'inset'|'full'}
 */
export function badgeFrame(lang) {
  return INSET_BADGES.has(badgeLanguage(lang)) ? 'inset' : 'full';
}

const APPLE_MOBILE = /\b(?:iPhone|iPad|iPod)\b/;
const MAC = /\bMacintosh\b/;
const ANDROID_AGENT = /\bAndroid\b/i;

/**
 * iPhone, iPod ou iPad. Un iPad se présente comme un Mac : il s'en distingue par son écran
 * tactile (aucun Mac n'en a).
 * @param {{userAgent?: string, maxTouchPoints?: number}} device
 * @returns {boolean}
 */
export function isAppleMobile({ userAgent = '', maxTouchPoints = 0 } = {}) {
  if (APPLE_MOBILE.test(userAgent)) return true;
  return MAC.test(userAgent) && maxTouchPoints > 1;
}

/**
 * Où le jeu peut proposer l'appli
 * @param {{inApp: boolean, userAgent?: string, maxTouchPoints?: number}} device
 * @returns {'android'|'computer'|null} null : nulle part (appli, iPhone, iPad)
 */
export function appOfferPlatform({ inApp, userAgent = '', maxTouchPoints = 0 }) {
  if (inApp) return null;
  if (isAppleMobile({ userAgent, maxTouchPoints })) return null;
  return ANDROID_AGENT.test(userAgent) ? ANDROID : COMPUTER;
}

/**
 * L'appareil de la page : dans l'appli (son plugin de voix), et ce que dit le navigateur
 * @param {Object} [root]
 * @returns {{inApp: boolean, userAgent: string, maxTouchPoints: number, automated: boolean}}
 */
export function currentDevice(root = globalThis) {
  const nav = root?.navigator;
  return {
    inApp: Boolean(appVoice(root)),
    userAgent: String(nav?.userAgent ?? ''),
    maxTouchPoints: Number(nav?.maxTouchPoints ?? 0),
    automated: nav?.webdriver === true,
  };
}

/**
 * L'annonce peut-elle s'ouvrir ?
 * @param {Object} context
 * @param {'android'|'computer'|null} context.platform - Voir appOfferPlatform
 * @param {Date} context.now
 * @param {boolean} context.announced - Déjà montrée dans ce navigateur
 * @param {boolean} [context.automated] - Navigateur piloté par un programme
 * @returns {boolean}
 */
export function shouldAnnounce({ platform, now, announced, automated = false }) {
  if (platform === null || announced || automated) return false;
  return now.getTime() < ANNOUNCE_END.getTime();
}
