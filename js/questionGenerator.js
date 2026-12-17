/* ======================
   Module de génération de questions (centralisé)
   Supporte toutes les opérations: ×, +, −, ÷
   ====================== */

import { UserState } from './core/userState.js';
import { getTranslation } from './utils-es6.js';
import { getOperation } from './core/operations/OperationRegistry.js';
import { chance, pickRandom, randomFloat } from './core/random.js';
import { divisibilityStatement, isDivisible, pickDivisibilityPair } from './core/divisibility.js';

// --- Helpers pour génération d'opérandes ---

/**
 * Génère des opérandes pour la multiplication (mode tables)
 */
function generateMultiplicationOperands(config, weakTables) {
  const { forceTable, tables, excludeTables, minTable, maxTable, forceNum, minNum, maxNum } =
    config;

  const eligibleTables = getEligibleTables({
    forceTable,
    tables,
    excludeTables,
    minTable,
    maxTable,
  });
  const eligibleNums = getEligibleNums({ forceNum, minNum, maxNum });

  if (eligibleTables.length === 0 || eligibleNums.length === 0) {
    throw new Error(
      `generateQuestion: aucune combinaison possible (tables=${eligibleTables.length}, nums=${eligibleNums.length})`
    );
  }

  const { t, n } = pickWeightedPair(eligibleTables, eligibleNums, weakTables);
  return { a: t, b: n };
}

/**
 * Vérifie si le mode multiplication avec tables est actif
 */
function isMultiplicationTableMode(operator, forceTable, tables, weakTables) {
  return operator === '×' && (forceTable !== null || tables.length > 0 || weakTables.length > 0);
}

/**
 * Détermine le type de question à utiliser
 */
function determineQuestionType(type, operation, operator) {
  if (type === 'auto') {
    const supportedTypes = operation.getSupportedTypes();
    return pickRandom(supportedTypes);
  }

  const supportedTypes = operation.getSupportedTypes();
  if (!supportedTypes.includes(type)) {
    console.warn(
      `[generateQuestion] Type '${type}' non supporté pour ${operator}, fallback 'classic'`
    );
    return 'classic';
  }
  return type;
}

// --- Handlers pour chaque type de question ---

function handleClassicQuestion(operation, a, b, result) {
  return { question: operation.formatQuestion(a, b, 'classic'), answer: result };
}

function handleGapQuestion(operation, a, b, result) {
  return { question: operation.formatQuestion(a, b, 'gap', result), answer: b };
}

function handleMcqQuestion(operation, a, b, result) {
  return { question: operation.formatQuestion(a, b, 'mcq'), answer: result };
}

/**
 * Égalité à juger : le vrai résultat, ou un résultat voisin (±1 ou ±2). Une proposition
 * fausse n'est jamais négative (« 1 − 1 = −2 ») : sous zéro, l'écart part vers le haut,
 * ce qui la garde aussi différente du résultat.
 */
function handleTrueFalseQuestion(operation, a, b, result) {
  const isTrue = chance(0.5);
  const offset = chance(0.5) ? 1 : -1;
  const magnitude = chance(0.5) ? 1 : 2;
  let proposedAnswer = isTrue ? result : result + offset * magnitude;
  if (proposedAnswer < 0) proposedAnswer = result + magnitude;
  return { question: operation.formatQuestion(a, b, 'true_false', proposedAnswer), answer: isTrue };
}

function handleProblemQuestion(operation, operator, a, b, result) {
  const templateMap = {
    '×': { key: 'problem_templates', params: { table: a, num: b } },
    '+': { key: 'problem_templates_addition', params: { a, b } },
    '−': { key: 'problem_templates_subtraction', params: { a, b } },
    '÷': { key: 'problem_templates_division', params: { a, b } },
  };

  const template = templateMap[operator];
  if (!template) {
    return { question: operation.formatQuestion(a, b, 'classic'), answer: result };
  }

  try {
    return { question: getTranslation(template.key, template.params), answer: result };
  } catch (error) {
    console.warn(`[generateQuestion] Template '${template.key}' non trouvé:`, error);
    return { question: `Problem: ${a} ${operation.symbol} ${b} = ?`, answer: result };
  }
}

/**
 * Génère la question et la réponse selon le type
 */
