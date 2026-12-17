/* eslint-env jest, node */
/**
 * Tables jusqu'à 12 dans les jeux : × et ÷ vont jusqu'à 12 quand le joueur l'a choisi, jamais
 * au-delà ni sans lui ; l'addition et la soustraction ne bougent pas.
 */
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { readFileSync } from 'node:fs';

const FR = JSON.parse(
  readFileSync(new URL('../assets/translations/fr.json', import.meta.url), 'utf8')
);
const store = await import('../js/i18n-store.js');
const { UserManager } = await import('../js/userManager.js');
const { QuizMode } = await import('../js/modes/QuizMode.js');
const { ChallengeMode } = await import('../js/modes/ChallengeMode.js');
const { generateQuestion } = await import('../js/questionGenerator.js');
const { drawArcadeQuestion } = await import('../js/arcade-answers.js');
const { drawMemoryCalculations } = await import('../js/arcade-multimemory.js');
const { PacmanQuestions } = await import('../js/multimiam-questions.js');
const { playerLevel } = await import('../js/core/player-operations.js');
const { getDifficultySettings } = await import('../js/difficulty.js');
const { getOperation } = await import('../js/core/operations/OperationRegistry.js');

const DRAWS = 600;
const FIRST_TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Un joueur, avec son opération, sa limite et les tables qu'il garde */
function play({ operator = '×', max = 12, removed = [] } = {}) {
  const tablePreferences = {
    globalExclusions: removed.filter(table => table <= 10).slice(0, 9),
    globalEnabled: removed.length > 0,
    ...(max === 12 ? { maxTable: 12, extendedExclusions: removed } : {}),
  };
  UserManager._players = {
    Lina: { avatar: 'panda', preferredOperator: operator, tablePreferences },
  };
  UserManager._currentUser = 'Lina';
}

/** Les deux nombres de table d'un calcul : a et b en ×, diviseur et quotient en ÷ */
const tableNumbers = ({ operator, a, b }) => (operator === '÷' ? [b, a / b] : [a, b]);
const draw = make => Array.from({ length: DRAWS }, make).map(tableNumbers);
/** Le plus petit et le plus grand nombre de chaque côté : table, puis l'autre nombre */
const spans = pairs =>
  [0, 1].map(side => {
    const numbers = pairs.map(pair => pair.at(side));
    return [Math.min(...numbers), Math.max(...numbers)];
  });

beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => {
  jest.restoreAllMocks();
  UserManager._players = {};
  UserManager._currentUser = null;
});

describe.each([
  ['Quiz', QuizMode],
  ['Défi', ChallengeMode],
])('%s', (_name, Mode) => {
  const questions = profile => {
    play(profile);
    const mode = new Mode();
    return draw(() => generateQuestion(mode.getQuestionOptions()));
  };

  test.each([
    ['×', 12, 1],
    ['×', 10, 1],
    ['÷', 12, 2],
    ['÷', 10, 2],
  ])('%s jusqu’à %i', (operator, max, first) => {
    expect(spans(questions({ operator, max }))).toEqual([
      [first, max],
      [1, max],
    ]);
  });

  test('seules 11 et 12 gardées : elles seules se jouent', () => {
    const tables = new Set(questions({ removed: FIRST_TEN }).map(([table]) => table));
    expect([...tables].sort((a, b) => a - b)).toEqual([11, 12]);
  });

  test.each(['+', '−'])('%s : à 12, aucun calcul hors de ceux d’avant', operator => {
    play({ operator, max: 12 });
    const options = new Mode().getQuestionOptions();
    // Les calculs du niveau moyen, énumérés par l'opération : ceux de tous les joueurs
    const known = new Set(
      getOperation(operator)
        .enumerateOperands('medium')
        .map(({ a, b }) => `${a}|${b}`)
    );
    const drawn = Array.from({ length: DRAWS }, () => generateQuestion(options));
    expect(drawn.filter(({ a, b }) => !known.has(`${a}|${b}`))).toEqual([]);
  });
});

