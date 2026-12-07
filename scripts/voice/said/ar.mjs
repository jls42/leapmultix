// Arabe (ar) : la phrase passée à speak() → le texte envoyé à la voix de synthèse.
//
// Une seule chose change : chaque nombre écrit en chiffres s'écrit en lettres, dans la forme que
// sa place demande. En chiffres, une voix arabe choisit le genre et le cas au hasard ; en
// lettres, il n'y a plus qu'une lecture. Quatre règles de contexte :
// 1. le GENRE vient du nom compté qui suit (ثلاثة صناديق, ثلاث تفاحات) ; sans nom compté, c'est
//    un calcul : forme de comptage ;
// 2. le CAS vient du mot qui précède : oblique après le mot d'une opération, après « يساوي »,
//    après une préposition ou un verbe dont le nombre est l'objet (يساوي عشرين) ; nominatif
//    ailleurs (عشرون ناقص…, عندي عشرون…) ;
// 3. exception : dans « كم يساوي 7 ضرب 8؟ », en tête de phrase, le nombre qui suit « يساوي »
//    est son SUJET : nominatif (pas dans la question à trou « 7 ضرب كم يساوي 56؟ ») ;
// 4. devant un nom compté, 200 et 2000 perdent leur ن (مئتا صندوق) : état construit.
// Et une réécriture hors nombres : cinq mots qu'une voix peut lire de travers faute de voyelles
// sont écrits voyellés (RESPELLED), pour la voix seule.
import { numberWords } from './ar-numbers.mjs';

/** Noms comptés masculins, sous toutes les formes qui suivent un nombre dans les énoncés */
const MASCULINE_NOUNS = [
  'صندوق',
  'صندوقًا',
  'صناديق',
  'طفل',
  'طفلًا',
  'أطفال',
  'عصفور',
  'عصفورًا',
  'عصافير',
  'بالون',
  'بالونًا',
  'بالونات',
  'قلم',
  'قلمًا',
  'أقلام',
  'صديق',
  'صديقًا',
  'أصدقاء',
];
/** Noms comptés féminins. Le genre est celui du SINGULIER (بالونات est masculin, plus haut) */
const FEMININE_NOUNS = [
  'تفاحة',
  'تفاحات',
  'مجموعة',
  'مجموعات',
  'قفزة',
  'قفزات',
  'خانة',
  'خانات',
  'قطعة',
  'قطع',
  'كرة',
  'كرات',
  'سلة',
  'سلال',
];
/** Mots qui suivent un nombre sans être un nom compté : le nombre garde la forme de comptage */
const PLAIN_FOLLOWERS = new Set(['ضرب', 'زائد', 'ناقص', 'قسمة', 'يساوي', 'يقبل']);
/**
 * Mots après lesquels le nombre est au cas oblique : le mot d'une opération (ضرب اثنين),
 * une préposition (على عشرين), un verbe ou son complément quand le nombre est l'objet
 * (آكل…, يقطع…, تعطي صديقك…, يقفز صاروخ… قفزات, أضيف إليها…).
 */
const OBLIQUE_AFTER = new Set([
  'ضرب',
  'زائد',
  'ناقص',
  'قسمة',
  'على',
  'في',
  'آكل',
  'يقطع',
  'صاروخ',
  'صديقك',
  'إليها',
  'أوزع',
  'نضع',
  'توزع',
]);
/** Mots après lesquels le nombre reste au nominatif : sujet, attribut, nombre cité seul */
const NOMINATIVE_AFTER = new Set([
  'عندي',
  'عندك',
  'هناك',
  'الغصن',
  'سلتي',
  'صندوق',
  'مجموعة',
  'يأتي',
  'ينفجر',
  'أيضًا',
  'هي',
  'نعم',
]);
const EQUALS = 'يساوي';
const HOW_MUCH = 'كم';

/**
 * Mots récrits pour la voix seule, voyellés : sans voyelles, « ضرب » peut être lu « ḍaraba »
 * (il a frappé), « قطع » « qaṭaʿa » (il a coupé), « صح » « ṣaḥḥa », et « المؤقت » se lit aussi
 * « al-mu'aqqat » (provisoire) alors que le mode Chrono est « al-mu'aqqit ». À confirmer à
 * l'écoute : une entrée retirée ici rend le mot tel qu'il est écrit dans le jeu.
 */
const RESPELLED = new Map([
  ['ضرب', 'ضَرْب'],
  ['قطع', 'قِطَع'],
  ['صح', 'صَحّ'],
  ['المؤقت', 'المُؤَقِّت'],
]);

const GENDER_OF = new Map([
  ...MASCULINE_NOUNS.map(word => [word, 'masculine']),
  ...FEMININE_NOUNS.map(word => [word, 'feminine']),
]);

