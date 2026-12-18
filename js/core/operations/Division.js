/**
 * Opération de division
 * Implémente les règles spécifiques à la division (contrainte : résultat entier uniquement)
 *
 * CONTRAINTE IMPORTANTE: a % b = 0
 * - On génère toujours des divisions qui tombent juste (pas de décimales)
 * - Stratégie: générer b (diviseur) et q (quotient), puis calculer a = b × q
 */

import { Operation } from './Operation.js';
import { STANDARD_MAX_TABLE } from '../table-limits.js';

const MIN_DIVISOR = 2;
const MIN_QUOTIENT = 1;
const OPERAND_LIMITS = {
  easy: { maxDivisor: 5, maxQuotient: 10 },
  medium: { maxDivisor: 10, maxQuotient: 10 },
  hard: { maxDivisor: 12, maxQuotient: 12 },
};

/**
 * Bornes d'un niveau. Tables du joueur jusqu'à 12 : chaque table gardée va jusqu'à 12, et les
 * niveaux qui allaient au moins jusqu'à la table de 10 ajoutent celles de 11 et de 12.
 * @param {string} difficulty
 * @param {number} maxTable - Limite des tables du joueur (core/table-limits.js)
 * @returns {{maxDivisor: number, maxQuotient: number}}
 */
function limitsOf(difficulty, maxTable) {
  const limits = OPERAND_LIMITS[difficulty] || OPERAND_LIMITS.medium;
  if (maxTable <= STANDARD_MAX_TABLE) return limits;
  const reachesTen = limits.maxDivisor >= STANDARD_MAX_TABLE;
  return { maxDivisor: reachesTen ? maxTable : limits.maxDivisor, maxQuotient: maxTable };
}

/** Entiers de min à max, bornes incluses */
const between = (min, max) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

export class Division extends Operation {
  constructor() {
    super();
    this.symbol = '÷';
    this.name = 'division';
    this.spokenForm = 'divisé par';
    this.unicodeSymbol = '\u00F7'; // ÷
  }

  /**
   * Calcule le quotient de deux nombres
   * @param {number} a - Dividende
   * @param {number} b - Diviseur
   * @returns {number} Quotient a ÷ b
   */
  compute(a, b) {
    if (b === 0) {
      throw new Error('Division par zéro impossible');
    }
    return a / b;
  }

  /**
   * Génère des opérandes aléatoires avec contrainte a % b = 0
   * Stratégie: générer diviseur b et quotient q, puis calculer a = b × q
   * @param {string} difficulty - 'easy', 'medium', ou 'hard'
   * @param {number} [maxTable] - Limite des tables du joueur, 10 ou 12
   * @returns {{ a: number, b: number }}
   */
  generateOperands(difficulty = 'medium', maxTable = STANDARD_MAX_TABLE) {
    const limits = limitsOf(difficulty, maxTable);

    // Générer diviseur et quotient
    const b = this._randomInt(MIN_DIVISOR, limits.maxDivisor);
    const quotient = this._randomInt(MIN_QUOTIENT, limits.maxQuotient);

    // Calculer dividende pour garantir a % b = 0
    const a = b * quotient;

    return { a, b };
  }

  /**
   * Toutes les paires que generateOperands peut tirer : a = b × quotient
   * @param {string} difficulty - 'easy', 'medium', ou 'hard'
   * @param {number} [maxTable] - Limite des tables du joueur, 10 ou 12
   * @returns {Array<{a: number, b: number}>}
   */
  enumerateOperands(difficulty = 'medium', maxTable = STANDARD_MAX_TABLE) {
    const limits = limitsOf(difficulty, maxTable);
    return between(MIN_DIVISOR, limits.maxDivisor).flatMap(b =>
      between(MIN_QUOTIENT, limits.maxQuotient).map(quotient => ({ a: b * quotient, b }))
    );
  }

  /**
   * Types de questions supportés pour la division
   * @returns {string[]}
   */
  getSupportedTypes() {
    // Division supporte tous les types sauf 'problem' (sera ajouté avec templates)
    return ['classic', 'mcq', 'gap', 'true_false'];
  }

  /**
   * Validation spécifique: s'assurer que la division est valide
   * @param {number} a - Dividende
   * @param {number} b - Diviseur
   * @returns {boolean}
   */
  isValid(a, b) {
    if (!super.isValid(a, b)) return false;

    // Vérifier division par zéro
    if (b === 0) {
      console.warn('[Division] Division par zéro détectée');
      return false;
    }

    // Vérifier que les nombres sont positifs
    if (a < 0 || b < 0) {
      console.warn('[Division] Nombres négatifs détectés');
      return false;
    }

    // CONTRAINTE CRITIQUE: vérifier que a % b = 0 (résultat entier)
    if (a % b !== 0) {
      console.warn(`[Division] Division non entière détectée: ${a} ÷ ${b} = ${a / b}`);
      return false;
    }

    return true;
  }

  /**
   * Formate une question de division
   * @param {number} a - Dividende
   * @param {number} b - Diviseur
   * @param {string} type - Type de question
   * @param {number|null} result - Résultat (pour true_false)
   * @returns {string}
   */
  formatQuestion(a, b, type = 'classic', result = null) {
    // Pour les problèmes, on retourne une clé spéciale
    if (type === 'problem') {
      return `PROBLEM_TEMPLATE:${a}:${b}`;
    }

    return super.formatQuestion(a, b, type, result);
  }

  /**
   * Génère des distracteurs pour les QCM de division
   * Stratégie: varier le quotient de ±1, ±2
   * @param {number} correctAnswer - La bonne réponse
   * @param {number} count - Nombre de distracteurs à générer
   * @returns {number[]} Tableau de distracteurs
   */
  generateDistractors(correctAnswer, count = 3) {
    const distractors = new Set();
    const variations = [-2, -1, 1, 2, 3, -3];

    // Ajouter des variations du résultat correct
    for (const variation of variations) {
      const distractor = correctAnswer + variation;
      if (distractor > 0 && distractor !== correctAnswer) {
        distractors.add(distractor);
      }

      if (distractors.size >= count) break;
    }

    // Si pas assez de distracteurs, en générer aléatoirement
    while (distractors.size < count) {
      const random = this._randomInt(1, Math.max(correctAnswer * 2, 12));
      if (random !== correctAnswer) {
        distractors.add(random);
      }
    }

    return Array.from(distractors).slice(0, count);
  }
}
