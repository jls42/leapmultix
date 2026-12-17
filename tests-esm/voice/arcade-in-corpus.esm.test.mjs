/* eslint-env jest, node */
/**
 * Les jeux d'Arcade lisent leur question à voix haute, dite court (js/arcade-question.js).
 * Chaque calcul qu'un jeu peut poser doit donc avoir sa phrase dans le corpus de la voix
 * enregistrée (scripts/voice/corpus.mjs), dans les trois langues : une phrase absente n'aurait
 * pas de clip et retomberait sur la voix de l'appareil sans que personne ne le voie.
 * Rien n'est tiré au hasard : les calculs sont énumérés, comme le fait le générateur
 * (questionGenerator.js : tables en multiplication, enumerateOperands du niveau sinon), à la
 * plus grande limite qu'un joueur peut choisir (core/table-limits.js).
 */
import { describe, test, expect } from '@jest/globals';

const { buildCorpus, readTranslations, LANGS } = await import('../../scripts/voice/corpus.mjs');
const { spokenShortQuestion, normalizeSpokenText } = await import('../../js/core/spoken-text.js');
const { formatMessage } = await import('../../js/core/message-format.js');
const { EXTENDED_MAX_TABLE, tablesUpTo } = await import('../../js/core/table-limits.js');
const { DIFFICULTY_SETTINGS } = await import('../../js/difficulty.js');
const { getOperation, fallbackCalculation } = await import(
  '../../js/core/operations/OperationRegistry.js'
);

const OPERATORS = ['×', '+', '−', '÷'];
const LEVELS = Object.entries(DIFFICULTY_SETTINGS);
/** Tables et nombres de la multiplication : une table à revoir peut sortir à tout niveau */
const TABLES = tablesUpTo(EXTENDED_MAX_TABLE);

/** Calculs qu'un jeu d'Arcade peut poser, pour une opération et un niveau */
function arcadeCalculations(operator, settings) {
  const { num1, num2 } = fallbackCalculation(operator);
  const pairs =
    operator === '×'
      ? TABLES.flatMap(a => TABLES.map(b => ({ a, b })))
      : [10, 12].flatMap(max =>
          getOperation(operator).enumerateOperands(settings.questionDifficulty, max)
        );
  return [{ a: num1, b: num2 }, ...pairs].map(({ a, b }) => `${a} ${operator} ${b} = ?`);
}

/**
 * Traducteur du jeu : le texte de la clé rempli par formatMessage dans la langue (en coréen,
 * la particule que le nombre demande : « 6 곱하기 7은? »), ou null
 */
function translatorOf(dict, lang) {
  const texts = new Map(Object.entries(dict));
  return (key, params = {}) => {
    const text = texts.get(key);
    return typeof text === 'string' ? formatMessage(text, params, lang) : null;
  };
}

// En multiplication, les jeux tirent une table du niveau fois un nombre jusqu'à la limite du
// joueur. Un niveau sans table ferait tirer parmi les nombres du niveau, sans suivre cette
// limite : ce test échoue alors
test('chaque niveau a ses tables, toutes parmi celles énumérées ici', () => {
  for (const [, settings] of LEVELS) {
    expect(settings.tables.length).toBeGreaterThan(0);
    expect(TABLES).toEqual(expect.arrayContaining(settings.tables));
  }
});

describe.each(LANGS)('%s : chaque question d’Arcade a sa phrase dans le corpus', lang => {
  const dict = readTranslations(lang);
  const translate = translatorOf(dict, lang);
  const corpus = new Set(buildCorpus(lang, dict).map(entry => entry.text));

  test.each(
    OPERATORS.flatMap(operator => LEVELS.map(([level, settings]) => [operator, level, settings]))
  )('%s, niveau %s', (operator, _level, settings) => {
    const questions = arcadeCalculations(operator, settings);
    const missing = questions
      .map(question => normalizeSpokenText(spokenShortQuestion(question, translate)))
      .filter(phrase => !corpus.has(phrase));
    expect(questions.length).toBeGreaterThan(20);
    expect(missing).toEqual([]);
  });
});
