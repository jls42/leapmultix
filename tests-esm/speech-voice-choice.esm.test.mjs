/**
 * Voix de l'appareil (js/speech.js, getBestVoice) : une voix locale d'abord, rien ne quitte
 * l'appareil ; une voix réseau (« Google français » de Chrome, qui envoie chaque phrase à
 * son service) seulement si l'appareil n'a aucune voix de la langue. Les voix de piètre
 * qualité (eSpeak…) restent écartées, et la région exacte passe avant les autres.
 */
import { jest } from '@jest/globals';
import {
  deviceVoice as voice,
  loadSpeechWithVoices,
  removeDeviceSpeech,
} from './helpers/device-speech.mjs';

/** Voix que le jeu donne à sa première phrase, l'appareil ayant ces voix */
async function chosenVoice(voices, gameLang = 'fr') {
  const { speech, spoken } = await loadSpeechWithVoices(jest, '../js', voices);
  speech.updateSpeechVoice(gameLang);
  speech.speak('Bonjour');
  return spoken.at(-1)?.voice?.name ?? null;
}

afterEach(removeDeviceSpeech);

const GOOGLE_FR = voice('Google français', 'fr-FR', false);

describe('Voix de l’appareil', () => {
  test('une voix locale passe avant « Google français », voix réseau de Chrome', async () => {
    const hortense = voice('Microsoft Hortense - French (France)', 'fr-FR', true);
    expect(await chosenVoice([GOOGLE_FR, hortense])).toBe(hortense.name);
  });

  test('une voix locale préférée passe avant les autres voix locales', async () => {
    const voices = [voice('Autre', 'fr-FR', true), voice('Amelie', 'fr-FR', true), GOOGLE_FR];
    expect(await chosenVoice(voices)).toBe('Amelie');
  });

  test('la région exacte d’abord, entre voix locales', async () => {
    const voices = [voice('Sylvie', 'fr-CA', true), voice('Julie', 'fr-FR', true), GOOGLE_FR];
    expect(await chosenVoice(voices)).toBe('Julie');
  });

  test('aucune voix locale : la voix réseau préférée', async () => {
    const voices = [voice('Autre réseau', 'fr-FR', false), GOOGLE_FR];
    expect(await chosenVoice(voices)).toBe('Google français');
  });

  test('une voix locale de piètre qualité (eSpeak) ne passe pas devant la voix réseau', async () => {
    const voices = [voice('eSpeak French', 'fr', true), GOOGLE_FR];
    expect(await chosenVoice(voices)).toBe('Google français');
  });

  test('anglais : une voix locale passe avant « Google US English »', async () => {
    const voices = [
      voice('Google US English', 'en-US', false),
      voice('Microsoft Zira - English (United States)', 'en-US', true),
    ];
    expect(await chosenVoice(voices, 'en')).toBe('Microsoft Zira - English (United States)');
  });
});
