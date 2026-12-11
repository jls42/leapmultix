/**
 * Voix de l'appareil simulée, pour les tests de js/speech.js : un speechSynthesis qui note
 * chaque énoncé et rend les voix données, puis js/speech.js chargé à neuf, voix allumée, sans
 * son ni bus d'événements réels.
 */

/** Voix telle que speechSynthesis.getVoices() la rend */
export const deviceVoice = (name, lang, localService = true) => ({ name, lang, localService });

/**
 * @param {Object} jestApi - L'objet `jest` du fichier de test
 * @param {string} root - Chemin de `js/` vu du fichier de test : '../js' ou '../../js'
 * @param {Array<{name: string, lang: string, localService: boolean}>} voices
 * @returns {Promise<{speech: Object, spoken: Object[]}>} spoken : les énoncés confiés au navigateur
 */
export async function loadSpeechWithVoices(jestApi, root, voices) {
  jestApi.resetModules();
  jestApi.unstable_mockModule(`${root}/core/audio.js`, () => ({
    AudioManager: { getVolume: () => 1, isMuted: () => false },
  }));
  jestApi.unstable_mockModule(`${root}/core/eventBus.js`, () => ({ eventBus: { on: () => {} } }));
  jestApi.unstable_mockModule(`${root}/core/storage.js`, () => ({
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
  const speech = await import('../../js/speech.js');
  return { speech, spoken };
}

/** À appeler après chaque test : retire la voix simulée */
export function removeDeviceSpeech() {
  delete globalThis.speechSynthesis;
  delete globalThis.SpeechSynthesisUtterance;
}
