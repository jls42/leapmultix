/**
 * Voix de l'appareil sans voix de la langue du jeu (js/speech.js) : le navigateur lirait la
 * phrase avec sa voix par défaut, d'une autre langue (un calcul arabe dit « quatre neuf » par
 * une voix française). La phrase n'est alors pas lue, et le moteur le dit (speaksLanguage).
 * Une liste de voix vide (pas encore chargée) ne prouve rien : la phrase est lue comme avant.
 */
import { jest } from '@jest/globals';
import {
  deviceVoice as voice,
  loadSpeechWithVoices,
  removeDeviceSpeech,
} from './helpers/device-speech.mjs';

const FRENCH = voice('Google français', 'fr-FR', false);

/** Le jeu dans une langue, l'appareil ayant ces voix : une phrase confiée au moteur */
async function sayWith(voices, gameLang) {
  const { speech, spoken } = await loadSpeechWithVoices(jest, '../js', voices);
  speech.updateSpeechVoice(gameLang);
  const engine = speech.getSynthesisEngine();
  const failed = jest.fn();
  engine.start('9 × 4 = ?', { volume: 1, onStarted() {}, onEnded() {}, onFailed: failed });
  return {
    read: spoken.map(utterance => utterance.lang),
    failed: failed.mock.calls.length,
    speaksLanguage: engine.speaksLanguage(),
  };
}

let warn;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
  removeDeviceSpeech();
});

const SILENT = { read: [], failed: 1, speaksLanguage: false };
const READ_IN_ARABIC = { read: ['ar-SA'], failed: 0, speaksLanguage: true };

describe('Voix de l’appareil : langue absente', () => {
  test.each([
    ['arabe, l’appareil n’a que du français : rien n’est lu', [FRENCH], 'ar', SILENT],
    ['liste de voix vide (pas encore chargée) : confiée au navigateur', [], 'ar', READ_IN_ARABIC],
    [
      'une voix arabe d’une autre région (ar-EG) suffit',
      [FRENCH, voice('Salma', 'ar-EG')],
      'ar',
      READ_IN_ARABIC,
    ],
    [
      'langue écrite avec un tiret bas (ar_SA, Android)',
      [FRENCH, voice('Arabic', 'ar_SA')],
      'ar',
      READ_IN_ARABIC,
    ],
    [
      'seule voix arabe de piètre qualité (eSpeak) : lue, dans sa langue',
      [FRENCH, voice('eSpeak Arabic', 'ar')],
      'ar',
      READ_IN_ARABIC,
    ],
    [
      'voix sans langue déclarée : on ne sait pas, la phrase est lue',
      [voice('Voix du système', '')],
      'ar',
      READ_IN_ARABIC,
    ],
    [
      'le français avec une voix française : lu comme avant',
      [FRENCH],
      'fr',
      { read: ['fr-FR'], failed: 0, speaksLanguage: true },
    ],
  ])('%s', async (_label, voices, gameLang, expected) => {
    expect(await sayWith(voices, gameLang)).toEqual(expected);
  });

  test('par la file : rien n’est lu, un seul avertissement clair', async () => {
    const { speech, spoken } = await loadSpeechWithVoices(jest, '../js', [FRENCH]);
    speech.updateSpeechVoice('ar');
    speech.speak('مرحبا');
    speech.speak('9 × 4 = ?');
    expect(spoken).toEqual([]);
    const notices = warn.mock.calls.filter(([message]) => /indisponible/.test(String(message)));
    expect(notices).toHaveLength(1);
    expect(String(notices[0][0])).toContain('aucune voix ar-SA');
  });
});