describe('Arcade', () => {
  test('Difficile ajoute 11 et 12 ; Débutant et Moyen gardent leurs tables, jusqu’à × 12', () => {
    play();
    expect(playerLevel('difficile').tables).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(playerLevel('moyen').tables).toEqual(getDifficultySettings('moyen').tables);
    expect(playerLevel('debutant')).toMatchObject({ tables: [2, 3, 4, 5], maxNum: 12 });
  });

  test('à 10, le niveau est celui du jeu', () => {
    play({ max: 10 });
    for (const level of ['debutant', 'moyen', 'difficile']) {
      const settings = getDifficultySettings(level);
      expect(playerLevel(level)).toEqual({ ...settings, maxTable: 10, maxNum: 10 });
    }
  });

  test('toutes les tables du niveau retirées : celles que l’enfant garde se jouent', () => {
    play({ removed: FIRST_TEN });
    expect(playerLevel('moyen').tables).toEqual([11, 12]);
    play({ max: 10, removed: [1, 2, 3, 4, 5, 6, 7, 8] });
    expect(playerLevel('debutant').tables).toEqual([9, 10]);
  });

  test('mêlée à ×, la division joue aussi les tables gardées, pas celles du niveau', () => {
    play({ removed: FIRST_TEN });
    const question = drawArcadeQuestion('÷', playerLevel('debutant'), FIRST_TEN);
    expect([11, 12]).toContain(question.b);
  });

  test('MultiMiam : 108 ne propose pas 801', () => {
    play();
    const game = { operator: '×', currentOperation: { num1: 9, num2: 12 } };
    const values = PacmanQuestions.generateAnswers(game, 108).map(({ value }) => value);
    expect(values).toContain(108);
    expect(values).not.toContain(801);
  });

  test.each([
    ['×', 'debutant', [2, 5], 12],
    ['×', 'moyen', [2, 8], 12],
    ['×', 'difficile', [2, 12], 12],
    ['÷', 'debutant', [2, 5], 12],
    ['÷', 'moyen', [2, 12], 12],
  ])('%s, %s : tables %j, multipliées jusqu’à %i', (operator, level, tables, last) => {
    play({ operator });
    const settings = playerLevel(level);
    const expected = [tables, [1, last]];
    expect(spans(draw(() => drawArcadeQuestion(operator, settings)))).toEqual(expected);

    const game = { operator, difficultySettings: settings, tables: settings.tables };
    const miam = draw(() => {
      const { num1, num2 } = PacmanQuestions.generateOperation(game);
      return { operator, a: num1, b: num2 };
    });
    expect(spans(miam)).toEqual(expected);

    const pairs = Array.from({ length: 250 }, () =>
      drawMemoryCalculations(4, { operator, level, excludedTables: [], ...settings })
    ).flat();
    const memory = pairs.map(({ num1, num2 }) => tableNumbers({ operator, a: num1, b: num2 }));
    expect(spans(memory)).toEqual(expected);
  });
});

describe('réponses en lettres', () => {
  /** Réponses écrites autrement qu'en chiffres, sur 200 tirages de la même question */
  const inWords = question => {
    const quiz = new QuizMode();
    quiz.state.currentQuestion = { type: 'mcq', operator: '×', ...question };
    return Array.from({ length: 200 }, () => quiz.generateOptions())
      .flat()
      .filter(option => option.display !== String(option.value));
  };

  beforeEach(() => {
    store.setTranslations(FR);
    play();
  });
  afterEach(() => store.setTranslations({}));

  test('jamais au-delà de cent : des chiffres parmi des mots donneraient la réponse', () => {
    // 108 côtoie 98 et 96, que les traductions savent écrire : eux seuls seraient en lettres
    expect(inWords({ a: 12, b: 9, answer: 108 })).toEqual([]);
    // La même question à 96 en montre : le contrôle ne tourne pas à vide
    const words = inWords({ a: 12, b: 8, answer: 96 });
    expect(words.length).toBeGreaterThan(0);
    expect(words.find(option => option.value === 96).display).toBe('quatre-vingt-seize');
  });
});
