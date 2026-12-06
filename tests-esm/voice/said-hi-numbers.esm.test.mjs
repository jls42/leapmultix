/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Nombres hindis en toutes lettres (scripts/voice/said/hi-numbers.mjs).
// Les attendus sont écrits à la main (connaissance de la langue), pas produits par la fonction.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { numberWords } from '../../scripts/voice/said/hi-numbers.mjs';

/** Valeur → mots attendus (une ligne par piège) */
const EXPECTED = new Map([
  [0, 'शून्य'],
  [1, 'एक'],
  [2, 'दो'],
  [3, 'तीन'],
  [4, 'चार'],
  [5, 'पाँच'],
  [6, 'छह'],
  [7, 'सात'],
  [8, 'आठ'],
  [9, 'नौ'],
  [10, 'दस'],
  [11, 'ग्यारह'],
  [12, 'बारह'],
  [13, 'तेरह'],
  [14, 'चौदह'],
  [15, 'पंद्रह'],
  [16, 'सोलह'],
  [17, 'सत्रह'],
  [18, 'अठारह'],
  [19, 'उन्नीस'],
  [20, 'बीस'],
  [21, 'इक्कीस'],
  [22, 'बाईस'],
  [23, 'तेईस'],
  [24, 'चौबीस'],
  [25, 'पच्चीस'],
  [27, 'सत्ताईस'],
  [28, 'अट्ठाईस'],
  // Les « un de moins que la dizaine » : उन- + dizaine suivante, sauf 89 et 99
  [29, 'उनतीस'],
  [39, 'उनतालीस'],
  [49, 'उनचास'],
  [59, 'उनसठ'],
  [69, 'उनहत्तर'],
  [79, 'उन्नासी'],
  [89, 'नवासी'],
  [99, 'निन्यानवे'],
  [30, 'तीस'],
  [32, 'बत्तीस'],
  [33, 'तैंतीस'],
  [35, 'पैंतीस'],
  [36, 'छत्तीस'],
  [37, 'सैंतीस'],
  [38, 'अड़तीस'],
  [40, 'चालीस'],
  [42, 'बयालीस'],
  [44, 'चवालीस'],
  [45, 'पैंतालीस'],
  [48, 'अड़तालीस'],
  [50, 'पचास'],
  [51, 'इक्यावन'],
  [53, 'तिरपन'],
  [54, 'चौवन'],
  [55, 'पचपन'],
  [56, 'छप्पन'],
  [58, 'अट्ठावन'],
  [60, 'साठ'],
  [63, 'तिरसठ'],
  [64, 'चौंसठ'],
  [66, 'छियासठ'],
  [67, 'सड़सठ'],
  [68, 'अड़सठ'],
  [70, 'सत्तर'],
  [71, 'इकहत्तर'],
  [72, 'बहत्तर'],
  [73, 'तिहत्तर'],
  [74, 'चौहत्तर'],
  [75, 'पचहत्तर'],
  [76, 'छिहत्तर'],
  [77, 'सतहत्तर'],
  [78, 'अठहत्तर'],
  [80, 'अस्सी'],
  [81, 'इक्यासी'],
  [82, 'बयासी'],
  [83, 'तिरासी'],
  [84, 'चौरासी'],
  [85, 'पचासी'],
  [86, 'छियासी'],
  [87, 'सत्तासी'],
  [88, 'अट्ठासी'],
  [90, 'नब्बे'],
  [91, 'इक्यानवे'],
  [92, 'बानवे'],
  [93, 'तिरानवे'],
  [94, 'चौरानवे'],
  [95, 'पंचानवे'],
  [96, 'छियानवे'],
  [97, 'सत्तानवे'],
  [98, 'अट्ठानवे'],
  // Cent et au-delà : « सौ » seul pour 100, « एक सौ … » ensuite, aucun mot de liaison
  [100, 'सौ'],
  [101, 'एक सौ एक'],
  [108, 'एक सौ आठ'],
  [110, 'एक सौ दस'],
  [111, 'एक सौ ग्यारह'],
  [119, 'एक सौ उन्नीस'],
  [120, 'एक सौ बीस'],
  [144, 'एक सौ चवालीस'],
  [199, 'एक सौ निन्यानवे'],
  [200, 'दो सौ'],
  [201, 'दो सौ एक'],
  [250, 'दो सौ पचास'],
  [345, 'तीन सौ पैंतालीस'],
  [729, 'सात सौ उनतीस'],
  [900, 'नौ सौ'],
  [999, 'नौ सौ निन्यानवे'],
  [1000, 'एक हज़ार'],
  [1001, 'एक हज़ार एक'],
  [1010, 'एक हज़ार दस'],
  [1100, 'एक हज़ार एक सौ'],
  [1500, 'एक हज़ार पाँच सौ'],
  [1999, 'एक हज़ार नौ सौ निन्यानवे'],
  [2000, 'दो हज़ार'],
  [2026, 'दो हज़ार छब्बीस'],
  [5005, 'पाँच हज़ार पाँच'],
  [9000, 'नौ हज़ार'],
  [9999, 'नौ हज़ार नौ सौ निन्यानवे'],
]);

test('au moins 60 valeurs, chacune avec ses mots attendus', () => {
  assert.ok(EXPECTED.size >= 60, `${EXPECTED.size} valeurs`);
  for (const [n, words] of EXPECTED) {
    assert.equal(numberWords(n), words.normalize('NFC'), `numberWords(${n})`);
  }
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
  for (const bad of [-1, 10000, 1.5, Number.NaN, '7', null, undefined]) {
    assert.throws(() => numberWords(bad), RangeError, String(bad));
  }
});

test('hi.json : numbers.0 à numbers.100 disent la même chose que numberWords', () => {
  const file = 'assets/translations/hi.json';
  const { numbers } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const entries = Object.entries(numbers);
  assert.equal(entries.length, 101);
  for (const [key, word] of entries) assert.equal(word, numberWords(Number(key)), `numbers.${key}`);
});
