// Texte dit en japonais : la phrase passée à speak() → le texte envoyé à la voix.
//
// Les chiffres laissent la lecture au hasard (« 4 » dit し ou よん, « 1こ » dit いちこ) : chaque
// nombre s'écrit donc en hiragana, dans la forme que son contexte demande (nombres.mjs).
// En japonais le nombre est collé à ce qui le suit ; c'est le CARACTÈRE suivant qui décide :
// - こ, 回, 人, 本, 羽 : un compteur, qui change la fin du nombre (いっこ, じゅっかい, ひとり,
//   さんぼん) et se dit avec lui : le compteur est rendu en hiragana lui aussi ;
// - « は » après une espace (les gabarits composés par le code, « 7 かける 8 は 56 ») : la
//   particule se recolle au nombre (« はちは »), comme on l'écrit, pour qu'elle se lise « wa » ;
// - « マス » et « グループ » : un et deux se comptent à la japonaise (ひとマス, ふたグループ), les
//   autres nombres se disent comme dans un calcul (さんマス) ; le mot reste en katakana ;
// - tout le reste (かける, たす, ひく, わる, になる, だよ, でわりきれる, のだん, « ！ », fin de
//   phrase) : le nombre se dit seul, comme dans un calcul. Le nom d'une table garde cette
//   lecture (« ななのだん », « きゅうのだん ») : l'école dit aussi « しちのだん » et « くのだん »,
//   mais annoncé seul par une voix, « しち » se confond avec « いち ».
// Trois réécritures de plus, pour la même raison (une seule lecture possible) :
// - un nombre en hiragana collé au mot qui le précède ne se distingue plus de lui : une espace
//   les sépare (« せいかいは はちだよ »), comme dans les textes en hiragana pour les enfants ;
// - de même après un nombre dit avec son compteur, quand un mot le suit (« にわ とまっている » :
//   sans l'espace, « にわとまって » s'entend « にわとり », la poule, ou « にわ », le jardin) ; le
//   suffixe « ずつ » et la particule « の » restent collés, comme on les dit ;
// - « 何 » devant un compteur s'écrit comme il se dit (なんこ, なんにん, なんわ, なんぼん, なんマス).
//
// Fonction pure et idempotente : le texte rendu ne contient plus ni chiffre ni « 何 » + compteur.

import { numberWords } from './ja-numbers.mjs';

/** Plus grand nombre que numberWords sait dire ; au-delà, le nombre reste en chiffres */
const MAX_NUMBER = 9999;

/** Compteur écrit après le nombre → option `counter` de numberWords */
const COUNTERS = new Map([
  ['こ', 'ko'],
  ['回', 'kai'],
  ['人', 'nin'],
  ['本', 'hon'],
  ['羽', 'wa'],
]);

/**
 * Mots comptés à la japonaise pour un et deux seulement : « ひとマス », « ふたマス », puis
 * « さんマス » ; de même « ひとグループ », « ふたグループ ». Le mot reste en katakana.
 */
const NATIVE_ONE_TWO = new Map([
  [1, 'ひと'],
  [2, 'ふた'],
]);
const COUNTED_IN_KATAKANA = new Set(['マス', 'グループ']);

/** « 何 » + compteur, tel qu'il se dit (何人 se lirait aussi なにじん, 何こ なにこ) */
const HOW_MANY = new Map([
  ['こ', 'なんこ'],
  ['人', 'なんにん'],
  ['羽', 'なんわ'],
  ['本', 'なんぼん'],
  ['マス', 'なんマス'],
]);

/**
 * Un nombre en chiffres et ce qui décide de sa lecture : un compteur collé, ou la particule
 * « は » des gabarits espacés (suivie d'une espace, de « ？ » ou de la fin de la phrase)
 */
const NUMBER_IN_CONTEXT = /(\d+)([こ回人本羽]|マス|グループ| は(?=[ ？]|$))?/gu;
const HOW_MANY_COUNTED = /何(こ|人|羽|本|マス)/gu;
/** Lettre (kana, kanji, « ー ») : collée devant un nombre en hiragana, elle le rendrait illisible */
const LETTER = /\p{L}/u;

/** Ce qui reste collé à un nombre et à son compteur : « ずつ » (chacun) et la particule « の » */
const GLUED_AFTER_COUNTER = /^(?:ずつ|の)/u;

/** Devant le mot réécrit : une espace s'il suit directement une lettre, rien sinon */
function gapBefore(source, offset) {
  return offset > 0 && LETTER.test(source.at(offset - 1)) ? ' ' : '';
}

/** Après un compteur dit : une espace si un mot le suit, sauf « ずつ » et « の » */
function gapAfterCounter(source, end) {
  const rest = source.slice(end);
  return LETTER.test(rest.at(0) ?? '') && !GLUED_AFTER_COUNTER.test(rest) ? ' ' : '';
}

/** Le nombre et sa suite, dits : compteur fondu dans le nombre, « は » recollé, ou nombre seul */
function spokenNumber(digits, suffix) {
  const n = Number(digits);
  const counter = COUNTERS.get(suffix);
  if (counter) return numberWords(n, { counter });
  const native = COUNTED_IN_KATAKANA.has(suffix) ? NATIVE_ONE_TWO.get(n) : undefined;
  return `${native ?? numberWords(n)}${suffix.trim()}`;
}

/** Remplace chaque nombre en chiffres par ses mots ; hors de portée, il reste en chiffres */
function spellNumbers(source) {
  return source.replaceAll(NUMBER_IN_CONTEXT, (match, digits, suffix = '', offset = 0) => {
    if (Number(digits) > MAX_NUMBER) return match;
    const after = COUNTERS.has(suffix) ? gapAfterCounter(source, offset + match.length) : '';
    return `${gapBefore(source, offset)}${spokenNumber(digits, suffix)}${after}`;
  });
}

/** « 何こ », « 何人 »… écrits comme ils se disent, séparés des mots qui les entourent */
function spellHowMany(source) {
  return source.replaceAll(HOW_MANY_COUNTED, (match, counter, offset) => {
    const after = gapAfterCounter(source, offset + match.length);
    return `${gapBefore(source, offset)}${HOW_MANY.get(counter)}${after}`;
  });
}

/**
 * Texte envoyé à la voix de synthèse pour une phrase de speak()
 * @param {string} text - Phrase telle que speak() la reçoit
 * @returns {string}
 */
export function said(text) {
  return spellHowMany(spellNumbers(String(text)));
}
