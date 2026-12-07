/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Nombres hindis en toutes lettres (scripts/voice/said/hi-numbers.mjs).
// Les attendus sont écrits à la main (connaissance de la langue), pas produits par la fonction.
// Ils vivent dans tests-esm/voice/fixtures/numbers-hi.json.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { numberWords } from '../../scripts/voice/said/hi-numbers.mjs';
import { assertNumberWords, assertRejectsBadNumbers } from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const TABLES = expectedTables('numbers-hi');

/** Valeur → mots attendus (une ligne par piège) */
const EXPECTED = new Map(TABLES.take('expected'));

test('au moins 60 valeurs, chacune avec ses mots attendus', () => {
  assert.ok(EXPECTED.size >= 60, `${EXPECTED.size} valeurs`);
  assertNumberWords(
    numberWords,
    [...EXPECTED].map(([n, words]) => [n, words.normalize('NFC')])
  );
});

test('explicitOne : « एक सौ » pour 100, sans effet ailleurs', () => {
  assert.equal(numberWords(100, { explicitOne: true }), 'एक सौ'.normalize('NFC'));
  assert.equal(numberWords(100, { explicitOne: false }), 'सौ');
  assert.equal(numberWords(101, { explicitOne: true }), numberWords(101));
  assert.equal(numberWords(1100, { explicitOne: true }), numberWords(1100));
  assert.equal(numberWords(7, { explicitOne: true }), 'सात');
});

test('de 0 à 9999 : un texte en devanagari, normalisé NFC, sans chiffre ni blanc en trop', () => {
  const seen = new Set();
  for (let n = 0; n <= 9999; n += 1) {
    const words = numberWords(n);
    assert.match(words, /^[ऀ-ॿ]+( [ऀ-ॿ]+)*$/u, `forme de ${n}`);
    assert.equal(words, words.normalize('NFC'), `NFC de ${n}`);
    assert.ok(!seen.has(words), `doublon : ${n} → ${words}`);
    seen.add(words);
  }
});

test('les 100 mots de 0 à 99 sont tous différents', () => {
  const words = Array.from({ length: 100 }, (_, n) => numberWords(n));
  assert.equal(new Set(words).size, 100);
});

test('hors de 0 à 9999, ou non entier : RangeError', () => {
  assertRejectsBadNumbers(numberWords);
});

test('hi.json : numbers.0 à numbers.100 disent la même chose que numberWords', () => {
  const file = 'assets/translations/hi.json';
  const { numbers } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const entries = Object.entries(numbers);
  assert.equal(entries.length, 101);
  for (const [key, word] of entries) assert.equal(word, numberWords(Number(key)), `numbers.${key}`);
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
