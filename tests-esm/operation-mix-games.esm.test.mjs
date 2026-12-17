/* eslint-env jest, node */
/**
 * Parties mélangées : chaque question porte sa propre opération, les réponses comptent dans
 * cette opération, et le record de la partie ne touche jamais ceux d'une opération seule.
 */
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';

const { UserManager } = await import('../js/userManager.js');
const { QuizMode } = await import('../js/modes/QuizMode.js');
const { ChallengeMode } = await import('../js/modes/ChallengeMode.js');
const { drawMemoryCalculations } = await import('../js/arcade-multimemory.js');
const { PacmanQuestions } = await import('../js/multimiam-questions.js');
const { drawArcadeQuestion } = await import('../js/arcade-answers.js');
const { getDifficultySettings } = await import('../js/difficulty.js');
const { playerOperatorDraw, removedTables } = await import('../js/core/player-operations.js');
const { openArcadeSession, noteArcadePlay, closeArcadeSession } = await import(
  '../js/arcade-session.js'
);
const {
  arcadeGamesPlayed,
  emptyModeStats,
  gamesEntries,
  modeEntries,
  normalizeMixStats,
  recordArcadeGame,
  recordChallengeBest,
  recordModeAnswer,
  resetArcadeGame,
} = await import('../js/core/mode-stats.js');

const COMPUTE = new Map([
  ['×', (a, b) => a * b],
  ['+', (a, b) => a + b],
  ['−', (a, b) => a - b],
  ['÷', (a, b) => a / b],
]);

function play(profile) {
  UserManager._players = { Lina: { avatar: 'panda', ...profile } };
  UserManager._currentUser = 'Lina';
}
const MIX = { preferredOperator: '×', preferredOperators: ['×', '÷'] };
const WITHOUT_EASY_TABLES = { globalExclusions: [1, 2, 3, 5, 10], globalEnabled: true };

beforeEach(() => play(MIX));
afterEach(() => {
  UserManager._players = {};
  UserManager._currentUser = null;
});

describe('Quiz et Défi', () => {
  test.each([
    ['Quiz', QuizMode],
    ['Défi', ChallengeMode],
  ])('%s : cinq questions de chaque sur dix', (_name, Mode) => {
    const mode = new Mode();
    const operators = Array.from({ length: 10 }, () => mode.getQuestionOptions().operator);
    expect(operators.filter(operator => operator === '×')).toHaveLength(5);
    expect(operators.filter(operator => operator === '÷')).toHaveLength(5);
  });

  test.each([
    ['Quiz', QuizMode],
    ['Défi', ChallengeMode],
  ])('%s : les tables retirées valent pour les divisions du mélange', (_name, Mode) => {
    const divisions = profile => {
      play({ ...profile, tablePreferences: WITHOUT_EASY_TABLES });
      const mode = new Mode();
      return Array.from({ length: 10 }, () => mode.getQuestionOptions()).filter(
        options => options.operator === '÷'
      );
    };
    for (const options of divisions(MIX)) expect(options.excludeTables).toEqual([1, 2, 3, 5, 10]);
    for (const options of divisions({ preferredOperator: '÷' })) {
      expect(options.excludeTables).toEqual([]);
    }
  });

  test('une nouvelle partie relit les opérations du joueur', () => {
    const quiz = new QuizMode();
    quiz.getQuestionOptions();
    play({ preferredOperator: '+' });
    quiz.resetState();
    expect(quiz.getQuestionOptions().operator).toBe('+');
  });
});

describe('Tables retirées', () => {
  test('elles valent pour les diviseurs d’un mélange avec ×, pas pour une division seule', () => {
    play({ ...MIX, tablePreferences: WITHOUT_EASY_TABLES });
    expect(removedTables('×')).toEqual([1, 2, 3, 5, 10]);
    expect(removedTables('÷')).toEqual([1, 2, 3, 5, 10]);
    expect(removedTables('+')).toEqual([]);
    play({ preferredOperator: '÷', tablePreferences: WITHOUT_EASY_TABLES });
    expect(removedTables('÷')).toEqual([]);
  });

  test('aucune division par une table retirée, à chaque niveau', () => {
    for (const level of ['debutant', 'moyen', 'difficile']) {
      const settings = getDifficultySettings(level);
      for (let draw = 0; draw < 300; draw++) {
        const { a, b, answer } = drawArcadeQuestion('÷', settings, [1, 2, 3, 5, 10]);
        expect([1, 2, 3, 5, 10]).not.toContain(b);
        expect(a / b).toBe(answer);
      }
    }
  });

  test('en Difficile, ne garder que la table de 7 ne donne que des ÷ 7 (ni 11 ni 12)', () => {
    const removed = [1, 2, 3, 4, 5, 6, 8, 9, 10];
    const divisors = Array.from(
      { length: 300 },
      () => drawArcadeQuestion('÷', getDifficultySettings('difficile'), removed).b
    );
    expect(new Set(divisors)).toEqual(new Set([7]));
  });

  test('seule la table de 1 gardée : la division reste jouable', () => {
    const question = drawArcadeQuestion(
      '÷',
      getDifficultySettings('moyen'),
      [2, 3, 4, 5, 6, 7, 8, 9, 10]
    );
    expect(Number.isInteger(question.answer)).toBe(true);
  });
});

