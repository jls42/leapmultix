/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Nombres japonais en toutes lettres (scripts/voice/said/ja-numbers.mjs).
// Les attendus sont écrits à la main, d'après la langue, jamais produits par la fonction.
// Ils vivent dans tests-esm/voice/fixtures/numbers-ja.json.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { numberWords } from '../../scripts/voice/said/ja-numbers.mjs';
import { assertNumberWords, assertRejectsBadNumbers } from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const TABLES = expectedTables('numbers-ja');

const PLAIN = TABLES.take('plain');

test('nombres dits dans un calcul, de 0 à 9 999', () => {
  assert.ok(PLAIN.length >= 60);
  assertNumberWords(numberWords, PLAIN);
});

test('zéro : « れい » par défaut, « ゼロ » sur demande', () => {
  assert.equal(numberWords(0), 'れい');
  assert.equal(numberWords(0, { zero: 'rei' }), 'れい');
  assert.equal(numberWords(0, { zero: 'zero' }), 'ゼロ');
  assert.equal(numberWords(0, { zero: 'zero', counter: 'ko' }), 'ゼロこ');
  // Une lecture inconnue est refusée, quel que soit le nombre
  assert.throws(() => numberWords(0, { zero: 'inconnu' }), RangeError);
  assert.throws(() => numberWords(7, { zero: 'inconnu' }), RangeError);
  assert.equal(numberWords(10, { zero: 'zero' }), 'じゅう');
});

const COUNTED = TABLES.take('counted');

test('nombre suivi de son compteur', () => {
  for (const [counter, n, words] of COUNTED) {
    assert.equal(numberWords(n, { counter }), words, `${n} ${counter}`);
  }
});

test('hors plage, non entier ou compteur inconnu : refus', () => {
  assertRejectsBadNumbers(numberWords);
  assert.throws(() => numberWords(3, { counter: 'mai' }), RangeError);
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
