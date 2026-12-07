// Nombres coréens en toutes lettres (한글), de 0 à 9 999, tels qu'on les DIT.
//
// Le coréen a deux séries de nombres :
// - la série sino-coréenne (일, 이, 삼… 십, 백, 천) : celle des CALCULS (« 칠 곱하기 팔 »), des
//   résultats, des tables (7단 : « 칠 단 »), des points (점), des secondes (초), des jours (일),
//   des niveaux (단계), des rangs (등), des numéros (3번 차선 : « 삼 번 ») ;
// - la série native (하나, 둘, 셋… 열, 스물… 아흔아홉) : celle des COMPTAGES devant un
//   compteur (개, 명, 마리, 번 « fois », 칸, 자루, 판, 묶음, 모둠, 상자). Devant le compteur,
//   1, 2, 3, 4 et 20 prennent une forme courte : 한, 두, 세, 네, 스무 (« 사과 세 개 »).
//
// La série native s'arrête à 99. Au-delà, les deux lectures existent (centaines sino-coréennes
// et reste natif : 144개 = « 백마흔네 개 » ; tout sino-coréen : « 백사십사 개 »), et la seconde
// domine quand le nombre grandit : c'est elle qui est rendue ici au-delà de 99, compteur ou non.
//
// Zéro se dit 영 dans un calcul (공 ne sert qu'à épeler un numéro, il n'est pas rendu ici).
// 십, 백 et 천 ne prennent jamais 일 devant eux : 10 = 십, 100 = 백, 1 000 = 천, 1 111 = 천백십일.
// Les nombres s'écrivent sans espace jusqu'à 9 999 (l'espace ne vient qu'aux 만, 10 000).

const SINO_DIGITS = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
/** Unités sino-coréennes, rangées par puissance de dix : 10⁰ (rien), 십, 백, 천 */
const SINO_UNITS = ['', '십', '백', '천'];

const NATIVE_ONES = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'];
/** Unités natives devant un compteur : 한 개, 두 명, 세 마리, 네 번 (5 à 9 ne changent pas) */
const NATIVE_ONES_BEFORE_COUNTER = [
  '',
  '한',
  '두',
  '세',
  '네',
  '다섯',
  '여섯',
  '일곱',
  '여덟',
  '아홉',
];
const NATIVE_TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];

const MAX = 9999;

/** Refuse tout ce qui n'est pas un entier de 0 à 9 999 */
function checked(n) {
  if (!Number.isInteger(n) || n < 0 || n > MAX) {
    throw new RangeError(`numberWords : entier de 0 à ${MAX} attendu, reçu ${n}`);
  }
  return n;
}

/** Un chiffre à sa place : « 삼백 », « 십 » (jamais « 일십 »), « 일 » à la place des unités */
function sinoPlace(digit, power) {
  if (digit === 0) return '';
  const head = digit === 1 && power > 0 ? '' : SINO_DIGITS.at(digit);
  return `${head}${SINO_UNITS.at(power)}`;
}

/** Série sino-coréenne, de 0 à 9 999 : 영, 일, 십일, 백팔, 천백십일, 구천구백구십구 */
function sinoWords(n) {
  if (n === 0) return '영';
  return [3, 2, 1, 0].map(power => sinoPlace(Math.floor(n / 10 ** power) % 10, power)).join('');
}

/** Série native, de 1 à 99 ; beforeCounter : forme courte devant un compteur (한, 두, 세, 네, 스무) */
function nativeBelowHundred(n, beforeCounter) {
  if (beforeCounter && n === 20) return '스무';
  const ones = beforeCounter ? NATIVE_ONES_BEFORE_COUNTER : NATIVE_ONES;
  return `${NATIVE_TENS.at(Math.floor(n / 10))}${ones.at(n % 10)}`;
}

/**
 * Série native, de 1 à 99 ; 0 et tout nombre au-delà de 99 restent sino-coréens (« 영 »,
 * « 백사십사 »), la lecture qui domine pour un grand nombre, même devant un compteur
 */
function nativeWords(n, beforeCounter) {
  if (n === 0 || n > 99) return sinoWords(n);
  return nativeBelowHundred(n, beforeCounter);
}

/**
 * Nombre entier de 0 à 9 999 en toutes lettres, tel qu'on le DIT dans un calcul.
 *
 * Sans option : série sino-coréenne, celle des opérations et des résultats
 * (`numberWords(56)` → « 오십육 », dans « 칠 곱하기 팔 답은 오십육 »).
 *
 * @param {number} n - Entier de 0 à 9 999
 * @param {Object} [options]
 * @param {boolean} [options.native=false] - Série coréenne native, forme isolée, celle qu'on
 *   dit en comptant ou en réponse à « 몇 개? » sans répéter le compteur : 하나, 둘, 셋, 스물.
 * @param {boolean} [options.counter=false] - Série native dans sa forme DEVANT un compteur
 *   (개, 명, 마리, 번 « fois », 칸, 자루, 판, 묶음, 모둠, 상자) : 한, 두, 세, 네, 스무, 스물한…
 *   jusqu'à 99 ; au-delà, série sino-coréenne.
 *   Cette option entraîne `native`. Le compteur lui-même n'est pas ajouté : l'appelant écrit
 *   `${numberWords(3, { counter: true })} 개` → « 세 개 ».
 * @returns {string}
 * @throws {RangeError} si n n'est pas un entier de 0 à 9 999
 */
export function numberWords(n, options = {}) {
  const value = checked(n);
  if (options.counter) return nativeWords(value, true);
  if (options.native) return nativeWords(value, false);
  return sinoWords(value);
}