function generateQuestionByType(chosenType, operation, operator, a, b, result) {
  switch (chosenType) {
    case 'classic':
      return handleClassicQuestion(operation, a, b, result);
    case 'gap':
      return handleGapQuestion(operation, a, b, result);
    case 'mcq':
      return handleMcqQuestion(operation, a, b, result);
    case 'true_false':
      return handleTrueFalseQuestion(operation, a, b, result);
    case 'problem':
      return handleProblemQuestion(operation, operator, a, b, result);
    default:
      return handleClassicQuestion(operation, a, b, result);
  }
}

/**
 * Génère une question arithmétique selon les options fournies.
 * @param {Object} options - Options de génération
 * @param {string} options.operator - Opérateur (×, +, −, ÷) - défaut: '×'
 * @param {string} options.type - Type de question ('classic', 'gap', 'mcq', 'true_false', 'problem', ou 'auto')
 * @param {string} options.difficulty - Difficulté ('easy', 'medium', 'hard') - défaut: 'medium'
 * @param {Array<number>} options.weakTables - Tables faibles (multiplication uniquement)
 * @param {Array<number>} options.excludeTables - Tables à exclure (multiplication ; en division,
 *   les diviseurs)
 * @param {Array<number>} options.tables - Tables spécifiques (multiplication uniquement)
 * @param {number} options.minTable - Table min (multiplication)
 * @param {number} options.maxTable - Table max (multiplication) ; en division, limite des
 *   tables du joueur, 10 ou 12
 * @param {number} options.minNum - Num min (multiplication)
 * @param {number} options.maxNum - Num max (multiplication)
 * @param {number|null} options.forceTable - Forcer une table (multiplication)
 * @param {number|null} options.forceNum - Forcer un num (multiplication)
 * @returns {Object} { question, answer, type, operator, a, b, table, num }
 */
export function generateQuestion(options) {
  // Divisibilité : demandée par l'Aventure, jamais tirée par 'auto' (core/divisibility.js)
  if (options?.type === 'divisibility') return generateDivisibilityQuestion();
  const settings = readQuestionOptions(options);
  const { operator, type } = settings;
  const operation = getOperation(operator);
  const { a, b } = generateOperands(operation, settings);

  const chosenType = determineQuestionType(type, operation, operator);
  const result = operation.compute(a, b);
  const { question, answer } = generateQuestionByType(
    chosenType,
    operation,
    operator,
    a,
    b,
    result
  );

  return {
    question,
    answer,
    type: chosenType,
    operator,
    a,
    b,
    table: operator === '×' ? a : undefined,
    num: operator === '×' ? b : undefined,
  };
}

/**
 * Phrase à juger Vrai ou Faux : « 2213 est divisible par 3 »
 * @returns {Object} { question, answer, type, operator, a, b }, a le nombre et b le diviseur
 */
function generateDivisibilityQuestion() {
  const { number, divisor } = pickDivisibilityPair();
  return {
    question: divisibilityStatement(number, divisor, getTranslation),
    answer: isDivisible(number, divisor),
    type: 'divisibility',
    operator: '÷',
    a: number,
    b: divisor,
  };
}

// --- Helpers pour réduire la complexité de generateQuestion ---

/** Valeur reçue, ou valeur par défaut si elle est absente (undefined) */
const valueOr = (value, fallback) => (value === undefined ? fallback : value);

/** Options de generateQuestion, valeurs par défaut comprises */
function readQuestionOptions(options = {}) {
  return {
    operator: valueOr(options.operator, '×'),
    type: valueOr(options.type, 'auto'),
    difficulty: valueOr(options.difficulty, 'medium'),
    weakTables: valueOr(options.weakTables, []),
    excludeTables: valueOr(options.excludeTables, []),
    tables: valueOr(options.tables, []),
    minTable: valueOr(options.minTable, 1),
    maxTable: valueOr(options.maxTable, 10),
    minNum: valueOr(options.minNum, 1),
    maxNum: valueOr(options.maxNum, 10),
    forceTable: valueOr(options.forceTable, null),
    forceNum: valueOr(options.forceNum, null),
  };
}

/**
 * Divisions par les tables gardées seulement : en Difficile et jusqu'à 10, ni ÷ 11 ni ÷ 12. Un
 * niveau dont toutes les tables sont retirées (il n'en reste que 9 et 10, en facile) joue
 * celles qui restent, comme la multiplication (levelTables, core/player-operations.js).
 */
