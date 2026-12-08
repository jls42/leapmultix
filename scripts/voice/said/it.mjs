// Le « texte dit » italien : la phrase passée à speak(), réécrite pour la voix de synthèse là
// où un chiffre la laisserait choisir, et seulement là.
//
// « 1 » est le seul chiffre italien dont la lecture varie : « uno », « un », « una », « un' »,
// et « primo » quand un point le suit (« ne scoppia 1. »). Il s'écrit donc toujours en lettres
// (avis des deux relecteurs italophones du 7/12/2026) :
// - devant un nom, l'article indéfini : « 1 scatola » se dit « una scatola », « 1 gruppo » « un
//   gruppo », « ne arriva 1 altro » « un altro » ;
// - partout ailleurs, « uno » : dans un calcul, opérande ou résultat (« Uno per uno fa uno »,
//   « Quanto fa uno per 10? »), en réponse (« Sì, uno! », « La risposta giusta è uno. »), en
//   pronom (« ne mangio uno. », « ne dai uno al tuo amico »).
// Après un article élidé, le nombre s'écrit aussi en lettres, quel qu'il soit : collé à
// l'apostrophe, un chiffre peut casser l'élision (« Tabellina dell'otto », « dell'uno »).
//
// Tous les autres nombres restent en chiffres (« del 7 », « 10 per 7 fa 70 », « 21 caselle » lu
// « ventuno caselle », « 1001 ») : ils n'ont qu'une lecture, et l'essai du japonais (7/12/2026)
// a montré qu'un nombre seul en chiffres y était mieux dit, et mieux relu par la transcription
// de contrôle, qu'écrit en lettres. Aucun clip italien n'a encore été écouté. Fonction pure,
// sans autre dépendance que it-numbers.mjs.
import { numberWords, oneBefore } from './it-numbers.mjs';

/** Mots devant lesquels 1 se dit « una » : les noms féminins au singulier */
export const BEFORE_FEMININE = new Set(['scatola', 'mela', 'casella', 'biglia']);

/**
 * Mots devant lesquels 1 se dit « un » : les noms masculins au singulier, et « altro », qui
 * n'est pas un nom mais prend l'article (« ne arriva un altro », « ne aggiungo un altro » :
 * un oiseau, un chocolat, tous deux masculins)
 */
export const BEFORE_MASCULINE = new Set([
  'gruppo',
  'bambino',
  'salto',
  'uccellino',
  'cioccolatino',
  'palloncino',
  'pastello',
  'biscotto',
  'altro',
]);

/** Noms au pluriel : le nombre qui les précède n'est jamais 1, il reste en chiffres */
export const PLURALS = new Set([
  'scatole',
  'mele',
  'caselle',
  'biglie',
  'gruppi',
  'bambini',
  'salti',
  'uccellini',
  'cioccolatini',
  'palloncini',
  'pastelli',
  'biscotti',
]);

/**
 * Mots qui ne sont pas des noms comptés : devant eux, 1 se dit « uno » (« uno per 7 », « uno
 * fa », « ne dai uno al tuo amico ») et tout autre nombre reste en chiffres (« 1001 è
 * divisibile »). Comme PLURALS, la liste ne change rien au résultat ; elle dit qu'on a décidé
 * (said-it.esm.test.mjs refuse tout mot du corpus qui suit un nombre sans figurer dans une liste).
 */
export const AFTER_COUNT = new Set(['per', 'più', 'meno', 'diviso', 'fa', 'è', 'al']);

/** Le nombre 1 isolé (ni « 21 », ni « 1000 ») suivi d'un mot : l'espace et le mot sont capturés */
const ONE_BEFORE_WORD = /(?<![\p{L}\p{N}])1(\s+)(\p{L}+)/gu;

/**
 * Le nombre 1 isolé qui reste : ni « 10 », ni « 21 », ni une partie de « 1,5 » ou de « 1.000 »
 */
const LONE_ONE = /(?<![\p{L}\p{N}]|\d[.,])1(?![\p{L}\p{N}]|[.,]\d)/gu;

/** Un nombre collé à l'apostrophe d'un article élidé : « dell'8 », « l'11 », « all’1 » */
const AFTER_ELISION = /(?<=\p{L}['’])\d+(?![\p{L}\p{N}]|[.,]\d)/gu;

/** Plus grand nombre que numberWords sait écrire : au-delà, le nombre reste en chiffres */
const MAX = 9999;

/** Le nombre ouvre-t-il une phrase ? Début du texte, ou après un point, « ! » ou « ? » */
const SENTENCE_START = /(?:^|[.!?]\s+)$/u;

const capitalized = word => `${word.charAt(0).toUpperCase()}${word.slice(1)}`;

/** Genre du mot qui suit le nombre 1, s'il en appelle l'article ; sinon undefined */
function genderOf(nextWord) {
  const word = nextWord.toLowerCase();
  if (BEFORE_FEMININE.has(word)) return 'f';
  return BEFORE_MASCULINE.has(word) ? 'm' : undefined;
}

/** « 1 scatola » → « una scatola », « 1 gruppo » → « un gruppo » ; tout autre mot : inchangé */
function counted(match, space, nextWord, offset, whole) {
  const gender = genderOf(nextWord);
  if (!gender) return match;
  const article = oneBefore(nextWord, gender);
  const head = SENTENCE_START.test(whole.slice(0, offset)) ? capitalized(article) : article;
  // « un' » se colle au nom : « un'amica »
  return `${head}${article.endsWith("'") ? '' : space}${nextWord}`;
}

/** « dell'8 » → « dell'otto », « dell'1 » → « dell'uno » ; un nombre trop grand reste en chiffres */
function elided(digits) {
  const n = Number(digits);
  return n > MAX ? digits : numberWords(n);
}

/** Un « 1 » isolé → « uno », avec une majuscule en tête de phrase */
function counting(_match, offset, whole) {
  return SENTENCE_START.test(whole.slice(0, offset)) ? 'Uno' : 'uno';
}

/**
 * Texte envoyé à la voix de synthèse pour une phrase de speak().
 * @param {string} text - Phrase du corpus, telle quelle
 * @returns {string} La même phrase, « 1 » et le nombre d'un article élidé écrits en lettres
 */
export function said(text) {
  return String(text)
    .replaceAll(AFTER_ELISION, elided)
    .replaceAll(ONE_BEFORE_WORD, counted)
    .replaceAll(LONE_ONE, counting);
}

/**
 * La phrase a-t-elle un « 1 » dit en article (« una scatola », « un gruppo », « un altro ») ?
 * La comparaison lit « un », « una » et « uno » comme le même nombre : ces clips s'écoutent.
 * Un « uno » de calcul n'en fait pas partie : il n'a ni genre ni élision à vérifier.
 * @param {string} text - Phrase telle que speak() la reçoit
 * @returns {boolean}
 */
export function hasCountedOne(text) {
  return [...String(text).matchAll(ONE_BEFORE_WORD)].some(match => Boolean(genderOf(match.at(2))));
}
