/**
 * Tests E2E - La voix dans les jeux d'Arcade : dans Chrome, chacun des six jeux à calcul fait
 * lire sa question dès qu'elle s'affiche, dite court (« 7 fois 5 ? »), et MultiMemory, qui n'a
 * pas de question, ne lit aucun calcul. La voix du jeu est remplacée par un moteur qui note les
 * phrases reçues : rien ne sonne, et le résultat ne dépend ni de la langue ni des clips.
 * Avant la v117, aucun jeu d'Arcade ne lisait son calcul.
 * @jest-environment node
 */

import { describe, expect, test } from '@jest/globals';
import { createUserAndSkipIntro, pressButton, launchArcadeGame } from '../helpers/game-session.mjs';
import { chromeSession } from '../helpers/chrome-session.mjs';
import { NO_SEASON } from '../../js/core/seasons.js';

const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const GAMES_WITH_A_QUESTION = [
  'invasion',
  'multimiam',
  'multisnake',
  'multipop',
  'multigoal',
  'multiturbo',
];

// Dans la page : la voix allumée, et un moteur qui note chaque phrase au lieu de la dire
const LISTEN = `(async () => {
  const speech = await import('/js/speech.js');
  globalThis.__said = [];
  speech.setVoiceEnabledResolver(() => true);
  speech.setSpeechEngine({
    start(text, hooks) {
      globalThis.__said.push(text);
      const timer = setTimeout(() => hooks.onEnded(), 300);
      return { stop: () => clearTimeout(timer) };
    },
  });
})()`;

// La question du bandeau, et la phrase que le jeu doit en dire (la forme courte des modes)
const QUESTION_AND_PHRASE = `(async () => {
  const text = document.querySelector('#game .arcade-question')?.textContent ?? '';
  const { toSpokenShortQuestion } = await import('/js/ui-feedback.js');
  return { text, phrase: toSpokenShortQuestion(text), said: [...globalThis.__said] };
})()`;

async function openArcade(chrome) {
  const page = await chrome.newPage();
  await page.setViewport(PHONE);
  await page.goto(`${chrome.server.url}?saison=${NO_SEASON}`, chrome.server.gotoOptions);
  await createUserAndSkipIntro(page);
  await page.evaluate(LISTEN);
  await pressButton(page, '.mode-btn[data-mode="arcade"]');
  return page;
}

describe('La voix dans les jeux d’Arcade (E2E)', () => {
  const chrome = chromeSession();

  test.each(GAMES_WITH_A_QUESTION)(
    '%s : la question affichée est lue, dite court',
    async game => {
      const page = await openArcade(chrome);
      await launchArcadeGame(page, game);
      await page.waitForFunction(
        () => /=\s\?$/.test(document.querySelector('#game .arcade-question')?.textContent ?? ''),
        { timeout: 10000 }
      );
      await page.waitForFunction(() => globalThis.__said.some(text => /\d/.test(text)), {
        timeout: 10000,
      });
      const seen = await page.evaluate(QUESTION_AND_PHRASE);
      expect(seen.text).toMatch(/^\d+ [×+−÷] \d+ = \?$/);
      expect(seen.said.filter(text => /\d/.test(text))).toEqual([seen.phrase]);
    },
    60000
  );

  test('multimemory : aucun calcul n’est lu', async () => {
    const page = await openArcade(chrome);
    await launchArcadeGame(page, 'multimemory');
    await new Promise(resolve => setTimeout(resolve, 2500));
    const said = await page.evaluate(() => [...globalThis.__said]);
    expect(said.filter(text => /\d/.test(text))).toEqual([]);
  }, 60000);
});
