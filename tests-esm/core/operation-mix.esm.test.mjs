/* eslint-env jest, node */
import { describe, test, expect } from '@jest/globals';

const {
  OPERATION_ORDER,
  createOperatorDraw,
  isMixKey,
  operatorFields,
  operatorsKey,
  playedOperators,
} = await import('../../js/core/operation-mix.js');

const draws = (operators, count) => {
  const next = createOperatorDraw(operators);
  return Array.from({ length: count }, () => next());
};
const countOf = (list, sign) => list.filter(operator => operator === sign).length;

describe('playedOperators : opérations d’un profil', () => {
  test('un profil d’avant le mélange garde sa seule opération', () => {
    expect(playedOperators({ preferredOperator: '−' })).toEqual(['−']);
    expect(playedOperators({})).toEqual(['×']);
    expect(playedOperators(null)).toEqual(['×']);
  });

  test('la liste vaut, dans l’ordre de l’accueil, sans doublon ni signe inconnu', () => {
    const profile = { preferredOperator: '×', preferredOperators: ['÷', '×', '÷', '%'] };
    expect(playedOperators(profile)).toEqual(['×', '÷']);
  });

  test('une version précédente a changé l’opération : son choix vaut, pas l’ancienne liste', () => {
    const profile = { preferredOperator: '+', preferredOperators: ['×', '÷'] };
    expect(playedOperators(profile)).toEqual(['+']);
  });

  test('une liste abîmée ne casse rien', () => {
    expect(playedOperators({ preferredOperator: '+', preferredOperators: 'x' })).toEqual(['+']);
  });
});

describe('operatorFields : champs enregistrés', () => {
  test('l’opération d’avant reste le choix simple tant qu’elle est cochée', () => {
    expect(operatorFields(['÷', '×'], '÷')).toEqual({
      preferredOperator: '÷',
      preferredOperators: ['×', '÷'],
    });
  });

  test('décochée, la première cochée prend sa place ; jamais de liste vide', () => {
    expect(operatorFields(['−', '÷'], '×').preferredOperator).toBe('−');
    expect(operatorFields([], '+')).toEqual({
      preferredOperator: '×',
      preferredOperators: ['×'],
    });
  });
});

describe('operatorsKey : nom d’une partie dans les records', () => {
  test('même nom quel que soit l’ordre des touches', () => {
    expect(operatorsKey(['÷', '×'])).toBe('×÷');
    expect(operatorsKey(['+'])).toBe('+');
  });

  test('un mélange se distingue d’une opération et d’un nom abîmé', () => {
    expect(isMixKey('×÷')).toBe(true);
    for (const key of ['×', '÷×', '××', '?', '', null]) expect(isMixKey(key)).toBe(false);
  });
});

describe('createOperatorDraw : tirage équilibré', () => {
  test('une seule opération : toujours elle', () => {
    expect(new Set(draws(['−'], 20))).toEqual(new Set(['−']));
  });

  test('deux opérations, dix questions : cinq de chaque, à chaque partie', () => {
    for (let game = 0; game < 200; game++) {
      const list = draws(['×', '÷'], 10);
      expect([countOf(list, '×'), countOf(list, '÷')]).toEqual([5, 5]);
    }
  });

  test.each([3, 4])('%i opérations : chacune sort une fois par tour', size => {
    const operators = OPERATION_ORDER.slice(0, size);
    for (let game = 0; game < 200; game++) {
      const list = draws(operators, size * 3);
      for (let turn = 0; turn < 3; turn++) {
        expect(new Set(list.slice(turn * size, (turn + 1) * size)).size).toBe(size);
      }
    }
  });

  test('trois opérations ou plus : jamais deux fois la même de suite', () => {
    for (let game = 0; game < 200; game++) {
      const list = draws(['×', '+', '÷'], 30);
      expect(list.some((operator, index) => index > 0 && operator === list[index - 1])).toBe(false);
    }
  });

  test('l’ordre change d’une partie à l’autre', () => {
    const orders = new Set(
      Array.from({ length: 200 }, () => draws([...OPERATION_ORDER], 4).join(''))
    );
    expect(orders.size).toBeGreaterThan(5);
  });
});
