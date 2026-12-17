/* eslint-env jest, node */
/**
 * Réserves du Chrono : les courses jusqu'à 12 ont leurs classements, la liste à revoir se suit,
 * et les champs d'avant ne reçoivent rien qu'une version précédente du jeu lirait de travers.
 */
import { describe, test, expect } from '@jest/globals';
import {
  readChronoStore,
  wholeChronoStore,
  writeChronoStore,
} from '../../js/core/chrono-stores.js';
import {
  addManualBasketFact,
  findBucket,
  listPlayedChronoBuckets,
  normalizeChronoStats,
  normalizeChronoStatsByOperator,
  parseBucketKey,
  saveChronoSession,
} from '../../js/core/chrono-stats.js';
import {
  chronoTables,
  chronoNumbers,
  includedTablesFromExclusions,
  isFullTableSet,
  pickChronoFact,
} from '../../js/core/chrono-questions.js';

/** Une course enregistrée, avec un calcul raté */
function race(userData, operator, max, { tables, durationMs, missed }) {
  const store = readChronoStore(userData, operator, max);
  const facts = missed ? [{ ...missed, correct: false }] : [];
  const session = { tables, inputMode: 'mcq', durationMs, date: 1000, facts, operator };
  const outcome = saveChronoSession(store, session);
  writeChronoStore(userData, operator, store);
  return outcome;
}

describe('grille du Chrono', () => {
  test('× et ÷ suivent la limite, + et − restent à 10', () => {
    expect(chronoTables('×', 12)).toHaveLength(12);
    expect(chronoTables('÷', 12)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    for (const operator of ['+', '−']) {
      expect(chronoTables(operator, 12)).toEqual(chronoTables(operator));
      expect(chronoNumbers(operator, 12)).toHaveLength(10);
    }
    expect(isFullTableSet(chronoTables('×'), '×', 12)).toBe(false);
    expect(isFullTableSet(chronoTables('×', 12), '×', 12)).toBe(true);
    expect(includedTablesFromExclusions([1, 11], true, 12)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 12,
    ]);
  });

  test('toutes les tables jusqu’à 12 : 11 et 12 sortent vraiment, jamais au-delà', () => {
    for (const operator of ['×', '÷']) {
      const tables = chronoTables(operator, 12);
      const facts = Array.from({ length: 1500 }, () =>
        pickChronoFact(operator, tables, [], [], 12)
      );
      const numbers = facts.map(({ a, b }) => (operator === '×' ? [a, b] : [b, a / b]));
      const beyond = numbers.filter(pair => Math.max(...pair) > 10);
      expect(Math.max(...numbers.flat())).toBe(12);
      // 31 % des calculs si tous sortaient autant ; 4,5 % avant que 11 et 12 aient un poids
      expect(beyond.length / facts.length).toBeGreaterThan(0.2);
      expect(beyond.length / facts.length).toBeLessThan(0.5);
    }
  });
});

describe('classements', () => {
  const ALL_10 = chronoTables('×');
  const ALL_12 = chronoTables('×', 12);

  test('mêmes tables, limites différentes : deux classements, aucun temps mêlé', () => {
    const userData = {};
    race(userData, '×', 10, { tables: [3, 7], durationMs: 20000 });
    const outcome = race(userData, '×', 12, { tables: [3, 7], durationMs: 30000 });
    expect(outcome.first).toBe(true);
    const best = max =>
      findBucket(readChronoStore(userData, '×', max), [3, 7], 'mcq').best.map(s => s.durationMs);
    expect(best(10)).toEqual([20000]);
    expect(best(12)).toEqual([30000]);
    expect(wholeChronoStore(userData, '×').buckets).toHaveLength(2);
  });

  test('« 1 à 12 » se relit entier : sa clé n’est pas celle de « 1 à 10 »', () => {
    const userData = {};
    race(userData, '×', 12, { tables: ALL_12, durationMs: 30000 });
    const [row] = listPlayedChronoBuckets(readChronoStore(userData, '×', 12));
    expect(row.tables).toEqual(ALL_12);
    expect(parseBucketKey(row.key, '×', 12).tables).toEqual(ALL_12);
    expect(listPlayedChronoBuckets(readChronoStore(userData, '×', 10))).toEqual([]);
  });

  test('une version précédente : champs d’avant intacts, réserve à 12 recopiée', () => {
    const userData = {};
    race(userData, '×', 10, { tables: ALL_10, durationMs: 20000, missed: { a: 6, b: 7 } });
    race(userData, '×', 12, { tables: ALL_12, durationMs: 30000, missed: { a: 7, b: 12 } });
    race(userData, '÷', 12, {
      tables: chronoTables('÷', 12),
      durationMs: 31000,
      missed: { a: 132, b: 11 },
    });
    // Ce que lit et réécrit le code d'avant : ses deux champs, normalisés jusqu'à 10
    const previous = {
      ...userData,
      chronoStats: normalizeChronoStats(userData.chronoStats),
      chronoStatsByOperator: normalizeChronoStatsByOperator(userData.chronoStatsByOperator),
    };
    expect(previous).toEqual(userData);
    expect(previous.chronoStats.buckets.map(bucket => bucket.count)).toEqual([1]);
    expect(previous.chronoStats.basket).toEqual([{ a: 6, b: 7, due: 1 }]);
    expect(readChronoStore(previous, '×', 12).basket).toEqual([
      { a: 6, b: 7, due: 1 },
      { a: 7, b: 12, due: 1 },
    ]);
    expect(readChronoStore(previous, '÷', 12).basket).toEqual([{ a: 132, b: 11, due: 1 }]);
  });
});

describe('liste à revoir', () => {
  test('à 12, elle montre aussi les calculs des tables de 1 à 10 ; chacun reste à sa place', () => {
    const userData = { chronoStats: { basket: [{ a: 6, b: 8, due: 2 }] } };
    const store = readChronoStore(userData, '×', 12);
    expect(addManualBasketFact(store, 12, 12)).toBe(true);
    expect(addManualBasketFact(store, 9, 9)).toBe(true);
    expect(addManualBasketFact(store, 13, 2)).toBe(false);
    writeChronoStore(userData, '×', store);
    expect(userData.chronoStats.basket).toEqual([
      { a: 6, b: 8, due: 2 },
      { a: 9, b: 9, due: 1 },
    ]);
    expect(userData.chronoStatsTo12['×'].basket).toEqual([{ a: 12, b: 12, due: 1 }]);
    // À 10 : la liste d'avant, et 12 × 12 ne s'ajoute pas à la main
    const standard = readChronoStore(userData, '×', 10);
    expect(standard.basket).toHaveLength(2);
    expect(addManualBasketFact(standard, 12, 12)).toBe(false);
  });

  test('jouer à 10 ne crée rien ; + et − n’ont pas de réserve à 12', () => {
    const userData = {};
    race(userData, '×', 10, { tables: [2], durationMs: 9000 });
    race(userData, '+', 12, { tables: chronoTables('+'), durationMs: 9000 });
    expect(userData).not.toHaveProperty('chronoStatsTo12');
    expect(userData.chronoStatsByOperator['+'].buckets).toHaveLength(1);
  });

  test('une réserve abîmée se lit comme vide', () => {
    for (const chronoStatsTo12 of [null, 'x', [], { '×': 7 }, { '+': { buckets: [] } }]) {
      const store = readChronoStore({ chronoStatsTo12 }, '×', 12);
      expect(store).toEqual({ max: 12, buckets: [], basket: [] });
    }
  });
});
