/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Nombres coréens en toutes lettres (scripts/voice/said/ko-numbers.mjs).
// Les attendus sont écrits à la main, d'après la langue, jamais produits par la fonction.
// Ils vivent dans tests-esm/voice/fixtures/numbers-ko.json.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { numberWords } from '../../scripts/voice/said/ko-numbers.mjs';
import { assertNumberWords, assertRejectsBadNumbers } from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const TABLES = expectedTables('numbers-ko');

/** Série sino-coréenne (par défaut) : celle des calculs */
const SINO = new Map(TABLES.take('sino'));

/** Série native, forme isolée (하나, 둘, 셋…) */
const NATIVE = new Map(TABLES.take('native'));

/** Série native devant un compteur (한 개, 두 명, 세 마리, 네 번, 스무 개) */
const BEFORE_COUNTER = new Map(TABLES.take('beforeCounter'));

test('série sino-coréenne par défaut (calculs)', () => {
  assertNumberWords(numberWords, [...SINO]);
});

test('série native, forme isolée', () => {
  assertNumberWords(numberWords, [...NATIVE], { native: true });
});

test('série native devant un compteur', () => {
  assertNumberWords(numberWords, [...BEFORE_COUNTER], { counter: true });
  // « counter » entraîne « native » : le résultat ne dépend pas de native
  assertNumberWords(numberWords, [...BEFORE_COUNTER], { counter: true, native: true });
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
  assertRejectsBadNumbers(numberWords);
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
