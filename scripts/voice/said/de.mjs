// Le « texte dit » allemand : la phrase passée à speak(), réécrite pour la voix de
// synthèse. Chaque nombre écrit en chiffres devient le mot qu'un locuteur DIT à cet endroit.
//
// Pourquoi en lettres : un nombre en chiffres laisse la voix choisir, et elle choisit mal là
// où l'allemand hésite. « 1 mal 7 » est lu « eins mal sieben » (on dit « ein mal sieben ») ;
// « ist 7. » en fin de phrase peut être lu comme un ordinal (« siebte ») ; « 7er-Reihe » peut
// être épelé. Écrit en lettres, un nombre ne se lit que d'une façon.
//
// Seul le nombre 1 change de forme (21 = « einundzwanzig » partout). Les énoncés du jeu sont
// écrits pour que le nombre devant un nom soit au nominatif, ou à l'accusatif d'un féminin ou
// d'un neutre : trois formes suffisent, « eine », « ein », « eins ». Fonction pure, sans autre
// dépendance que de-numbers.mjs.
import { numberWords } from './de-numbers.mjs';

/** Mots devant lesquels 1 se dit « eine » : noms féminins, et adjectifs d'un nom féminin */
export const BEFORE_FEMININE = new Set([
  'kiste',
  'kisten',
  'gruppe',
  'gruppen',
  'praline',
  'pralinen',
  'murmel',
  'murmeln',
  'schachtel',
  'schachteln',
  'rote',
  'blaue',
]);

/** « mal » : mot de la multiplication (« ein mal sieben », d'où « Einmaleins ») et nom « Mal » */
export const TIMES_WORD = 'mal';

/**
 * Noms devant lesquels 1 se dit « ein » : les neutres, et les masculins que les énoncés mettent
 * au nominatif (« Da ist 1 Luftballon », « liegt 1 Apfel »)
 */
export const BEFORE_EIN = new Set([
  'apfel',
  'äpfel',
  'vogel',
  'vögel',
  'luftballon',
  'luftballons',
  'kind',
  'kinder',
  'feld',
  'felder',
  'heft',
  'hefte',
  'gummibärchen',
  'körbchen',
]);

/**
 * Mots après lesquels le nombre garde sa forme de comptage, « eins » : ce ne sont pas des noms
 * comptés. La liste ne change rien au résultat ; elle dit qu'on a décidé (said.test.mjs refuse
 * tout mot du corpus qui suit un nombre sans figurer dans l'une des trois listes).
 */
export const AFTER_COUNT = new Set(['plus', 'minus', 'geteilt', 'ist', 'davon', 'teilbar']);

/** « 7er-Reihe » : le nom d'une table, que la voix risque d'épeler (« sieben E R Reihe ») */
const TABLE_NAME = /(?<![\p{L}\p{N}])(\d+)er-Reihe(?![\p{L}\p{N}])/gu;

/** Un nombre en chiffres, isolé : ni collé à une lettre, ni à un autre chiffre */
const LONE_NUMBER = /(?<![\p{L}\p{N}])\d+(?![\p{L}\p{N}])/gu;

/** Le mot qui suit le nombre, après une espace (« 3 Kisten » : « Kisten ») */
const NEXT_WORD = /^\s+(\p{L}+)/u;

/** Le nombre ouvre-t-il une phrase ? Début du texte, ou après un point, « ! » ou « ? » */
const SENTENCE_START = /(?:^|[.!?]\s+)$/u;

/** Plus grand nombre que numberWords sait écrire : au-delà, le nombre reste en chiffres */
const MAX = 9999;

const capitalized = word => `${word.charAt(0).toUpperCase()}${word.slice(1)}`;

/** Options de numberWords selon le mot qui suit le nombre */
function formBefore(nextWord) {
  if (nextWord === TIMES_WORD) return { form: 'times' };
  if (BEFORE_FEMININE.has(nextWord)) return { form: 'noun', gender: 'f' };
  if (BEFORE_EIN.has(nextWord)) return { form: 'noun', gender: 'n' };
  return { form: 'count' };
}

/** « 7er-Reihe » → « Siebenerreihe », « 1er-Reihe » → « Einerreihe » (jamais « Einser ») */
function tableName(match, digits) {
  const n = Number(digits);
  if (n > MAX) return match;
  const stem = n === 1 ? 'ein' : numberWords(n);
  return `${capitalized(stem)}erreihe`;
}

/** Un nombre isolé → son mot, accordé au mot suivant, avec une majuscule en tête de phrase */
function spelled(digits, offset, whole) {
  const n = Number(digits);
  if (n > MAX) return digits;
  const next = NEXT_WORD.exec(whole.slice(offset + digits.length));
  const word = numberWords(n, formBefore(next ? next.at(1).toLowerCase() : ''));
  return SENTENCE_START.test(whole.slice(0, offset)) ? capitalized(word) : word;
}

/**
 * Texte envoyé à la voix de synthèse pour une phrase de speak().
 * @param {string} text - Phrase du corpus, telle quelle
 * @returns {string} La même phrase, nombres en lettres ; inchangée si elle n'a pas de chiffre
 */
export function said(text) {
  return String(text).replaceAll(TABLE_NAME, tableName).replaceAll(LONE_NUMBER, spelled);
}

/** Le nombre 1 devant un nom féminin ou neutre de la liste, ou devant « mal » */
const COUNTED_ONE = /(?<![\p{L}\p{N}])1\s+(\p{L}+)/gu;

/**
 * La phrase a-t-elle un « 1 » accordé (« eine Kiste », « ein Apfel », « ein mal ») ? Whisper
 * l'écrit en chiffre ou « ein », sans dire lequel a été prononcé : ces clips s'écoutent.
 * @param {string} text - Phrase telle que speak() la reçoit
 * @returns {boolean}
 */
export function hasCountedOne(text) {
  return [...String(text).matchAll(COUNTED_ONE)].some(match =>
    ['times', 'noun'].includes(formBefore(match.at(1).toLowerCase()).form)
  );
}
