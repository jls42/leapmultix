// Texte dit en coréen : la phrase passée à speak(), où chaque nombre en chiffres est écrit en
// hangeul comme un locuteur le DIT à cet endroit.
//
// Pourquoi écrire les nombres : en chiffres, une synthèse doit deviner entre les deux séries du
// coréen. « 3개 » se dit « 세 개 » (série native, forme courte devant un compteur) et jamais
// « 삼 개 » ; « 3 곱하기 4 » se dit « 삼 곱하기 사 » (série sino-coréenne) et jamais « 셋 ».
// Écrit en lettres, le nombre n'a plus qu'une lecture.
//
// Trois règles, décidées par ce qui SUIT le nombre (ce qui précède ne change rien en coréen) :
// 1. un compteur de comptage collé au nombre (개, 명, 마리, 번 « fois », 칸, 자루, 모둠) : série
//    native devant compteur (한, 두, 세, 네… 스무), puis une espace, puis le compteur, comme
//    l'orthographe le veut quand le nombre est en lettres (« 3개를 » → « 세 개를 ») ;
// 2. « 단 » (la table : « 7단 ») : série sino-coréenne, puis une espace (« 칠 단 ») ;
// 3. tout le reste (calcul, résultat, réponse, « 32와 같을까요 ») : série sino-coréenne, rien
//    d'autre ne bouge.
// Un nombre hors de la portée de numberWords (au-delà de 9 999) reste en chiffres. La liste de
// tous les voisins d'un nombre dans le corpus, avec la décision prise pour chacun, est dans
// tests-esm/voice/said-ko.esm.test.mjs : un compteur nouveau (« 10문제 » se dit « 열 문제 ») y
// fait échouer un test tant qu'il n'est pas classé ici.
import { numberWords } from './ko-numbers.mjs';

/**
 * Compteurs qui demandent la série native. Dans le corpus dit, « 번 » ne suit un nombre qu'au
 * sens de « fois » (« 3번 뛰어요 ») ; au sens de « numéro » (« 3번 차선 », sino-coréen), il ne
 * sert qu'aux libellés de lecteur d'écran, jamais dits par cette voix.
 */
export const NATIVE_COUNTERS = Object.freeze(['마리', '자루', '모둠', '개', '명', '번', '칸']);

/** Compteurs qui gardent la série sino-coréenne : « 단 », la table de multiplication */
export const SINO_COUNTERS = Object.freeze(['단']);

const NATIVE = new Set(NATIVE_COUNTERS);
/** Compteurs reconnus, dans l'ordre où ils s'essaient */
const COUNTERS = [...NATIVE_COUNTERS, ...SINO_COUNTERS];
const MAX = 9999;

/** Un nombre en chiffres ; le compteur qui y est collé se lit dans la phrase (spelled) */
const NUMBER = /\d+/g;

/**
 * Un nombre en lettres, dans la série que choisit le compteur collé derrière lui. Le compteur
 * reste à sa place dans la phrase : seule une espace l'en sépare désormais.
 * @param {string} digits - Rendus tels quels si le nombre est hors de portée
 * @param {number} offset - Place du nombre dans la phrase
 * @param {string} source - La phrase
 * @returns {string}
 */
function spelled(digits, offset, source) {
  const n = Number(digits);
  if (n > MAX) return digits;
  const counter = COUNTERS.find(candidate => source.startsWith(candidate, offset + digits.length));
  if (!counter) return numberWords(n);
  const words = NATIVE.has(counter) ? numberWords(n, { counter: true }) : numberWords(n);
  return `${words} `;
}

/**
 * Une égalité dite, « 칠 곱하기 팔 답은 오십육 » : le calcul, « 답은 », puis le résultat seul en
 * fin de phrase, sans ponctuation
 */
const EQUALITY = /^(.*[^\s,]) 답은 ([가-힣]+)$/u;

/**
 * Texte envoyé à la synthèse pour une phrase de speak()
 * @param {string} text - Phrase telle que speak() la reçoit
 * @returns {string}
 */
export function said(text) {
  const spoken = String(text).replaceAll(NUMBER, spelled);
  // Le calcul et l'annonce du résultat sont deux groupes à l'oral : sans virgule, « 답은 »
  // s'accroche au dernier nombre du calcul ; sans point, un résultat d'une syllabe (구, 육, 오)
  // risque d'être avalé en fin de clip
  return spoken.replace(EQUALITY, '$1, 답은 $2.');
}
