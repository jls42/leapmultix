/* eslint-env jest, node */
/**
 * Astuces du mode Découverte, sur les vraies traductions.
 * Division : chaque diviseur à critère est tiré par un niveau et a son texte dans les trois
 * langues, et les exemples chiffrés de ces textes sont justes (chiffres, somme, multiple du
 * diviseur). Multiplication : ce que disent les astuces des tables 2, 3, 9, 11 et 12 reste vrai
 * pour tous les multiplicandes qu'elles annoncent, et leurs exemples chiffrés sont justes.
 */
import { readFileSync } from 'node:fs';
import { describe, test, expect } from '@jest/globals';
import {
  DIVISIBILITY_RULES,
  DIVISION_LEVELS,
  discoveryTables,
} from '../../js/modes/discovery-data.js';
import { EXTENDED_MAX_TABLE } from '../../js/core/table-limits.js';
import { GAME_LANGS } from '../helpers/languages.mjs';
import { STATED_RANGE, digitSumExample } from '../helpers/language-patterns.mjs';

const LANGS = GAME_LANGS;
const dictionaries = Object.fromEntries(
  LANGS.map(lang => [
    lang,
    JSON.parse(readFileSync(new URL(`../../assets/translations/${lang}.json`, import.meta.url))),
  ])
);

/** Diviseurs que la Découverte peut tirer, tous niveaux confondus */
const DRAWN_DIVISORS = Object.values(DIVISION_LEVELS).flatMap(({ divisor: [min, max] }) =>
  Array.from({ length: max - min + 1 }, (_, i) => min + i)
);

/**
 * « 345 : 3 + 4 + 5 = 12 », « 729: 7 + 2 + 9 = 18 » : la somme ne se coupe pas en fin de
 * ligne (espaces insécables, comme dans mnemonic_9)
 */
const WORKED_EXAMPLE = /(\d+)\u00a0?: (\d+(?:\u00a0\+\u00a0\d+)+)\u00a0=\u00a0(\d+)/g;

describe('ESM: Découverte, astuces de la division', () => {
  test('chaque diviseur à critère est tiré par un niveau', () => {
    DIVISIBILITY_RULES.forEach(divisor => expect(DRAWN_DIVISORS).toContain(divisor));
  });

  test.each(LANGS)('%s : la ligne des multiples et un critère par diviseur listé', lang => {
    const dictionary = dictionaries[lang];
    expect(dictionary.division_tip_multiples).toContain('{divisor}');
    const ruleKeys = Object.keys(dictionary).filter(key => /^division_tip_\d+$/.test(key));
    expect(ruleKeys.sort()).toEqual(DIVISIBILITY_RULES.map(d => `division_tip_${d}`).sort());
    DIVISIBILITY_RULES.forEach(divisor => {
      expect(dictionary[`division_tip_${divisor}`]).toContain(String(divisor));
    });
  });

  test.each(LANGS)('%s : les exemples chiffrés des critères sont justes', lang => {
    const dictionary = dictionaries[lang];
    const checked = DIVISIBILITY_RULES.flatMap(divisor =>
      [...dictionary[`division_tip_${divisor}`].matchAll(WORKED_EXAMPLE)].map(
        ([, number, digits, sum]) => {
          const terms = digits.split('\u00a0+\u00a0');
          expect(terms.join('')).toBe(number);
          expect(terms.reduce((total, digit) => total + Number(digit), 0)).toBe(Number(sum));
          expect(Number(sum) % divisor).toBe(0);
          expect(Number(number) % divisor).toBe(0);
          return number;
        }
      )
    );
    // 345 pour 3, 729 pour 9 : l'expression régulière les trouve bien
    expect(checked).toEqual(['345', '729']);
  });
});

const digitSum = n => [...String(n)].reduce((total, digit) => total + Number(digit), 0);

describe('ESM: Découverte, astuces de la multiplication', () => {
  test.each(LANGS)('%s : les tables de 2, de 3 et de 11 ont une seconde astuce', lang => {
    [2, 3, 11].forEach(table => {
      expect(dictionaries[lang][`mnemonic_${table}`].split('\n')).toHaveLength(2);
    });
  });

  // « de 3 × 1 à 3 × 10 » : la ligne numérique montre aussi 3 × 0 = 0, dont la somme des
  // chiffres vaut 0 ; l'astuce dit donc sa plage, celle des multiplicandes du jeu
  test.each(LANGS)('%s : les tables de 3 et de 9 disent leur plage, de 1 à 10', lang => {
    [3, 9].forEach(table => {
      const range = [...dictionaries[lang][`mnemonic_${table}`].matchAll(STATED_RANGE.get(lang))];
      expect(range.map(([, a, from, b, to]) => [a, b, from, to].map(Number))).toEqual([
        [table, table, 1, 10],
      ]);
    });
  });

  // 9 × 11 = 99 : la somme fait 18. Les tables jusqu'à 12 ne changent donc pas cette plage
  test('table de 2 : résultats pairs ; tables de 3 et de 9 : somme des chiffres annoncée', () => {
    discoveryTables(EXTENDED_MAX_TABLE).forEach(n =>
      expect([0, 2, 4, 6, 8]).toContain((2 * n) % 10)
    );
    discoveryTables().forEach(n => {
      expect([3, 6, 9]).toContain(digitSum(3 * n));
      expect(digitSum(9 * n)).toBe(9);
    });
  });

  // « de 11 × 1 à 11 × 9, écris le nombre deux fois » : faux dès 11 × 10 = 110
  test.each(LANGS)('%s : la table de 11 dit sa plage, de 1 à 9, et un exemple juste', lang => {
    const tip = dictionaries[lang].mnemonic_11;
    const range = [...tip.matchAll(STATED_RANGE.get(lang))];
    expect(range.map(([, a, from, b, to]) => [a, b, from, to].map(Number))).toEqual([
      [11, 11, 1, 9],
    ]);
    discoveryTables()
      .slice(0, 9)
      .forEach(n => expect(11 * n).toBe(Number(`${n}${n}`)));
    expect(tip).toContain('11\u00a0×\u00a04\u00a0=\u00a044');
  });

  test.each(LANGS)('%s : la table de 12 montre 10 fois plus 2 fois', lang => {
    const tip = dictionaries[lang].mnemonic_12;
    expect(tip).toContain('12\u00a0×\u00a04');
    expect(tip).toContain('40\u00a0+\u00a08\u00a0=\u00a048');
  });

  test.each(LANGS)('%s : les exemples chiffrés des astuces sont justes', lang => {
    const checked = discoveryTables(EXTENDED_MAX_TABLE).flatMap(table =>
      [...dictionaries[lang][`mnemonic_${table}`].matchAll(digitSumExample(lang))].map(
        ([, a, b, product, digits, sum]) => {
          expect(Number(a)).toBe(table);
          expect(Number(a) * Number(b)).toBe(Number(product));
          const terms = digits.split('\u00a0+\u00a0');
          expect(terms.join('')).toBe(product);
          expect(digitSum(product)).toBe(Number(sum));
          return `${a}×${b}`;
        }
      )
    );
    // 3 × 8 pour la table de 3, 9 × 5 pour la table de 9 : l'expression les trouve bien
    expect(checked).toEqual(['3×8', '9×5']);
  });
});
