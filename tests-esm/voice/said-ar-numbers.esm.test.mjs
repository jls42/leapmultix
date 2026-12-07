/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Nombres arabes en toutes lettres (scripts/voice/said/ar-numbers.mjs).
// Les attendus sont écrits à la main, d'après la grammaire de l'arabe standard (forme en
// pause, sans voyelles brèves), PAS d'après la fonction. Ils vivent dans
// tests-esm/voice/fixtures/numbers-ar.json.
import assert from 'node:assert/strict';
import { test } from '@jest/globals';
import { numberWords } from '../../scripts/voice/said/ar-numbers.mjs';
import { assertNumberWords, assertRejectsBadNumbers } from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const TABLES = expectedTables('numbers-ar');
/** Un tableau [nombre, attendu] par forme du nombre */
const COUNTING = TABLES.take('counting');
const TENS = TABLES.take('tens');
const HUNDREDS = TABLES.take('hundreds');
const FEMININE = TABLES.take('feminine');
const FEMININE_HUNDREDS = TABLES.take('feminineHundreds');
const OBLIQUE = TABLES.take('oblique');
const FEMININE_OBLIQUE = TABLES.take('feminineOblique');
const CONSTRUCT = TABLES.take('construct');
const CONSTRUCT_OBLIQUE = TABLES.take('constructOblique');

const F = { gender: 'feminine' };
const OBL = { case: 'oblique' };
const F_OBL = { gender: 'feminine', case: 'oblique' };

/** Compare une liste [nombre, attendu] avec les mêmes options */
const checkAll = (pairs, options) => assertNumberWords(numberWords, pairs, options);

test('forme de comptage (défaut) : 0 à 20', () => {
  checkAll(COUNTING);
});

test('forme de comptage : dizaines, unités avant les dizaines', () => {
  checkAll(TENS);
});

test('forme de comptage : centaines et milliers', () => {
  checkAll(HUNDREDS);
});

test('devant un nom féminin : polarité de 3 à 10, accord de 1, 2, 11 et 12', () => {
  checkAll(FEMININE, F);
});

test('le genre ne touche ni les centaines ni les milliers', () => {
  checkAll(FEMININE_HUNDREDS, F);
});

test('cas oblique : 2, 12, dizaines, 200 et 2000', () => {
  checkAll(OBLIQUE, OBL);
  checkAll(FEMININE_OBLIQUE, F_OBL);
});

test('état construit : le ن de 200 et de 2000 tombe devant le nom compté', () => {
  checkAll(CONSTRUCT, { construct: true });
  checkAll(CONSTRUCT_OBLIQUE, { construct: true, case: 'oblique' });
});

test('la sortie ne porte ni voyelle brève, ni tanwin, ni tatweel, ni chiffre', () => {
  for (let n = 0; n <= 9999; n += 1) {
    for (const options of [{}, F, OBL, F_OBL, { construct: true }]) {
      const words = numberWords(n, options);
      assert.match(words, /^[ء-غف-ي ]+$/u, `${n} : « ${words} »`);
      assert.doesNotMatch(words, / {2}|^ | $| و(?: |$)/u, `${n} : espaces ou « و » isolé`);
    }
  }
});

test('hors de 0 à 9 999, ou non entier : erreur', () => {
  assertRejectsBadNumbers(numberWords);
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
