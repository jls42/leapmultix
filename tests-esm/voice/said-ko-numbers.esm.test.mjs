/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Nombres coréens en toutes lettres (scripts/voice/said/ko-numbers.mjs).
// Les attendus sont écrits à la main, d'après la langue, jamais produits par la fonction.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { numberWords } from '../../scripts/voice/said/ko-numbers.mjs';

/** Série sino-coréenne (par défaut) : celle des calculs */
const SINO = new Map([
  [0, '영'],
  [1, '일'],
  [2, '이'],
  [3, '삼'],
  [4, '사'],
  [5, '오'],
  [6, '육'],
  [7, '칠'],
  [8, '팔'],
  [9, '구'],
  [10, '십'],
  [11, '십일'],
  [12, '십이'],
  [13, '십삼'],
  [14, '십사'],
  [15, '십오'],
  [16, '십육'],
  [17, '십칠'],
  [18, '십팔'],
  [19, '십구'],
  [20, '이십'],
  [21, '이십일'],
  [30, '삼십'],
  [36, '삼십육'],
  [42, '사십이'],
  [50, '오십'],
  [56, '오십육'],
  [60, '육십'],
  [66, '육십육'],
  [70, '칠십'],
  [71, '칠십일'],
  [77, '칠십칠'],
  [80, '팔십'],
  [81, '팔십일'],
  [90, '구십'],
  [91, '구십일'],
  [99, '구십구'],
  [100, '백'],
  [101, '백일'],
  [108, '백팔'],
  [110, '백십'],
  [111, '백십일'],
  [119, '백십구'],
  [120, '백이십'],
  [144, '백사십사'],
  [200, '이백'],
  [201, '이백일'],
  [210, '이백십'],
  [345, '삼백사십오'],
  [729, '칠백이십구'],
  [999, '구백구십구'],
  [1000, '천'],
  [1001, '천일'],
  [1010, '천십'],
  [1100, '천백'],
  [1111, '천백십일'],
  [2000, '이천'],
  [2026, '이천이십육'],
  [2213, '이천이백십삼'],
  [6006, '육천육'],
  [9000, '구천'],
  [9999, '구천구백구십구'],
]);

/** Série native, forme isolée (하나, 둘, 셋…) */
const NATIVE = new Map([
  [0, '영'],
  [1, '하나'],
  [2, '둘'],
  [3, '셋'],
  [4, '넷'],
  [5, '다섯'],
  [6, '여섯'],
  [7, '일곱'],
  [8, '여덟'],
  [9, '아홉'],
  [10, '열'],
  [11, '열하나'],
  [12, '열둘'],
  [13, '열셋'],
  [14, '열넷'],
  [15, '열다섯'],
  [19, '열아홉'],
  [20, '스물'],
  [21, '스물하나'],
  [22, '스물둘'],
  [30, '서른'],
  [40, '마흔'],
  [45, '마흔다섯'],
  [50, '쉰'],
  [56, '쉰여섯'],
  [60, '예순'],
  [70, '일흔'],
  [77, '일흔일곱'],
  [80, '여든'],
  [90, '아흔'],
  [99, '아흔아홉'],
  // Au-delà de 99 : la lecture sino-coréenne, celle qui domine pour un grand nombre
  [100, '백'],
  [101, '백일'],
  [120, '백이십'],
  [200, '이백'],
]);

/** Série native devant un compteur (한 개, 두 명, 세 마리, 네 번, 스무 개) */
const BEFORE_COUNTER = new Map([
  [1, '한'],
  [2, '두'],
  [3, '세'],
  [4, '네'],
  [5, '다섯'],
  [6, '여섯'],
  [9, '아홉'],
  [10, '열'],
  [11, '열한'],
  [12, '열두'],
  [13, '열세'],
  [14, '열네'],
  [15, '열다섯'],
  [20, '스무'],
  [21, '스물한'],
  [22, '스물두'],
  [23, '스물세'],
  [24, '스물네'],
  [25, '스물다섯'],
  [30, '서른'],
  [31, '서른한'],
  [40, '마흔'],
  [42, '마흔두'],
  [64, '예순네'],
  [99, '아흔아홉'],
  // Au-delà de 99 : « 백사십사 개 », pas « 백마흔네 개 »
  [100, '백'],
  [101, '백일'],
  [102, '백이'],
  [120, '백이십'],
  [121, '백이십일'],
  [144, '백사십사'],
  [1003, '천삼'],
]);

test('série sino-coréenne par défaut (calculs)', () => {
  for (const [n, words] of SINO) assert.equal(numberWords(n), words, `sino ${n}`);
});

test('série native, forme isolée', () => {
  for (const [n, words] of NATIVE) {
    assert.equal(numberWords(n, { native: true }), words, `natif ${n}`);
  }
});

test('série native devant un compteur', () => {
  for (const [n, words] of BEFORE_COUNTER) {
    assert.equal(numberWords(n, { counter: true }), words, `devant compteur ${n}`);
    // « counter » entraîne « native » : le résultat ne dépend pas de native
    assert.equal(numberWords(n, { counter: true, native: true }), words, `les deux options ${n}`);
  }
});

test('jamais 일 devant 십, 백, 천 ; jamais d’espace', () => {
  for (let n = 0; n <= 9999; n += 1) {
    const words = numberWords(n);
    assert.ok(!/일[십백천]/.test(words), `일 de trop dans ${n} : ${words}`);
    assert.ok(/^[가-힣]+$/.test(words), `autre chose que du hangeul dans ${n} : ${words}`);
  }
});

test('chaque nombre de 0 à 9 999 a une lecture sino-coréenne distincte', () => {
  const seen = new Set();
  for (let n = 0; n <= 9999; n += 1) seen.add(numberWords(n));
  assert.equal(seen.size, 10000);
});

test('hors plage ou non entier : erreur', () => {
  for (const bad of [-1, 10000, 1.5, Number.NaN, '7', null, undefined]) {
    assert.throws(() => numberWords(bad), RangeError, `accepté à tort : ${String(bad)}`);
  }
});
