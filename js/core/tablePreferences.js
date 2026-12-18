/**
 * Module de gestion des préférences de tables de multiplication
 * Centralise la logique d'exclusion globale des tables
 */

import { UserManager } from '../userManager.js';
import eventBus from './eventBus.js';
import {
  EXTENDED_MAX_TABLE,
  STANDARD_MAX_TABLE,
  exclusionFields,
  exclusionsOf,
  maxTableOf,
} from './table-limits.js';

export const TablePreferences = {
  /**
   * Obtenir les exclusions actives avec fallback intelligent
   * @param {string} currentUser - Nom de l'utilisateur
   * @param {boolean} includeGlobal - Inclure l'exclusion globale (défaut: true)
   * @returns {Array<number>} Tables exclues, jusqu'à la limite du joueur (10 ou 12)
   */
  getActiveExclusions(currentUser, includeGlobal = true) {
    if (!currentUser) return [];

    if (!includeGlobal) return [];
    if (!this.isGlobalEnabled(currentUser)) return [];

    const global = this.getGlobalExclusions(currentUser);

    if (global.length >= this.getMaxTable(currentUser)) {
      console.warn(
        '⚠️ TablePreferences: toutes les tables ont été exclues. Réinitialisation automatique des préférences globales.'
      );
      this.resetGlobalPreferences(currentUser);
      return [];
    }

    return global;
  },

  /**
   * Obtenir la liste brute des exclusions globales
   * @param {string} currentUser - Nom de l'utilisateur
   * @returns {Array<number>} Tables exclues
   */
  getGlobalExclusions(currentUser) {
    if (!currentUser) return [];

    return exclusionsOf(UserManager.getCurrentUserData()?.tablePreferences);
  },

  /**
   * Jusqu'où vont les tables du joueur
   * @param {string} currentUser - Nom de l'utilisateur
   * @returns {number} 10 (par défaut) ou 12
   */
  getMaxTable(currentUser) {
    if (!currentUser) return STANDARD_MAX_TABLE;

    return maxTableOf(UserManager.getCurrentUserData()?.tablePreferences);
  },

  /**
   * Choisir jusqu'où vont les tables. Revenu à 10, le profil ne garde pas de limite : c'est
   * celle du jeu.
   * @param {string} currentUser - Nom de l'utilisateur
   * @param {number} max - 10 ou 12
   */
  setMaxTable(currentUser, max) {
    if (!currentUser) return;

    const userData = UserManager.getCurrentUserData();
    if (!userData) return;

    const tablePreferences = userData.tablePreferences ?? {
      globalExclusions: [],
      globalEnabled: false,
    };
    if (max === EXTENDED_MAX_TABLE) tablePreferences.maxTable = max;
    else Reflect.deleteProperty(tablePreferences, 'maxTable');
    userData.tablePreferences = tablePreferences;
    UserManager.updateCurrentUserData(userData);

    eventBus.emit('tablePreferences:changed');
    // Les écrans qui listent les tables (Découverte, menu du Chrono) se refont
    eventBus.emit('tablePreferences:limit');
  },

  /**
   * Vérifier si l'exclusion globale est activée
   * @param {string} currentUser - Nom de l'utilisateur
   * @returns {boolean}
   */
  isGlobalEnabled(currentUser) {
    if (!currentUser) return false;

    return UserManager.getCurrentUserData()?.tablePreferences?.globalEnabled === true;
  },

  /**
   * Définir la liste des tables exclues
   * @param {string} currentUser - Nom de l'utilisateur
   * @param {Array<number>} tables - Tables à exclure, jusqu'à la limite du joueur
   */
  setGlobalExclusions(currentUser, tables) {
    if (!currentUser) return;

    const userData = UserManager.getCurrentUserData();
    if (!userData) return;

    const tablePreferences = userData.tablePreferences ?? {
      globalExclusions: [],
      globalEnabled: false,
    };

    Object.assign(tablePreferences, exclusionFields(tablePreferences, tables));
    userData.tablePreferences = tablePreferences;
    UserManager.updateCurrentUserData(userData);

    eventBus.emit('tablePreferences:changed');
  },

  /**
   * Activer/désactiver l'exclusion globale
   * @param {string} currentUser - Nom de l'utilisateur
   * @param {boolean} enabled - Activer (true) ou désactiver (false)
   */
  setGlobalEnabled(currentUser, enabled) {
    if (!currentUser) return;

    const userData = UserManager.getCurrentUserData();
    if (!userData) return;

    const tablePreferences = userData.tablePreferences ?? {
      globalExclusions: [],
      globalEnabled: false,
    };

    tablePreferences.globalEnabled = enabled === true;
    userData.tablePreferences = tablePreferences;
    UserManager.updateCurrentUserData(userData);

    eventBus.emit('tablePreferences:changed');
  },

  /**
   * Obtenir les exclusions pour le mode Quiz (fusion locale + globale)
   * @param {string} currentUser - Nom de l'utilisateur
   * @param {Array<number>} localExclusions - Exclusions locales du Quiz
   * @returns {Array<number>} Fusion des exclusions locale + globale
   */
  getQuizMergedExclusions(currentUser, localExclusions = []) {
    const global = this.getActiveExclusions(currentUser, true);

    // Union sans doublons
    const merged = [...new Set([...localExclusions, ...global])];

    return merged;
  },

  /**
   * Réinitialiser complètement les préférences globales
   * @param {string} currentUser - Nom de l'utilisateur
   */
  resetGlobalPreferences(currentUser) {
    if (!currentUser) return;

    const userData = UserManager.getCurrentUserData();
    if (!userData) return;

    const tablePreferences = userData.tablePreferences ?? {
      globalExclusions: [],
      globalEnabled: false,
    };

    Object.assign(tablePreferences, exclusionFields(tablePreferences, []));
    tablePreferences.globalEnabled = false;
    userData.tablePreferences = tablePreferences;

    UserManager.updateCurrentUserData(userData);
    eventBus.emit('tablePreferences:changed');
  },
};

export default TablePreferences;
