/**
 * Voix de l'appareil sans voix de la langue du jeu (js/speech.js) : le navigateur lirait la
 * phrase avec sa voix par défaut, d'une autre langue (un calcul arabe dit « quatre neuf » par
 * une voix française). La phrase n'est alors pas lue, et le moteur le dit (speaksLanguage).
 * Une liste de voix vide (pas encore chargée) ne prouve rien : la phrase est lue comme avant.
 */
import { jest } from '@jest/globals';

const voice = (name, lang, localService = true) => ({ name, lang, localService });

/** Le jeu dans une langue, l'appareil ayant ces voix : ce qui est confié au navigateur */
async function sayWith(voices, gameLang) {
  jest.resetModules();
  jest.unstable_mockModule('../js/core/audio.js', () => ({
    AudioManager: { getVolume: () => 1, isMuted: () => false },
  }));
  jest.unstable_mockModule('../js/core/eventBus.js', () => ({ eventBus: { on: () => {} } }));
  jest.unstable_mockModule('../js/core/storage.js', () => ({
    default: { loadVoiceEnabled: () => true },
  }));
  const spoken = [];
  globalThis.speechSynthesis = {
    cancel: () => {},
    speak: utterance => spoken.push(utterance),
    speaking: false,
    pending: false,
    getVoices: () => voices,
  };
  globalThis.SpeechSynthesisUtterance = function SpeechSynthesisUtterance(text) {
    this.text = String(text ?? '');
  };
  const speech = await import('../js/speech.js');
  speech.updateSpeechVoice(gameLang);
  const engine = speech.getSynthesisEngine();
  const failed = jest.fn();
  engine.start('9 × 4 = ?', {
    volume: 1,
    onStarted: () => {},
    onEnded: () => {},
    onFailed: failed,
  });
  return { spoken, failed, speaksLanguage: engine.speaksLanguage() };
}

let warn;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
  delete globalThis.speechSynthesis;
  delete globalThis.SpeechSynthesisUtterance;
});

const FRENCH = voice('Google français', 'fr-FR', false);

describe('Voix de l’appareil : langue absente', () => {
  test('arabe, l’appareil n’a que du français : rien n’est lu, la phrase échoue', async () => {
    const { spoken, failed, speaksLanguage } = await sayWith([FRENCH], 'ar');
    expect(spoken).toEqual([]);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(speaksLanguage).toBe(false);
  });

  test('liste de voix vide (pas encore chargée) : la phrase est confiée au navigateur', async () => {
    const { spoken, failed, speaksLanguage } = await sayWith([], 'ar');
    expect(spoken).toHaveLength(1);
    expect(failed).not.toHaveBeenCalled();
    expect(speaksLanguage).toBe(true);
  });

  test('une voix arabe d’une autre région (ar-EG) suffit', async () => {
    const { spoken, speaksLanguage } = await sayWith([FRENCH, voice('Salma', 'ar-EG')], 'ar');
    expect(spoken).toHaveLength(1);
    expect(spoken[0].lang).toBe('ar-SA');
    expect(speaksLanguage).toBe(true);
  });

  test('langue écrite avec un tiret bas (ar_SA, Android) : reconnue', async () => {
    const { spoken } = await sayWith([FRENCH, voice('Arabic', 'ar_SA')], 'ar');
    expect(spoken).toHaveLength(1);
  });

  test('le français avec une voix française : lu comme avant', async () => {
    const { spoken, failed } = await sayWith([FRENCH], 'fr');
    expect(spoken).toHaveLength(1);
    expect(failed).not.toHaveBeenCalled();
  });

  test('seule voix arabe de piètre qualité (eSpeak) : lue quand même, dans sa langue', async () => {
    const { spoken, speaksLanguage } = await sayWith([FRENCH, voice('eSpeak Arabic', 'ar')], 'ar');
    expect(spoken).toHaveLength(1);
    expect(speaksLanguage).toBe(true);
  });

  test('voix sans langue déclarée : on ne sait pas, la phrase est lue', async () => {
    const { spoken } = await sayWith([voice('Voix du système', '')], 'ar');
    expect(spoken).toHaveLength(1);
  });

  test('par la file : rien n’est lu, un seul avertissement clair', async () => {
    jest.resetModules();
    jest.unstable_mockModule('../js/core/audio.js', () => ({
      AudioManager: { getVolume: () => 1, isMuted: () => false },
    }));
    jest.unstable_mockModule('../js/core/eventBus.js', () => ({ eventBus: { on: () => {} } }));
    jest.unstable_mockModule('../js/core/storage.js', () => ({
      default: { loadVoiceEnabled: () => true },
    }));
    const spoken = [];
    globalThis.speechSynthesis = {
      cancel: () => {},
      speak: utterance => spoken.push(utterance),
      speaking: false,
      pending: false,
      getVoices: () => [FRENCH],
    };
    globalThis.SpeechSynthesisUtterance = function SpeechSynthesisUtterance(text) {
      this.text = String(text ?? '');
    };
    const speech = await import('../js/speech.js');
    speech.updateSpeechVoice('ar');
    speech.speak('مرحبا');
    speech.speak('9 × 4 = ?');
    expect(spoken).toEqual([]);
    const notices = warn.mock.calls.filter(([message]) => /indisponible/.test(String(message)));
    expect(notices).toHaveLength(1);
    expect(String(notices[0][0])).toContain('aucune voix ar-SA');
  });
});
