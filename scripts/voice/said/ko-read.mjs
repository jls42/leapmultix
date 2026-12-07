// Relecture d'un mot coréen pour la comparaison avec Whisper : le chemin inverse de said/ko.mjs.
//
// Le coréen colle le nombre à ce qui le suit (« 3개 », « 10일까요 », « 칠단 ») et écrit un nombre
// en lettres d'un seul tenant (« 칠천사십일 »). Un mot est donc découpé en nombres, rendus en
// chiffres, et en syllabes : les espaces, que Whisper place autrement que la phrase
// (« 나누어 떨어져요 » pour « 나누어떨어져요 »), ne comptent plus dans la ressemblance.
//
// Un nombre en lettres n'est lu que s'il est suivi de rien ou d'une suite attendue : un compteur
// du corpus, la particule « 와 » ou « 과 » de la question à trou (« 삼십이와 같을까요 »), ou un
// mot de calcul que Whisper aurait collé. Un mot ordinaire qui commence ainsi serait lu comme un
// nombre : « 사과 » (la pomme), seul du corpus dans ce cas, est écarté par FALSE_NUMBERS. La
// phrase et sa transcription passant par la même lecture, un mot lu à tort des deux côtés ne
// fausse rien.
import { numberWords } from './ko-numbers.mjs';
import { NATIVE_COUNTERS, SINO_COUNTERS, said } from './ko.mjs';

/**
 * Mots-nombres → valeur : série sino-coréenne de 0 à 9 999, série native de 1 à 99 dans ses deux
 * formes (isolée : 하나, 스물 ; devant un compteur : 한, 스무)
 */
const VALUES = new Map([
  ...Array.from({ length: 10000 }, (_, n) => [numberWords(n), n]),
  ...Array.from({ length: 99 }, (_, i) => [numberWords(i + 1, { native: true }), i + 1]),
  ...Array.from({ length: 99 }, (_, i) => [numberWords(i + 1, { counter: true }), i + 1]),
  // « 새 모둠 » : Whisper écrit ainsi « 세 » (trois), les deux voyelles se disant de même
  ['새', 3],
]);

/** Plus long mot-nombre : « 구천구백구십구 », sept syllabes */
const LONGEST = Math.max(...[...VALUES.keys()].map(word => word.length));

/** Ce qui peut suivre un nombre dans le même mot */
const TAILS = [
  ...NATIVE_COUNTERS,
  ...SINO_COUNTERS,
  '와',
  '과',
  '는',
  '은',
  '곱하기',
  '더하기',
  '빼기',
  '나누기',
];

/** Mots du corpus qui commencent comme un nombre suivi d'une suite attendue, et n'en sont pas */
const FALSE_NUMBERS = new Set(['사과']);

/**
 * Le nombre en tête d'un mot en hangeul et la suite qu'il laisse : le plus long d'abord, à
 * condition que la suite soit attendue
 * @param {string} word
 * @returns {{value: number, tail: string, rest: string}|null}
 */
function leadingNumber(word) {
  for (let size = Math.min(LONGEST, word.length); size >= 1; size -= 1) {
    const value = VALUES.get(word.slice(0, size));
    const after = word.slice(size);
    const tail = after === '' ? '' : TAILS.find(known => after.startsWith(known));
    if (value !== undefined && tail !== undefined) {
      return { value, tail, rest: after.slice(tail.length) };
    }
  }
  return null;
}

/**
 * Un morceau sans chiffre : nombres en lettres rendus en chiffres, le reste en syllabes
 * @param {string} word
 * @returns {string[]}
 */
function readLetters(word) {
  const found = [...FALSE_NUMBERS].some(known => word.startsWith(known))
    ? null
    : leadingNumber(word);
  if (!found) return [...word];
  return [String(found.value), ...found.tail, ...(found.rest ? readLetters(found.rest) : [])];
}

/**
 * Un mot de la phrase ou de la transcription, découpé pour la comparaison
 * @param {string} word - Mot sans ponctuation (« 10일까요 », « 열두 », « 칠천사십일 »)
 * @returns {string[]} nombres en chiffres et syllabes, dans l'ordre
 */
export function splitKorean(word) {
  return String(word)
    .split(/(\d+)/)
    .filter(Boolean)
    .flatMap(part => (/^\d+$/.test(part) ? [part] : readLetters(part)));
}

/** Consonnes initiales, voyelles et consonnes finales d'une syllabe, dans l'ordre d'Unicode */
const LEADS = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const VOWELS = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
const TAILS_OF_SYLLABLE = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
/** Première syllabe du hangeul, et nombre de syllabes par consonne initiale et par voyelle */
const FIRST_SYLLABLE = 0xac00;
const PER_LEAD = 588;
const PER_VOWEL = 28;
const SYLLABLES = 11172;

/**
 * Sons que la transcription ne sépare pas : consonne tendue et consonne simple (« 빼 », « 배 »),
 * « ㅔ » et « ㅐ », « ㅖ » et « ㅒ »
 */
const SAME_SOUND = new Map(
  Object.entries({ ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ', ㅔ: 'ㅐ', ㅖ: 'ㅒ' })
);
const sound = jamo => SAME_SOUND.get(jamo) ?? jamo;

/** Les sons d'une syllabe : consonne initiale (sauf « ㅇ », muet), voyelle, consonne finale */
function syllableSounds(character) {
  const rank = character.codePointAt(0) - FIRST_SYLLABLE;
  if (rank < 0 || rank >= SYLLABLES) return '';
  const lead = LEADS.at(Math.floor(rank / PER_LEAD));
  const vowel = VOWELS.at(Math.floor((rank % PER_LEAD) / PER_VOWEL));
  const tail = TAILS_OF_SYLLABLE.at(rank % PER_VOWEL);
  return `${lead === 'ㅇ' ? '' : sound(lead)}${sound(vowel)}${sound(tail)}`;
}

/**
 * Clé sonore d'un texte coréen : la suite de ses sons, sans espaces ni ponctuation, chaque
 * nombre en chiffres dit à sa place (said/ko.mjs). Deux textes de même clé se prononcent de
 * même : « 사십육 빼기 사 » et « 46백이사 », que Whisper écrit pour lui. Une syllabe qui finit par
 * une consonne devant une voyelle donne les mêmes sons que la consonne reportée (« 백이 »,
 * « 배기 »).
 * @param {string} text - Phrase, texte dit ou transcription
 * @returns {string}
 */
export function soundKey(text) {
  return [...said(text)].map(syllableSounds).join('');
}