/** Un nombre en chiffres, isolé : ni collé à une lettre ou à une voyelle, ni à un chiffre */
const LONE_NUMBER = /(?<![\p{L}\p{M}\p{N}])\d+(?![\p{L}\p{M}\p{N}])/gu;
/** Le mot qui suit le nombre après des espaces seulement (une ponctuation coupe le lien) */
const NEXT_WORD = /^[ \u00a0]+([\p{L}\p{M}]+)/u;
/** Les deux derniers mots avant le nombre, ponctuation et chiffres ignorés */
const PREVIOUS_WORDS = /[\p{L}\p{M}]+/gu;
/** Un mot arabe entier, voyelles comprises : un mot déjà voyellé n'est pas repris */
const WORD = /[\p{L}\p{M}]+/gu;

/** Mot qui suit directement le nombre, ou '' */
function nextWord(after) {
  return NEXT_WORD.exec(after)?.at(1) ?? '';
}

/** La phrase commence-t-elle par « كم يساوي », sans rien d'autre avant le nombre ? */
function isOpeningQuestion(words) {
  return words.length === 2 && words.at(0) === HOW_MUCH;
}

/**
 * Cas du nombre d'après les mots qui le précèdent
 * @param {string} before - Texte avant le nombre
 * @returns {'nominative'|'oblique'}
 */
function caseAfter(before) {
  const words = before.match(PREVIOUS_WORDS) ?? [];
  const last = words.at(-1) ?? '';
  // « كم يساوي 7 ضرب 8؟ » : en tête de phrase, le nombre est le SUJET de « يساوي ». Dans la
  // question à trou « 7 ضرب كم يساوي 56؟ », « كم » précède aussi « يساوي », mais 56 est l'objet
  if (last === EQUALS) return isOpeningQuestion(words) ? 'nominative' : 'oblique';
  return OBLIQUE_AFTER.has(last) ? 'oblique' : 'nominative';
}

/**
 * Un nombre en lettres, à sa place dans la phrase
 * @param {string} digits
 * @param {string} before - Texte qui précède le nombre
 * @param {string} after - Texte qui le suit
 * @returns {string} Les chiffres eux-mêmes si le nombre dépasse la portée de numberWords
 */
function numberInContext(digits, before, after) {
  const n = Number(digits);
  if (n > 9999) return digits;
  const gender = GENDER_OF.get(nextWord(after));
  const kase = caseAfter(before);
  // Sans nom compté : un calcul, forme de comptage ; le ن de 200 et de 2000 reste
  if (!gender) return numberWords(n, { case: kase });
  return numberWords(n, { gender, case: kase, construct: true });
}

/** Mots voyellés pour la voix (RESPELLED) ; un mot déjà voyellé ne correspond plus */
function respelled(text) {
  return text.replaceAll(WORD, word => RESPELLED.get(word) ?? word);
}

/**
 * Mots qui précèdent et qui suivent les nombres d'une phrase, pour vérifier qu'aucun voisin
 * du corpus n'est sans décision (tests-esm/voice/said-ar.esm.test.mjs)
 * @param {string} text
 * @returns {Array<{before: string, after: string}>}
 */
export function numberNeighbours(text) {
  const source = String(text);
  return [...source.matchAll(LONE_NUMBER)].map(match => ({
    before: (source.slice(0, match.index).match(PREVIOUS_WORDS) ?? []).at(-1) ?? '',
    after: nextWord(source.slice(match.index + match[0].length)),
  }));
}

/** Décision prise pour un mot qui suit un nombre, ou null s'il est inconnu */
export function followerDecision(word) {
  if (word === '') return 'fin ou ponctuation : forme de comptage';
  if (PLAIN_FOLLOWERS.has(word)) return 'pas un nom compté : forme de comptage';
  const gender = GENDER_OF.get(word);
  if (gender === 'masculine') return 'nom compté masculin';
  return gender === 'feminine' ? 'nom compté féminin' : null;
}

/** Décision prise pour un mot qui précède un nombre, ou null s'il est inconnu */
export function precederDecision(word) {
  if (word === '') return 'début de phrase : nominatif';
  if (word === EQUALS) return 'oblique, sauf « كم يساوي » en tête de phrase : nominatif';
  if (OBLIQUE_AFTER.has(word)) return 'oblique';
  return NOMINATIVE_AFTER.has(word) ? 'nominatif' : null;
}

/**
 * Texte envoyé à la synthèse pour une phrase de speak() : nombres en lettres selon leur
 * contexte, puis mots voyellés pour la voix. Pure et idempotente.
 * @param {string} text - Phrase telle que speak() la reçoit
 * @returns {string}
 */
export function said(text) {
  const source = String(text);
  const spelled = source.replaceAll(LONE_NUMBER, (digits, offset) =>
    numberInContext(digits, source.slice(0, offset), source.slice(offset + digits.length))
  );
  return respelled(spelled);
}

/**
 * La phrase a-t-elle un nombre accordé avec un nom compté (« ثلاث تفاحات », « ثلاثة صناديق ») ?
 * Whisper écrit ces nombres en chiffres, sans le genre : ces clips s'écoutent.
 * @param {string} text - Phrase telle que speak() la reçoit
 * @returns {boolean}
 */
export function hasCountedNumber(text) {
  return numberNeighbours(text).some(({ after }) => GENDER_OF.has(after));
}
