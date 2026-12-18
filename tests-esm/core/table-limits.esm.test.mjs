/* eslint-env jest, node */
/**
 * Jusqu'où vont les tables : 10 pour tous, 12 pour qui le choisit. Revenir à 10 rend le profil
 * d'avant, et rien de ce qui s'enregistre à 12 ne trompe une version précédente du jeu.
 */
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import {
  EXTENDED_MAX_TABLE,
  STANDARD_MAX_TABLE,
  exclusionFields,
  exclusionsOf,
  maxTableOf,
  tablesUpTo,
} from '../../js/core/table-limits.js';
import { TablePreferences } from '../../js/core/tablePreferences.js';
import { UserManager } from '../../js/userManager.js';
import eventBus from '../../js/core/eventBus.js';

const FIRST_TEN = tablesUpTo(STANDARD_MAX_TABLE);
const TO_12 = { maxTable: EXTENDED_MAX_TABLE, globalExclusions: [], globalEnabled: true };

describe('limite et tables retirées', () => {
  test('10 par défaut ; 12 seulement si le profil le dit', () => {
    expect([undefined, null, {}, { maxTable: 10 }, { maxTable: '12' }].map(maxTableOf)).toEqual([
      10, 10, 10, 10, 10,
    ]);
    expect([{ maxTable: 11 }, { maxTable: 99 }].map(maxTableOf)).toEqual([10, 10]);
    expect(maxTableOf({ maxTable: 12 })).toBe(12);
    expect(tablesUpTo()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(tablesUpTo(12).slice(-3)).toEqual([10, 11, 12]);
  });

  test('à 10, la liste s’écrit comme avant : un seul champ, tables de 1 à 10 triées', () => {
    expect(exclusionFields({ globalExclusions: [] }, [7, 3, 11, 0, 2.5, 'x'])).toEqual({
      globalExclusions: [3, 7],
    });
    expect(exclusionFields({}, null)).toEqual({ globalExclusions: [] });
  });

  test('à 12 sans liste à elle, celle de 10 vaut ; puis chacune suit l’autre', () => {
    const preferences = { ...TO_12, globalExclusions: [2, 5] };
    expect(exclusionsOf(preferences)).toEqual([2, 5]);
    Object.assign(preferences, exclusionFields(preferences, [2, 5, 11]));
    expect(exclusionsOf(preferences)).toEqual([2, 5, 11]);
    expect(preferences.globalExclusions).toEqual([2, 5]);
    // Revenu à 10, 5 redevient jouée : elle l'est aussi à 12, où 11 reste retirée
    delete preferences.maxTable;
    Object.assign(preferences, exclusionFields(preferences, [2]));
    preferences.maxTable = 12;
    expect(exclusionsOf(preferences)).toEqual([2, 11]);
  });

  test('ne garder que 11 et 12 : la liste à 10 n’a jamais ses dix tables', () => {
    const preferences = { ...TO_12 };
    for (const count of tablesUpTo(10)) {
      Object.assign(preferences, exclusionFields(preferences, FIRST_TEN.slice(0, count)));
    }
    expect(exclusionsOf(preferences)).toEqual(FIRST_TEN);
    expect(preferences.globalExclusions).toEqual(FIRST_TEN.slice(0, 9));
  });

  test('une version précédente a changé sa liste entre-temps : elle vaut, 11 reste retirée', () => {
    const preferences = { ...TO_12, globalExclusions: [3], extendedExclusions: [3, 11] };
    expect(exclusionsOf(preferences)).toEqual([3, 11]);
    expect(exclusionsOf({ ...preferences, globalExclusions: [3, 5] })).toEqual([3, 5, 11]);
    expect(exclusionsOf({ ...preferences, globalExclusions: [] })).toEqual([11]);
  });

  test('une liste abîmée se nettoie à la lecture', () => {
    const damaged = { globalExclusions: [1], extendedExclusions: [12, 40, null, 1] };
    expect(exclusionsOf({ ...TO_12, ...damaged })).toEqual([1, 12]);
    expect(exclusionsOf({ ...TO_12, extendedExclusions: 'x', globalExclusions: [4] })).toEqual([4]);
  });
});

describe('préférences du joueur', () => {
  const preferences = () => UserManager.getCurrentUserData().tablePreferences;

  beforeEach(() => {
    UserManager._players = { Lina: { avatar: 'panda' } };
    UserManager._currentUser = 'Lina';
  });

  afterEach(() => {
    UserManager._players = {};
    UserManager._currentUser = null;
    jest.restoreAllMocks();
  });

  test('passer à 12 puis revenir à 10 rend le réglage d’avant, sans champ de plus', () => {
    TablePreferences.setGlobalExclusions('Lina', [3, 4]);
    TablePreferences.setGlobalEnabled('Lina', true);
    const before = JSON.parse(JSON.stringify(preferences()));
    TablePreferences.setMaxTable('Lina', 12);
    expect(TablePreferences.getMaxTable('Lina')).toBe(12);
    expect(TablePreferences.getActiveExclusions('Lina')).toEqual([3, 4]);
    TablePreferences.setMaxTable('Lina', 10);
    expect(TablePreferences.getMaxTable('Lina')).toBe(10);
    expect(preferences()).toEqual(before);
  });

  test('seules 11 et 12 gardées : elles se jouent, rien n’est remis à zéro', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    TablePreferences.setMaxTable('Lina', 12);
    TablePreferences.setGlobalExclusions('Lina', FIRST_TEN);
    TablePreferences.setGlobalEnabled('Lina', true);
    expect(TablePreferences.getActiveExclusions('Lina')).toEqual(FIRST_TEN);
    expect(warn).not.toHaveBeenCalled();
    // Douze tables retirées : remise à zéro, comme dix à 10
    TablePreferences.setGlobalExclusions('Lina', tablesUpTo(12));
    expect(TablePreferences.getActiveExclusions('Lina')).toEqual([]);
    expect(TablePreferences.isGlobalEnabled('Lina')).toBe(false);
    expect(TablePreferences.getMaxTable('Lina')).toBe(12);
  });

  test('changer la limite prévient les écrans, sans joueur il ne se passe rien', () => {
    const heard = jest.fn();
    eventBus.on('tablePreferences:limit', heard);
    TablePreferences.setMaxTable('Lina', 12);
    TablePreferences.setGlobalExclusions('Lina', [2]);
    expect(heard).toHaveBeenCalledTimes(1);
    TablePreferences.setMaxTable(null, 12);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(TablePreferences.getMaxTable(null)).toBe(10);
    eventBus.off('tablePreferences:limit', heard);
  });
});
