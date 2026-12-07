// Texte dit en japonais : la phrase passée à speak() → le texte envoyé à la voix.
//
// Un nombre SEUL reste en chiffres : la voix le lit comme dans un calcul (« 4 » よん, « 7 » なな,
// « 9 » きゅう, « 0 » ゼロ, « 7のだん » ななのだん) et le dit d'un trait. Écrit en hiragana, elle
// marquait une coupure dans le nombre (« にじゅう、きゅう ») et la transcription de contrôle
// n'entendait juste que 28 phrases sur 40, contre 39 en chiffres (essai du 7/12/2026).
// Un nombre suivi d'un COMPTEUR s'écrit en hiragana avec lui : en chiffres, la voix dit
// « じゅうこ » pour « 10こ » et lit « 羽 » « はね ». C'est le CARACTÈRE suivant qui décide :
// - こ, 回, 人, 本, 羽 : le compteur change la fin du nombre (いっこ, じゅっかい, ひとり, さんぼん)
//   et se dit avec lui : nombre et compteur sont rendus en hiragana (ja-numbers.mjs) ;
// - « マス » et « グループ » : un et deux se comptent à la japonaise (ひとマス, ふたグループ) ; les
//   autres nombres restent en chiffres (« 3マス ») ; le mot reste en katakana.
// Deux exceptions, entendues sur les clips de la voix le 7/12/2026 (écoute à l'aveugle, puis
// modèle qui transcrit en hiragana) :
// - « 18こ » : écrit « じゅうはっこ », le « は » du milieu était lu comme la particule
//   (« じゅうわっこ ») ; il s'écrit « 18個 », que la voix lit d'elle-même ;
// - « 11 » en tête de phrase, suivi d'une espace : dit à l'anglaise (« イレブン ») dans 24
//   phrases sur 129, et la transcription de contrôle l'écrit quand même « 11 » ; il s'écrit
//   « 十一 », toujours lu « じゅういち ».
// Trois réécritures de plus, pour qu'une seule lecture soit possible :
// - un nombre en hiragana collé au mot qui le précède ne se distingue plus de lui : une espace
//   les sépare, comme dans les textes en hiragana pour les enfants ;
// - de même après un nombre dit avec son compteur, quand un mot le suit (« にわ とまっている » :
//   sans l'espace, « にわとまって » s'entend « にわとり », la poule, ou « にわ », le jardin) ; le
//   suffixe « ずつ » et la particule « の » restent collés, comme on les dit ;
// - « 何 » devant un compteur s'écrit comme il se dit (なんこ, なんにん, なんわ, なんぼん, なんマス).
//
// Fonction pure et idempotente : le texte rendu ne contient plus ni nombre en chiffres devant
// un compteur, ni « 何 » + compteur.

import { numberWords } from './ja-numbers.mjs';

/** Plus grand nombre que numberWords sait dire ; au-delà, même devant un compteur, il reste en chiffres */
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

/** « 何 » + compteur, tel qu'il se dit (何人 se lirait aussi なにじん, 何こ なにこ) */
const HOW_MANY = new Map([
  ['こ', 'なんこ'],
  ['人', 'なんにん'],
  ['羽', 'なんわ'],
  ['本', 'なんぼん'],
  ['マス', 'なんマス'],
]);

/**
 * Un nombre en chiffres et, s'il le suit, son compteur ou un mot compté à la japonaise. Le
 * compteur est facultatif pour que le nombre se lise une seule fois : sans lui, rien ne change
 */
const NUMBER = /(\d+)([こ回人本羽]|マス|グループ)?/gu;
const HOW_MANY_COUNTED = /何(こ|人|羽|本|マス)/gu;
/** « 11 » qui ouvre la phrase, devant une espace (« 11 ひく 4 は 5 ») */
const LEADING_ELEVEN = /^11 /u;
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

/**
 * « こ » après un nombre fini par 8 au-delà de 8 (18, 28…) : en hiragana, « じゅうはっこ » porte
 * un « は » que la voix lit en particule ; le kanji du compteur lui laisse la lecture du nombre
 */
const KANJI_COUNTER_AFTER_EIGHT = '個';

/** Le nombre et son compteur, dits ; `null` quand le nombre reste en chiffres (« 3マス ») */
function spokenNumber(digits, suffix) {
  const n = Number(digits);
  if (suffix === 'こ' && n > 8 && n % 10 === 8) return `${digits}${KANJI_COUNTER_AFTER_EIGHT}`;
  const counter = COUNTERS.get(suffix);
  if (counter) return numberWords(n, { counter });
  const native = NATIVE_ONE_TWO.get(n);
  return native ? `${native}${suffix}` : null;
}

/** Écrit en hiragana chaque nombre suivi d'un compteur ; les autres restent en chiffres */
function spellNumbers(source) {
  return source.replaceAll(NUMBER, (match, digits, suffix, offset) => {
    // Un nombre seul reste en chiffres
    if (suffix === undefined) return match;
    const spoken = Number(digits) > MAX_NUMBER ? null : spokenNumber(digits, suffix);
    if (spoken === null) return match;
    const after = COUNTERS.has(suffix) ? gapAfterCounter(source, offset + match.length) : '';
    // Un nombre resté en chiffres (« 18個 ») n'a pas besoin d'espace devant lui
    const before = /^\d/u.test(spoken) ? '' : gapBefore(source, offset);
    return `${before}${spoken}${after}`;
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
  return spellHowMany(spellNumbers(String(text))).replace(LEADING_ELEVEN, '十一 ');
}