function keptDivisions(operation, { difficulty, maxTable, excludeTables }) {
  const keptAt = level =>
    operation
      .enumerateOperands(level, maxTable)
      .filter(({ b }) => b <= maxTable && !excludeTables.includes(b));
  const kept = keptAt(difficulty);
  return kept.length > 0 ? kept : keptAt('medium');
}

/** Opérandes : tables de multiplication choisies, ou tirage selon la difficulté */
function generateOperands(operation, settings) {
  const { operator, forceTable, tables, weakTables } = settings;
  if (isMultiplicationTableMode(operator, forceTable, tables, weakTables)) {
    return generateMultiplicationOperands(settings, weakTables);
  }
  if (operator === '÷' && settings.excludeTables.length > 0) {
    const kept = keptDivisions(operation, settings);
    // Aucun diviseur gardé (seule la table de 1 reste) : toutes les divisions du niveau
    if (kept.length > 0) return pickRandom(kept);
  }
  return operation.generateOperands(settings.difficulty, settings.maxTable);
}

function getEligibleTables({ forceTable, tables, excludeTables, minTable, maxTable }) {
  if (forceTable !== null) return [forceTable];

  const fullRange = Array.from({ length: maxTable - minTable + 1 }, (_, i) => i + minTable);
  const filteredRange = fullRange.filter(t => !excludeTables.includes(t));

  if (Array.isArray(tables) && tables.length > 0) {
    const filteredTables = tables.filter(t => !excludeTables.includes(t));
    if (filteredTables.length === 0) {
      console.warn(
        '[generateQuestion] Toutes les tables explicites sont exclues, ignorance des exclusions pour ce mode.'
      );
      return [...new Set(tables)];
    }
    return filteredTables;
  }

  if (filteredRange.length > 0) return filteredRange;

  console.warn(
    '[generateQuestion] Toutes les tables min/max sont exclues, réutilisation du range complet'
  );
  return fullRange.length > 0 ? fullRange : [minTable || 1];
}

function getEligibleNums({ forceNum, minNum, maxNum }) {
  if (forceNum !== null) return [forceNum];
  return Array.from({ length: maxNum - minNum + 1 }, (_, i) => i + minNum);
}

/**
 * Multiplications du joueur courant, par « a×b » : les calculs qu'il rate pèsent davantage
 * dans le tirage. Ce sont les siennes seules (core/profile-operation-stats.js) : sur un poste
 * partagé, les erreurs d'un élève n'orientent plus les questions d'un autre.
 * @returns {Map<string, Object>}
 */
function readMultiplicationStats() {
  try {
    const stats = UserState.getCurrentUserData()?.operationStats;
    return new Map(Object.entries(stats ?? {}).filter(([, entry]) => entry?.operator === '×'));
  } catch {
    return new Map();
  }
}

function getMultiplicationStats(stats, table, num) {
  const entry = stats.get(`${table}×${num}`) ?? {};
  return {
    attempts: Number(entry.attempts) || 0,
    errors: Number(entry.errors) || 0,
  };
}

function calculateWeight(table, num, weakTables, stats) {
  const { attempts, errors } = getMultiplicationStats(stats, table, num);
  const errRate = attempts > 0 ? errors / attempts : 0;
  let weight = 1 + errRate;
  if (weakTables.includes(table)) weight += 1;
  return weight;
}

function buildWeightedPairs(eligibleTables, eligibleNums, weakTables) {
  // Une seule lecture du profil par question
  const stats = readMultiplicationStats();
  const pairs = [];
  for (const t of eligibleTables) {
    for (const n of eligibleNums) {
      const weight = calculateWeight(t, n, weakTables, stats);
      pairs.push({ t, n, weight });
    }
  }
  return pairs;
}

function selectRandomPair(pairs) {
  const totalWeight = pairs.reduce((sum, p) => sum + p.weight, 0);
  let r = randomFloat() * totalWeight;
  for (const p of pairs) {
    r -= p.weight;
    if (r <= 0) return p;
  }
  return pairs[0];
}

function pickWeightedPair(eligibleTables, eligibleNums, weakTables = []) {
  const pairs = buildWeightedPairs(eligibleTables, eligibleNums, weakTables);
  return selectRandomPair(pairs);
}
