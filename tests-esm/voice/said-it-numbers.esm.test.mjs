/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Nombres italiens en toutes lettres (scripts/voice/said/it-numbers.mjs).
// Les attendus sont écrits à la main, d'après l'usage italien, pas d'après la fonction.
// Ils vivent dans tests-esm/voice/fixtures/numbers-it.json.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { numberWords, oneBefore } from '../../scripts/voice/said/it-numbers.mjs';
import { assertNumberWords, assertRejectsBadNumbers } from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const TABLES = expectedTables('numbers-it');

/** Nombres seuls, en un mot */
const WORDS = new Map(TABLES.take('words'));
/** Un tableau par règle de l'écriture en un mot : valeur → mots attendus */
const ELIDED = new Map(TABLES.take('elided'));
const THREES = new Map(TABLES.take('threes'));
const HUNDREDS = new Map(TABLES.take('hundreds'));
const THOUSANDS = new Map(TABLES.take('thousands'));

test('nombres seuls, en un mot', () => {
  assert.ok(WORDS.size >= 60);
  assertNumberWords(numberWords, [...WORDS]);
});

test('la dizaine perd sa voyelle devant « uno » et « otto »', () => {
  assertNumberWords(numberWords, [...ELIDED]);
});

test('« tre » prend un accent à la fin d’un nombre composé, et là seulement', () => {
  assertNumberWords(numberWords, [...THREES]);
});

test('« cento » perd sa voyelle devant « ottanta », pas devant « otto », « uno » ni « undici »', () => {
  assertNumberWords(numberWords, [...HUNDREDS]);
});

test('milliers : « mille » pour 1000, « -mila » ensuite, et « mille » ne perd jamais sa voyelle', () => {
  assertNumberWords(numberWords, [...THOUSANDS]);
});

test('entrées refusées', () => {
  assertRejectsBadNumbers(numberWords);
});

test('aucun mot ne garde un chiffre ni une espace, de 0 à 9 999, et aucun ne sert deux fois', () => {
  const seen = new Set();
  for (let n = 0; n <= 9999; n += 1) {
    const words = numberWords(n);
    assert.match(words, /^[a-zé]+$/, `nombre ${n}`);
    assert.ok(!seen.has(words), `doublon : ${words}`);
    seen.add(words);
  }
});

test('1 devant un nom masculin : « un », et « uno » devant s + consonne, z, gn, ps, pn, x, y, i + voyelle', () => {
  for (const noun of ['gruppo', 'bambino', 'salto', 'uccellino', 'altro', 'Albero', 'sasso'])
    assert.equal(oneBefore(noun, 'm'), 'un', noun);
  for (const noun of ['zaino', 'scoiattolo', 'Studente', 'gnomo', 'psicologo', 'pneumatico'])
    assert.equal(oneBefore(noun, 'm'), 'uno', noun);
  for (const noun of ['xilofono', 'yogurt', 'iato'])
    assert.equal(oneBefore(noun, 'm'), 'uno', noun);
});

test('1 devant un nom féminin : « una », et « un’ » devant une voyelle', () => {
  for (const noun of ['scatola', 'mela', 'casella', 'biglia', 'zebra', 'Stella'])
    assert.equal(oneBefore(noun, 'f'), 'una', noun);
  for (const noun of ['amica', 'arancia', 'Isola', 'oca', 'uva', 'èra'])
    assert.equal(oneBefore(noun, 'f'), "un'", noun);
});

test('1 devant un nom : nom ou genre refusés', () => {
  assert.throws(() => oneBefore('', 'm'), RangeError);
  assert.throws(() => oneBefore(null, 'm'), RangeError);
  assert.throws(() => oneBefore(7, 'f'), RangeError);
  assert.throws(() => oneBefore('mela', 'n'), RangeError);
  assert.throws(() => oneBefore('mela'), RangeError);
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
