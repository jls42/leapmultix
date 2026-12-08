/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Nombres allemands en toutes lettres (scripts/voice/said/de-numbers.mjs).
// Les attendus sont écrits à la main, d'après l'usage allemand (Duden), pas d'après la fonction.
// Ils vivent dans tests-esm/voice/fixtures/numbers-de.json.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { numberWords } from '../../scripts/voice/said/de-numbers.mjs';
import { assertNumberWords, assertRejectsBadNumbers } from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const TABLES = expectedTables('numbers-de');

/** Nombres seuls, forme de comptage (défaut) */
const COUNT = new Map(TABLES.take('count'));
/** 1 devant un nom : [genre, cas, article attendu, exemple] */
const NOUN_ARTICLE = TABLES.take('nounArticle');
/** Pièges des nombres en un mot : valeur → mots attendus */
const TRAPS = new Map(TABLES.take('traps'));

test('nombres seuls, forme de comptage', () => {
  assert.ok(COUNT.size >= 60);
  assertNumberWords(numberWords, [...COUNT]);
});

test('1 devant « mal » : ein', () => {
  assert.equal(numberWords(1, { form: 'times' }), 'ein');
  assert.equal(numberWords(2, { form: 'times' }), 'zwei');
  assert.equal(numberWords(21, { form: 'times' }), 'einundzwanzig');
  assert.equal(numberWords(101, { form: 'times' }), 'hunderteins');
});

test('1 devant un nom : article selon le genre et le cas', () => {
  const noun = (gender, grammaticalCase) =>
    numberWords(1, { form: 'noun', gender, case: grammaticalCase });
  assert.equal(numberWords(1, { form: 'noun' }), 'ein');
  for (const [gender, grammaticalCase, article] of NOUN_ARTICLE) {
    assert.equal(noun(gender, grammaticalCase), article, `${gender} ${grammaticalCase}`);
  }
});

test('devant un nom, seul le nombre 1 change', () => {
  assert.equal(numberWords(2, { form: 'noun', gender: 'f', case: 'acc' }), 'zwei');
  assert.equal(numberWords(21, { form: 'noun', gender: 'f', case: 'acc' }), 'einundzwanzig');
  assert.equal(numberWords(31, { form: 'noun', gender: 'm', case: 'dat' }), 'einunddreißig');
  assert.equal(numberWords(101, { form: 'noun', gender: 'f' }), 'hunderteins');
  assert.equal(numberWords(0, { form: 'noun', gender: 'f' }), 'null');
});

test('forme appuyée : einhundert, eintausend', () => {
  assert.equal(numberWords(100, { explicitOne: true }), 'einhundert');
  assert.equal(numberWords(101, { explicitOne: true }), 'einhunderteins');
  assert.equal(numberWords(144, { explicitOne: true }), 'einhundertvierundvierzig');
  assert.equal(numberWords(1000, { explicitOne: true }), 'eintausend');
  assert.equal(numberWords(1100, { explicitOne: true }), 'eintausendeinhundert');
  assert.equal(numberWords(200, { explicitOne: true }), 'zweihundert');
  assert.equal(numberWords(1, { explicitOne: true }), 'eins');
});

test('pièges : huit et ses « t », irrégularités après « tausend », nombres qui ressemblent à une année', () => {
  assertNumberWords(numberWords, [...TRAPS]);
  assert.equal(numberWords(1001, { explicitOne: true }), 'eintausendeins');
});

test('options refusées : forme inconnue, options qui ne sont pas un objet', () => {
  assert.throws(() => numberWords(1, { form: 'invalid' }), RangeError);
  assert.throws(() => numberWords(7, { form: 'invalid' }), RangeError);
  assert.throws(() => numberWords(1, null), RangeError);
  assert.throws(() => numberWords(1, 'noun'), RangeError);
});

test('entrées refusées', () => {
  assertRejectsBadNumbers(numberWords);
  assert.throws(() => numberWords(1, { form: 'noun', gender: 'x' }), RangeError);
  assert.throws(() => numberWords(1, { form: 'noun', case: 'voc' }), RangeError);
});

test('aucun mot ne garde un chiffre ni une espace, de 0 à 9 999', () => {
  const seen = new Set();
  for (let n = 0; n <= 9999; n += 1) {
    const words = numberWords(n);
    assert.match(words, /^[a-zäöüß]+$/, `nombre ${n}`);
    assert.ok(!seen.has(words), `doublon : ${words}`);
    seen.add(words);
  }
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