describe('Arcade', () => {
  test('MultiMiam : l’opération du jeu suit le calcul affiché', () => {
    const game = { drawOperator: playerOperatorDraw() };
    const seen = new Set();
    for (let draw = 0; draw < 20; draw++) {
      const { num1, num2, operator, result } = PacmanQuestions.generateOperation(game);
      expect(game.operator).toBe(operator);
      expect(COMPUTE.get(operator)(num1, num2)).toBe(result);
      seen.add(operator);
    }
    expect(seen).toEqual(new Set(['×', '÷']));
  });

  test('MultiMemory : paires partagées entre les opérations, résultats tous différents', () => {
    for (let game = 0; game < 50; game++) {
      const pairs = drawMemoryCalculations(8, {
        drawOperator: playerOperatorDraw(),
        level: 'difficile',
        tables: [2, 3, 4, 5, 6, 7, 8, 9, 10],
        excludedTables: [],
      });
      expect(pairs).toHaveLength(8);
      expect(new Set(pairs.map(pair => pair.result)).size).toBe(8);
      expect(pairs.filter(pair => pair.operator === '×')).toHaveLength(4);
    }
  });

  test('la partie se range sous son mélange', () => {
    openArcadeSession('multipop');
    noteArcadePlay();
    expect(closeArcadeSession()).toEqual({ game: 'multipop', operator: '×÷' });
    play({ preferredOperator: '−' });
    openArcadeSession('multipop');
    noteArcadePlay();
    expect(closeArcadeSession()).toEqual({ game: 'multipop', operator: '−' });
  });
});

describe('Records', () => {
  const fresh = () => ({ modeStats: emptyModeStats() });

  test('Défi mélangé : réponses dans leur opération, partie et record à part', () => {
    const data = fresh();
    recordChallengeBest(data, { operator: '×', difficulty: 'easy', score: 50 });
    const answer = { mode: 'challenge', isCorrect: true, gameOperator: '×÷' };
    recordModeAnswer(data, { ...answer, operator: '÷', startsGame: true });
    recordModeAnswer(data, { ...answer, operator: '×', table: 7, startsGame: false });
    recordChallengeBest(data, { operator: '×÷', difficulty: 'easy', score: 900 });
    const [times, divide] = modeEntries(data.modeStats, 'challenge');
    expect(times).toMatchObject({ operator: '×', games: 0, questions: 1, best2: { easy: 50 } });
    expect(divide).toMatchObject({ operator: '÷', games: 0, questions: 1 });
    expect(gamesEntries(data, 'challenge').at(-1)).toMatchObject({
      operator: '×÷',
      games: 1,
      best2: { easy: 900 },
    });
  });

  test('Arcade : record à part, compté dans les parties, remis à zéro avec le jeu', () => {
    const data = fresh();
    recordArcadeGame(data, { game: 'multipop', operator: '×', score: 300, level: 'moyen' });
    recordArcadeGame(data, { game: 'multipop', operator: '×÷', score: 700, level: 'moyen' });
    expect(modeEntries(data.modeStats, 'multipop')).toHaveLength(1);
    expect(modeEntries(data.modeStats, 'multipop')[0].best).toBe(300);
    expect(gamesEntries(data, 'multipop')[1]).toMatchObject({ operator: '×÷', best: 700 });
    expect(arcadeGamesPlayed(data, 'multipop')).toBe(2);
    resetArcadeGame(data, 'multipop');
    expect(gamesEntries(data, 'multipop')).toEqual([]);
  });

  test('une partie d’une seule opération ne crée pas le champ des mélanges', () => {
    const data = fresh();
    recordArcadeGame(data, { game: 'multipop', operator: '+', score: 10, level: 'moyen' });
    recordChallengeBest(data, { operator: '+', difficulty: 'easy', score: 10 });
    expect(Object.hasOwn(data, 'mixStats')).toBe(false);
  });

  test('un champ abîmé se nettoie sans rien inventer', () => {
    expect(normalizeMixStats('x')).toEqual({});
    expect(
      normalizeMixStats({ challenge: { '÷×': { games: 3 }, '×÷': { games: -1 } }, quiz: {} })
    ).toEqual({ challenge: { '×÷': expect.objectContaining({ games: 0 }) } });
  });
});
