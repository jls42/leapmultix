/* eslint-env jest, node */
/**
 * La voix des jeux d'Arcade (js/arcade-voice.js) : la question annoncée par le bandeau est lue,
 * dite court, avec les mots de la langue. Seul speak() est écouté ; les mots viennent des vraies
 * traductions françaises.
 */
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import fs from 'node:fs';

const texts = new Map(
  Object.entries(JSON.parse(fs.readFileSync('assets/translations/fr.json', 'utf8')))
);
const speak = jest.fn();
jest.unstable_mockModule('../js/speech.js', () => ({ speak }));
jest.unstable_mockModule('../js/i18n.js', () => ({
  getTranslation: (key, params = {}) =>
    (texts.get(key) ?? `[${key}]`).replaceAll(/\{(\w+)\}/g, (_, name) =>
      String(new Map(Object.entries(params)).get(name) ?? '')
    ),
}));

const { eventBus } = await import('../js/core/eventBus.js');
const { writeArcadeQuestion, ARCADE_QUESTION_EVENT } = await import('../js/arcade-question.js');
const { sayArcadeQuestion } = await import('../js/arcade-voice.js');

const NBSP = '\u00a0';
const said = () => speak.mock.calls.map(([text]) => text);

beforeEach(() => {
  speak.mockClear();
});

describe('La question dite court', () => {
  test.each([
    ['7 × 5 = ?', `7 fois 5${NBSP}?`],
    ['12 + 8 = ?', `12 plus 8${NBSP}?`],
    ['15 − 6 = ?', `15 moins 6${NBSP}?`],
    ['56 ÷ 7 = ?', `56 divisé par 7${NBSP}?`],
  ])('« %s » se dit « %s »', (text, spoken) => {
    sayArcadeQuestion(text);
    expect(said()).toEqual([spoken]);
  });
});

describe('Le module écoute le bandeau', () => {
  test('une question annoncée est lue une fois', () => {
    eventBus.emit(ARCADE_QUESTION_EVENT, { text: '9 × 3 = ?' });
    expect(said()).toEqual([`9 fois 3${NBSP}?`]);
  });

  test('du bandeau à la voix : la question se lit, sa réponse non, la suivante oui', () => {
    const question = document.createElement('span');
    writeArcadeQuestion('7 × 5 = ?', question);
    writeArcadeQuestion('7 × 5 = ?', question);
    writeArcadeQuestion(['7', '×', '5', '=', '35'].join(NBSP), question);
    writeArcadeQuestion('3 × 4 = ?', question);
    expect(said()).toEqual([`7 fois 5${NBSP}?`, `3 fois 4${NBSP}?`]);
  });

  test('le libellé de l’opération écrit à l’ouverture du bandeau ne se lit pas', () => {
    writeArcadeQuestion('Multiplication', document.createElement('span'));
    expect(speak).not.toHaveBeenCalled();
  });
});
