/**
 * Les langues du jeu, en un seul endroit : code, nom écrit dans la langue elle-même, sens de
 * lecture et langue demandée à la voix de l'appareil. Tout ce qui énumère les langues (barre
 * du haut, choix de la première langue, traductions à charger) lit cette liste.
 * Sans dépendance : lu au tout début du démarrage, et par les scripts sous Node.
 *
 * Une langue de plus : une entrée ici, son fichier `assets/translations/<code>.json`, puis
 * les tests disent ce qui manque encore.
 */

/**
 * @typedef {Object} GameLanguage
 * @property {string} code - Deux lettres, nom du fichier de traduction
 * @property {string} name - Nom de la langue, dans sa propre écriture
 * @property {'ltr'|'rtl'} dir - Sens de lecture
 * @property {string} speech - Langue demandée à la voix de l'appareil (BCP 47)
 * @property {boolean} [recorded] - Vrai quand le jeu a une voix enregistrée dans cette langue
 *   (scripts/voice/voices.json) ; sinon c'est la voix de l'appareil qui lit
 */

/** @type {readonly GameLanguage[]} */
export const LANGUAGES = Object.freeze(
  [
    { code: 'fr', name: 'Français', dir: 'ltr', speech: 'fr-FR', recorded: true },
    { code: 'en', name: 'English', dir: 'ltr', speech: 'en-US', recorded: true },
    { code: 'es', name: 'Español', dir: 'ltr', speech: 'es-ES', recorded: true },
    { code: 'pt', name: 'Português', dir: 'ltr', speech: 'pt-BR', recorded: true },
    { code: 'de', name: 'Deutsch', dir: 'ltr', speech: 'de-DE' },
    { code: 'it', name: 'Italiano', dir: 'ltr', speech: 'it-IT' },
    { code: 'nl', name: 'Nederlands', dir: 'ltr', speech: 'nl-NL' },
    { code: 'sv', name: 'Svenska', dir: 'ltr', speech: 'sv-SE' },
    { code: 'pl', name: 'Polski', dir: 'ltr', speech: 'pl-PL' },
    { code: 'ro', name: 'Română', dir: 'ltr', speech: 'ro-RO' },
    { code: 'hi', name: 'हिन्दी', dir: 'ltr', speech: 'hi-IN' },
    { code: 'ar', name: 'العربية', dir: 'rtl', speech: 'ar-SA' },
    { code: 'ja', name: '日本語', dir: 'ltr', speech: 'ja-JP' },
    { code: 'ko', name: '한국어', dir: 'ltr', speech: 'ko-KR' },
    { code: 'zh', name: '中文', dir: 'ltr', speech: 'zh-CN' },
  ].map(Object.freeze)
);

/** Codes des langues du jeu, dans l'ordre de la liste */
export const LANGUAGE_CODES = Object.freeze(LANGUAGES.map(language => language.code));

/** Langue d'origine du jeu : celle d'une demande que le jeu ne connaît pas */
export const DEFAULT_LANGUAGE = 'fr';

const BY_CODE = new Map(LANGUAGES.map(language => [language.code, language]));

/**
 * Code de langue d'une étiquette quelconque (« pt-BR », « FR », « zh-Hans-CN »)
 * @param {unknown} tag
 * @returns {string} Deux lettres en minuscules, ou une chaîne vide
 */
export function languageCode(tag) {
  return typeof tag === 'string' ? tag.toLowerCase().split('-')[0] : '';
}

/**
 * Vrai si le jeu existe dans cette langue
 * @param {unknown} tag - « de », « de-AT »…
 * @returns {boolean}
 */
export function isGameLanguage(tag) {
  return BY_CODE.has(languageCode(tag));
}

/**
 * La langue du jeu qui répond à une demande : la sienne si le jeu l'a, sinon le français
 * @param {unknown} tag - « fr », « pt-BR », ou n'importe quoi d'autre
 * @returns {GameLanguage}
 */
export function gameLanguage(tag) {
  return BY_CODE.get(languageCode(tag)) ?? BY_CODE.get(DEFAULT_LANGUAGE);
}

/**
 * Vrai si le jeu a une voix enregistrée dans cette langue. Sinon il lit avec la voix de
 * l'appareil, et l'appli n'a aucune voix à y télécharger.
 * @param {unknown} tag - « pt », « pt-BR »…
 * @returns {boolean}
 */
export function hasRecordedVoice(tag) {
  return BY_CODE.get(languageCode(tag))?.recorded === true;
}

/** Marques d'isolement du sens d'écriture (Unicode) : début d'un passage de gauche à droite, fin */
const LTR_ISOLATE = '\u2066';
const POP_ISOLATE = '\u2069';

/** Un terme d'un calcul : un nombre, ou le « ? » d'une question à trou */
const OPERAND = /\d+|\?/y;
/** Un signe entre deux termes, avec ou sans espace (insécable ou non) de chaque côté */
const SIGN = /[\u00a0 ]?[×+−÷=][\u00a0 ]?/y;

/**
 * Place qui suit ce motif s'il se trouve exactement ici
 * @param {RegExp} pattern - Motif collant (drapeau y)
 * @param {string} text
 * @param {number} at
 * @returns {number} -1 s'il n'y est pas
 */
function endOf(pattern, text, at) {
  pattern.lastIndex = at;
  return pattern.test(text) ? pattern.lastIndex : -1;
}

/**
 * Place qui suit « signe puis terme » (« × 8 », « = 24 ») s'ils se trouvent ici
 * @param {string} text
 * @param {number} at
 * @returns {number} -1 s'ils n'y sont pas
 */
function endOfStep(text, at) {
  const afterSign = endOf(SIGN, text, at);
  return afterSign === -1 ? -1 : endOf(OPERAND, text, afterSign);
}

/**
 * Fin du calcul qui commence ici : un terme, puis au moins un « signe, terme »
 * (« 3 × 8 = 24 », « 2 + 4 = 6 », « 7 × ? = 56 »)
 * @param {string} text
 * @param {number} start
 * @returns {number} -1 quand aucun calcul ne commence ici
 */
function calculationEnd(text, start) {
  const afterFirst = endOf(OPERAND, text, start);
  if (afterFirst === -1) return -1;
  let end = -1;
  let next = endOfStep(text, afterFirst);
  while (next !== -1) {
    end = next;
    next = endOfStep(text, end);
  }
  return end;
}

/**
 * Garde chaque calcul d'une phrase dans son sens d'écriture, de gauche à droite : dans une
 * langue qui se lit de droite à gauche, « 3 × 8 = 24 » s'afficherait sinon « 24 = 8 × 3 ».
 * @param {string} text
 * @returns {string}
 */
export function isolateCalculations(text) {
  let isolated = '';
  let at = 0;
  while (at < text.length) {
    const end = calculationEnd(text, at);
    // Pas de calcul ici : le nombre entier, ou le caractère, passe tel quel
    const next = end === -1 ? Math.max(endOf(OPERAND, text, at), at + 1) : end;
    const piece = text.slice(at, next);
    isolated += end === -1 ? piece : `${LTR_ISOLATE}${piece}${POP_ISOLATE}`;
    at = next;
  }
  return isolated;
}

/**
 * Retire les marques d'isolement : un texte lu à voix haute ou comparé ne les porte pas
 * @param {string} text
 * @returns {string}
 */
export function stripDirectionMarks(text) {
  return text.replaceAll(/[\u2066-\u2069]/g, '');
}
