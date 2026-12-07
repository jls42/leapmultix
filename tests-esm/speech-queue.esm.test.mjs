/* eslint-env jest, node */
/**
 * File de parole (js/speech.js) : deux emplacements, jetons, fin bornée, arrêts. Un
 * moteur factice rend chaque événement déterministe : on décide quand une phrase part,
 * finit ou échoue.
 */
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';

const audioState = { volume: 1, muted: false };
const storageState = { voiceEnabled: true };
const busHandlers = [];

jest.unstable_mockModule('../js/core/storage.js', () => ({
  default: { loadVoiceEnabled: () => storageState.voiceEnabled },
}));
jest.unstable_mockModule('../js/core/audio.js', () => ({
  AudioManager: { getVolume: () => audioState.volume, isMuted: () => audioState.muted },
}));
jest.unstable_mockModule('../js/core/eventBus.js', () => ({
  eventBus: { on: (name, handler) => busHandlers.push({ name, handler }) },
}));

const speech = await import('../js/speech.js');
const {
  speak,
  cancelSpeech,
  setSpeechEngine,
  getSynthesisEngine,
  estimateSpeechDurationMs,
  updateSpeechVoice,
  holdSpeechDecision,
  isSpeechDecisionPending,
  preloadSpeech,
  whenSpeechEnds,
} = speech;

/** Moteur factice : chaque phrase reçue garde ses rappels et sa poignée */
function createFakeEngine() {
  const starts = [];
  return {
    starts,
    texts: () => starts.map(s => s.text),
    last: () => starts.at(-1),
    start(text, ctx) {
      const handle = { stop: jest.fn(), setVolume: jest.fn() };
      starts.push({ text, ctx, handle });
      return handle;
    },
  };
}

function emitVolume(detail) {
  for (const { name, handler } of busHandlers) {
    if (name === 'volumeChanged') handler({ detail });
  }
}

let engine;

beforeEach(() => {
  // Aucune attente de décision laissée par un test précédent
  cancelSpeech();
  holdSpeechDecision()();
  storageState.voiceEnabled = true;
  emitVolume({ volume: 1, muted: false });
  engine = createFakeEngine();
  setSpeechEngine(engine);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  cancelSpeech();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Règles de la file', () => {
  test('une phrase part tout de suite quand rien ne parle', () => {
    speak('Bravo !');
    expect(engine.texts()).toEqual(['Bravo !']);
  });

  test('les marques de sens d’écriture d’un calcul ne sont pas dites', () => {
    speak('من \u20663 × 1\u2069 إلى \u20663 × 10\u2069');
    expect(engine.texts()).toEqual(['من 3 × 1 إلى 3 × 10']);
  });

  test('une phrase normale coupe la phrase normale en cours', () => {
    speak('Combien font 7 fois 8 ?');
    const question = engine.last();
    speak('Bravo !');
    expect(question.handle.stop).toHaveBeenCalledTimes(1);
    expect(engine.texts()).toEqual(['Combien font 7 fois 8 ?', 'Bravo !']);
  });

  test('une annonce coupe la phrase en cours, annonce précédente comprise : la dernière gagne', () => {
    speak('Bravo !');
    const bravo = engine.last();
    speak('Mode Quiz', { priority: 'high' });
    const quiz = engine.last();
    speak('Mode Défi', { priority: 'high' });
    expect(bravo.handle.stop).toHaveBeenCalledTimes(1);
    expect(quiz.handle.stop).toHaveBeenCalledTimes(1);
    expect(engine.texts()).toEqual(['Bravo !', 'Mode Quiz', 'Mode Défi']);
  });

  test('une phrase normale attend la fin de l’annonce, sans la couper ni s’y coller', () => {
    speak('Mode Quiz', { priority: 'high' });
    const announcement = engine.last();
    speak('Combien font 7 fois 8 ?');
    expect(announcement.handle.stop).not.toHaveBeenCalled();
    expect(engine.texts()).toEqual(['Mode Quiz']);

    announcement.ctx.onEnded();
    // Deux énoncés distincts : jamais « Mode Quiz. Combien font… »
    expect(engine.texts()).toEqual(['Mode Quiz', 'Combien font 7 fois 8 ?']);
  });

  test('en attente, la dernière phrase arrivée gagne', () => {
    speak('Mode Quiz', { priority: 'high' });
    speak('Combien font 2 fois 3 ?');
    speak('Combien font 7 fois 8 ?');
    engine.last().ctx.onEnded();
    expect(engine.texts()).toEqual(['Mode Quiz', 'Combien font 7 fois 8 ?']);
  });

  test('une phrase en file attend la fin de la phrase en cours sans la couper', () => {
    speak('Bravo !');
    const bravo = engine.last();
    speak('Combien font 7 fois 8 ?', { queue: true });
    expect(bravo.handle.stop).not.toHaveBeenCalled();
    expect(engine.texts()).toEqual(['Bravo !']);

    bravo.ctx.onEnded();
    expect(engine.texts()).toEqual(['Bravo !', 'Combien font 7 fois 8 ?']);
  });

  test('une phrase en file part tout de suite quand rien ne parle', () => {
    speak('Combien font 7 fois 8 ?', { queue: true });
    expect(engine.texts()).toEqual(['Combien font 7 fois 8 ?']);
  });

  test('une phrase en file est oubliée quand une autre phrase arrive', () => {
    speak('Bravo !');
    const bravo = engine.last();
    speak('Combien font 7 fois 8 ?', { queue: true });
    speak('Raté ! La bonne réponse est 56.');
    expect(bravo.handle.stop).toHaveBeenCalledTimes(1);

    engine.last().ctx.onEnded();
    expect(engine.texts()).toEqual(['Bravo !', 'Raté ! La bonne réponse est 56.']);
  });

  test('cancelSpeech coupe la phrase en cours et oublie celle en attente', () => {
    speak('Bravo !');
    const bravo = engine.last();
    speak('Combien font 7 fois 8 ?', { queue: true });
    cancelSpeech();
    expect(bravo.handle.stop).toHaveBeenCalledTimes(1);

    // La fin tardive de la phrase coupée ne fait rien partir
    bravo.ctx.onEnded();
    expect(engine.texts()).toEqual(['Bravo !']);

    // La question oubliée ne ressort pas après la phrase suivante
    speak('Mode Quiz', { priority: 'high' });
    engine.last().ctx.onEnded();
    expect(engine.texts()).toEqual(['Bravo !', 'Mode Quiz']);
  });

  test('les événements tardifs d’une phrase coupée sont ignorés : ni lecture, ni repli signalé', () => {
    speak('Combien font 7 fois 8 ?');
    const question = engine.last();
    speak('Mode Quiz', { priority: 'high' });
    speak('Combien font 2 fois 3 ?');

    question.ctx.onStarted();
    question.ctx.onFailed(new Error('clip absent'));
    question.ctx.onEnded();
    question.ctx.setDeadline(0);
    expect(engine.texts()).toEqual(['Combien font 7 fois 8 ?', 'Mode Quiz']);
    expect(console.warn).not.toHaveBeenCalled();
  });

  test('un échec du moteur fait passer à la suite et ne se signale qu’une fois', () => {
    speak('Mode Quiz', { priority: 'high' });
    speak('Combien font 7 fois 8 ?');
    engine.last().ctx.onFailed(new Error('voix absente'));
    expect(engine.texts()).toEqual(['Mode Quiz', 'Combien font 7 fois 8 ?']);
    engine.last().ctx.onFailed(new Error('voix absente'));
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  test('chaque phrase part seule vers le moteur, avec son propre jeton', () => {
    speak('Mode Quiz', { priority: 'high' });
    speak('Combien font 7 fois 8 ?');
    engine.last().ctx.onEnded();
    const [first, second] = engine.starts;
    expect(second.ctx.token).toBeGreaterThan(first.ctx.token);
  });
});

describe('Phrase en plusieurs parties (« Oui, 42 ! », puis « Super ! »)', () => {
  const PARTS = ['Oui, 42 !', 'Super !'];

  test('les parties partent l’une après l’autre, chacune seule vers le moteur, avec son jeton', () => {
    speak(PARTS);
    expect(engine.texts()).toEqual(['Oui, 42 !']);
    const number = engine.last();
    number.ctx.onEnded();
    expect(engine.texts()).toEqual(['Oui, 42 !', 'Super !']);
    expect(number.handle.stop).not.toHaveBeenCalled();
    expect(engine.last().ctx.token).not.toBe(number.ctx.token);
  });

  test('la phrase en file attend la fin de la dernière partie, pas de la première', () => {
    speak(PARTS);
    speak('Combien font 7 fois 8 ?', { queue: true });
    engine.last().ctx.onEnded();
    // Le bravo passe avant la question, qui ne prend pas sa place
    expect(engine.texts()).toEqual(['Oui, 42 !', 'Super !']);
    engine.last().ctx.onEnded();
    expect(engine.texts()).toEqual(['Oui, 42 !', 'Super !', 'Combien font 7 fois 8 ?']);
  });

  test('couper pendant la première partie oublie la seconde', () => {
    speak(PARTS);
    const number = engine.last();
    cancelSpeech();
    expect(number.handle.stop).toHaveBeenCalledTimes(1);
    // Fin tardive de la partie coupée : rien ne part
    number.ctx.onEnded();
    expect(engine.texts()).toEqual(['Oui, 42 !']);
  });

  test('une phrase normale arrivée pendant la première partie coupe toute la phrase', () => {
    speak(PARTS);
    const number = engine.last();
    speak('Raté !');
    expect(number.handle.stop).toHaveBeenCalledTimes(1);
    expect(engine.texts()).toEqual(['Oui, 42 !', 'Raté !']);
    engine.last().ctx.onEnded();
    expect(engine.texts()).toEqual(['Oui, 42 !', 'Raté !']);
  });

  test('une partie qui échoue laisse passer la suivante', () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    speak(PARTS);
    engine.last().ctx.onFailed({ error: 'network' });
    expect(engine.texts()).toEqual(['Oui, 42 !', 'Super !']);
    errors.mockRestore();
  });

  test('une partie qui ne peut pas se dire est sautée ; aucune : rien ne part', () => {
    speak(['[feedback_correct_spoken]', 'Super !']);
    expect(engine.texts()).toEqual(['Super !']);
    speak(['', '[correct]'], { queue: true });
    engine.last().ctx.onEnded();
    expect(engine.texts()).toEqual(['Super !']);
  });

  test('chaque partie a sa fin bornée : un son bloqué sur la première laisse partir la seconde', async () => {
    jest.useFakeTimers();
    speak(PARTS);
    const stuck = engine.last();
    stuck.ctx.onStarted();
    await jest.advanceTimersByTimeAsync(estimateSpeechDurationMs('Oui, 42 !') + 10);
    expect(stuck.handle.stop).toHaveBeenCalledTimes(1);
    expect(engine.texts()).toEqual(['Oui, 42 !', 'Super !']);
  });

  test('la parole ne se tait qu’après la dernière partie', async () => {
    speak(PARTS);
    let silent = false;
    void whenSpeechEnds().then(() => {
      silent = true;
    });
    engine.last().ctx.onEnded();
    await Promise.resolve();
    expect(silent).toBe(false);
    engine.last().ctx.onEnded();
    await Promise.resolve();
    await Promise.resolve();
    expect(silent).toBe(true);
  });

  test('retenue pendant la première décision, la phrase garde ses parties', () => {
    const release = holdSpeechDecision();
    speak(PARTS);
    expect(engine.texts()).toEqual([]);
    release();
    expect(engine.texts()).toEqual(['Oui, 42 !']);
    engine.last().ctx.onEnded();
    expect(engine.texts()).toEqual(['Oui, 42 !', 'Super !']);
  });
});

describe('Fin bornée', () => {
  test('un son bloqué ne retient rien : au-delà de la durée estimée, la file avance', async () => {
    jest.useFakeTimers();
    speak('Mode Quiz', { priority: 'high' });
    const stuck = engine.last();
    speak('Combien font 7 fois 8 ?');
    stuck.ctx.onStarted();

    await jest.advanceTimersByTimeAsync(estimateSpeechDurationMs('Mode Quiz') - 10);
    expect(engine.texts()).toEqual(['Mode Quiz']);
    await jest.advanceTimersByTimeAsync(20);
    expect(stuck.handle.stop).toHaveBeenCalledTimes(1);
    expect(engine.texts()).toEqual(['Mode Quiz', 'Combien font 7 fois 8 ?']);
  });

  test('une phrase qui ne démarre jamais est aussi tenue pour finie', async () => {
    jest.useFakeTimers();
    speak('Mode Quiz', { priority: 'high' });
    const silent = engine.last();
    speak('Combien font 7 fois 8 ?');
    await jest.advanceTimersByTimeAsync(4000 + estimateSpeechDurationMs('Mode Quiz') + 10);
    expect(silent.handle.stop).toHaveBeenCalledTimes(1);
    expect(engine.texts()).toEqual(['Mode Quiz', 'Combien font 7 fois 8 ?']);
  });

  test('le moteur peut fixer lui-même la fin bornée (durée réelle d’un clip)', async () => {
    jest.useFakeTimers();
    speak('Mode Quiz', { priority: 'high' });
    const clip = engine.last();
    speak('Combien font 7 fois 8 ?');
    clip.ctx.setDeadline(300);
    await jest.advanceTimersByTimeAsync(310);
    expect(clip.handle.stop).toHaveBeenCalledTimes(1);
    expect(engine.texts()).toEqual(['Mode Quiz', 'Combien font 7 fois 8 ?']);
  });

  test('la fin estimée grandit avec le texte', () => {
    expect(estimateSpeechDurationMs('Combien font 7 fois 8 ?')).toBeGreaterThan(
      estimateSpeechDurationMs('Bravo !')
    );
  });
});

describe('Fin de la parole (whenSpeechEnds)', () => {
  /** Promesse et son état, lisible après chaque étape */
  function watch(promise) {
    const state = { settled: false };
    promise.then(() => {
      state.settled = true;
    });
    return state;
  }
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));

  test('tenue tout de suite quand rien ne parle', async () => {
    const silence = watch(whenSpeechEnds());
    await flush();
    expect(silence.settled).toBe(true);
  });

  test('tenue à la fin de la phrase en cours, pas avant', async () => {
    speak('Raté ! La bonne réponse est 56.');
    const explanation = engine.last();
    const silence = watch(whenSpeechEnds());
    explanation.ctx.onStarted();
    await flush();
    expect(silence.settled).toBe(false);

    explanation.ctx.onEnded();
    await flush();
    expect(silence.settled).toBe(true);
  });

  test('une phrase en attente est dite avant : la parole ne se tait qu’après elle', async () => {
    speak('Bravo !');
    const bravo = engine.last();
    speak('Combien font 7 fois 8 ?', { queue: true });
    const silence = watch(whenSpeechEnds());

    bravo.ctx.onEnded();
    await flush();
    expect(silence.settled).toBe(false);
    expect(engine.texts()).toEqual(['Bravo !', 'Combien font 7 fois 8 ?']);

    engine.last().ctx.onEnded();
    await flush();
    expect(silence.settled).toBe(true);
  });

  test('tenue quand la parole est coupée', async () => {
    speak('Raté ! La bonne réponse est 56.');
    const silence = watch(whenSpeechEnds());
    cancelSpeech();
    await flush();
    expect(silence.settled).toBe(true);
  });

  test('tenue à l’échéance d’une phrase dont la fin n’est jamais signalée', async () => {
    jest.useFakeTimers();
    speak('Raté ! La bonne réponse est 56.');
    const silence = watch(whenSpeechEnds());
    engine.last().ctx.onStarted();
    await jest.advanceTimersByTimeAsync(
      estimateSpeechDurationMs('Raté ! La bonne réponse est 56.') - 10
    );
    expect(silence.settled).toBe(false);
    await jest.advanceTimersByTimeAsync(20);
    expect(silence.settled).toBe(true);
  });
});

describe('Arrêts et réglages', () => {
  test('couper le son arrête la phrase en cours ; rien ne se dit tant qu’il est coupé', () => {
    speak('Bravo !');
    const bravo = engine.last();
    emitVolume({ volume: 0, muted: true });
    expect(bravo.handle.stop).toHaveBeenCalledTimes(1);
    speak('Combien font 7 fois 8 ?');
    expect(engine.texts()).toEqual(['Bravo !']);
  });

  test('un nouveau volume s’applique à la phrase en cours', () => {
    speak('Combien font 7 fois 8 ?');
    emitVolume({ volume: 0.4, muted: false });
    expect(engine.last().handle.setVolume).toHaveBeenCalledWith(0.4);
    speak('Bravo !');
    expect(engine.last().ctx.volume).toBe(0.4);
  });

  test('voix coupée : rien ne se dit', () => {
    storageState.voiceEnabled = false;
    speak('Bravo !');
    expect(engine.texts()).toEqual([]);
  });

  test('ni traduction manquante, ni phrase vide', () => {
    speak('[table_of] 7');
    speak('   ');
    speak(undefined);
    expect(engine.texts()).toEqual([]);
  });

  test('changer de langue arrête la phrase en cours ; la même langue ne change rien', () => {
    speak('Bravo !');
    const bravo = engine.last();
    updateSpeechVoice('fr');
    expect(bravo.handle.stop).not.toHaveBeenCalled();
    updateSpeechVoice('en');
    expect(bravo.handle.stop).toHaveBeenCalledTimes(1);
    updateSpeechVoice('fr');
  });

  test('un onglet caché arrête la phrase en cours et oublie celle en attente', () => {
    speak('Mode Quiz', { priority: 'high' });
    const announcement = engine.last();
    speak('Combien font 7 fois 8 ?');
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
    } finally {
      // Retire la valeur posée : le getter de jsdom reprend la main
      delete document.visibilityState;
    }
    expect(announcement.handle.stop).toHaveBeenCalledTimes(1);
    announcement.ctx.onEnded();
    expect(engine.texts()).toEqual(['Mode Quiz']);
  });

  test('changer de moteur coupe la phrase de l’ancien ; null revient à la synthèse', () => {
    speak('Bravo !');
    const bravo = engine.last();
    const other = createFakeEngine();
    setSpeechEngine(other);
    expect(bravo.handle.stop).toHaveBeenCalledTimes(1);
    speak('Combien font 7 fois 8 ?');
    expect(other.texts()).toEqual(['Combien font 7 fois 8 ?']);

    setSpeechEngine(null);
    const synthesis = getSynthesisEngine();
    expect(synthesis.name).toBe('synthesis');
  });
});

describe('Moteur de synthèse', () => {
  let spoken;
  let cancel;

  function installSynthesis() {
    spoken = [];
    cancel = jest.fn();
    globalThis.SpeechSynthesisUtterance = function SpeechSynthesisUtterance(text) {
      this.text = String(text ?? '');
    };
    globalThis.speechSynthesis = {
      speak: utterance => spoken.push(utterance),
      cancel,
      getVoices: () => [],
      speaking: false,
      pending: false,
    };
  }

  afterEach(() => {
    delete globalThis.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
  });

  function startWithSynthesis(text) {
    const events = { started: 0, ended: 0, failed: [] };
    const handle = getSynthesisEngine().start(text, {
      lang: 'fr-FR',
      token: 1,
      volume: 0.5,
      onStarted: () => events.started++,
      onEnded: () => events.ended++,
      onFailed: error => events.failed.push(error),
      setDeadline: () => {},
    });
    return { handle, events, utterance: spoken.at(-1) };
  }

  test('un énoncé par phrase, au volume demandé ; début et fin remontent', () => {
    installSynthesis();
    const { events, utterance } = startWithSynthesis('Bravo !');
    expect(spoken.map(u => u.text)).toEqual(['Bravo !']);
    expect(utterance.volume).toBe(0.5);
    utterance.onstart();
    utterance.onend();
    utterance.onend();
    expect(events).toEqual({ started: 1, ended: 1, failed: [] });
  });

  test('une coupure venue d’ailleurs vaut fin ; une vraie erreur est un échec', () => {
    installSynthesis();
    const first = startWithSynthesis('Bravo !');
    first.utterance.onerror({ error: 'interrupted' });
    expect(first.events.ended).toBe(1);

    const second = startWithSynthesis('Combien font 7 fois 8 ?');
    second.utterance.onerror({ error: 'synthesis-failed' });
    expect(second.events.failed).toHaveLength(1);
    expect(second.events.ended).toBe(0);
  });

  test('stop coupe la synthèse et fait taire les événements suivants', () => {
    installSynthesis();
    const { handle, events, utterance } = startWithSynthesis('Bravo !');
    handle.stop();
    expect(cancel).toHaveBeenCalledTimes(1);
    utterance.onerror({ error: 'canceled' });
    utterance.onend();
    expect(events).toEqual({ started: 0, ended: 0, failed: [] });
  });

  test('sans speechSynthesis, le moteur n’est pas disponible et la phrase échoue', () => {
    expect(getSynthesisEngine().isAvailable()).toBe(false);
    const events = { failed: [] };
    getSynthesisEngine().start('Bravo !', {
      volume: 1,
      onStarted: () => {},
      onEnded: () => {},
      onFailed: error => events.failed.push(error),
      setDeadline: () => {},
    });
    expect(events.failed).toHaveLength(1);
  });

  test('le déverrouillage dit un énoncé vide et muet', () => {
    installSynthesis();
    expect(getSynthesisEngine().unlock()).toBe(true);
    expect(spoken.map(u => [u.text, u.volume])).toEqual([['', 0]]);
  });

  test('la file passe par la synthèse par défaut : un énoncé par speak(), sans collage', () => {
    installSynthesis();
    setSpeechEngine(null);
    speak('Mode Quiz', { priority: 'high' });
    speak('Combien font 7 fois 8 ?');
    expect(spoken.map(u => u.text)).toEqual(['Mode Quiz']);
    spoken[0].onend();
    expect(spoken.map(u => u.text)).toEqual(['Mode Quiz', 'Combien font 7 fois 8 ?']);
  });
});

describe('Voix du téléphone, dans l’appli Android', () => {
  let calls;
  let settle;

  /** L'appli annonce ses modules ; chaque appel garde de quoi le tenir ou le refuser */
  function installApp(plugins = ['LeapMultixFiles', 'LeapMultixSpeech']) {
    calls = [];
    settle = [];
    globalThis.Capacitor = {
      PluginHeaders: plugins.map(name => ({ name })),
      nativePromise: (plugin, method, options) => {
        calls.push([plugin, method, options]);
        return new Promise((resolve, reject) => settle.push({ resolve, reject }));
      },
    };
  }

  beforeEach(() => {
    // La file passe par le moteur de synthèse : la « voix de l'appareil »
    setSpeechEngine(null);
  });

  afterEach(() => {
    delete globalThis.Capacitor;
    delete globalThis.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
  });

  test('sans synthèse du navigateur, la phrase part vers l’appli, avec la langue et les réglages', () => {
    installApp();
    expect(getSynthesisEngine().isAvailable()).toBe(true);
    speak('Combien font 7 fois 8 ?');
    expect(calls).toEqual([
      [
        'LeapMultixSpeech',
        'speak',
        { text: 'Combien font 7 fois 8 ?', lang: 'fr-FR', rate: 0.9, pitch: 1.1, volume: 1 },
      ],
    ]);
  });

  test('la phrase en file attend la réponse de l’appli ; un refus laisse aussi passer la suite', async () => {
    installApp();
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    speak('Bravo !');
    speak('Combien font 7 fois 8 ?', { queue: true });
    expect(calls.map(([, , options]) => options.text)).toEqual(['Bravo !']);
    settle[0].resolve({});
    await Promise.resolve();
    expect(calls.map(([, , options]) => options.text)).toEqual([
      'Bravo !',
      'Combien font 7 fois 8 ?',
    ]);

    speak('Raté !', { queue: true });
    settle[1].reject(new Error('langue absente'));
    await Promise.resolve();
    await Promise.resolve();
    expect(calls.at(-1)[2].text).toBe('Raté !');
    errors.mockRestore();
  });

  test('couper demande l’arrêt à l’appli ; la réponse tardive de la phrase coupée ne fait rien', async () => {
    installApp();
    speak('Mode Quiz', { priority: 'high' });
    speak('Bravo !', { queue: true });
    cancelSpeech();
    expect(calls.map(([, method]) => method)).toEqual(['speak', 'stop']);
    settle[0].resolve({ stopped: true });
    await Promise.resolve();
    expect(calls.map(([, method]) => method)).toEqual(['speak', 'stop']);
  });

  test('une appli qui n’annonce pas ce module reste muette', () => {
    installApp(['LeapMultixFiles']);
    expect(getSynthesisEngine().isAvailable()).toBe(false);
    speak('Bravo !');
    expect(calls).toEqual([]);
  });

  test('la synthèse du navigateur garde la priorité quand elle existe', () => {
    installApp();
    const spoken = [];
    globalThis.SpeechSynthesisUtterance = function SpeechSynthesisUtterance(text) {
      this.text = String(text ?? '');
    };
    globalThis.speechSynthesis = {
      speak: u => spoken.push(u),
      cancel: jest.fn(),
      getVoices: () => [],
    };
    speak('Bravo !');
    expect(spoken.map(u => u.text)).toEqual(['Bravo !']);
    expect(calls).toEqual([]);
  });
});

describe('Première décision (voix enregistrée, première visite)', () => {
  test('les phrases demandées pendant l’attente partent ensuite, dans l’ordre, selon les règles', () => {
    const release = holdSpeechDecision();
    expect(isSpeechDecisionPending()).toBe(true);
    speak('Mode Quiz', { priority: 'high' });
    speak('Combien font 7 fois 8 ?');
    expect(engine.texts()).toEqual([]);
    release();
    expect(isSpeechDecisionPending()).toBe(false);
    // L'annonce part ; la question attend sa fin, sans la couper
    expect(engine.texts()).toEqual(['Mode Quiz']);
    engine.last().ctx.onEnded();
    expect(engine.texts()).toEqual(['Mode Quiz', 'Combien font 7 fois 8 ?']);
  });

  test('pendant l’attente, une parole encore coupée n’empêche pas de retenir la phrase', () => {
    storageState.voiceEnabled = false;
    const release = holdSpeechDecision();
    speak('Mode Quiz', { priority: 'high' });
    // L'index arrive : la voix enregistrée active la parole par défaut
    storageState.voiceEnabled = true;
    release();
    expect(engine.texts()).toEqual(['Mode Quiz']);
  });

  test('parole coupée au moment de la décision : les phrases retenues ne se disent pas', () => {
    const release = holdSpeechDecision();
    speak('Mode Quiz', { priority: 'high' });
    storageState.voiceEnabled = false;
    release();
    expect(engine.texts()).toEqual([]);
    storageState.voiceEnabled = true;
    speak('Bravo !');
    expect(engine.texts()).toEqual(['Bravo !']);
  });

  test('un arrêt pendant l’attente (navigation, langue, son coupé) oublie les phrases retenues', () => {
    const release = holdSpeechDecision();
    speak('Mode Quiz', { priority: 'high' });
    cancelSpeech();
    release();
    expect(engine.texts()).toEqual([]);
  });

  test('le moteur branché par la décision reçoit les phrases retenues', () => {
    const release = holdSpeechDecision();
    speak('Mode Quiz', { priority: 'high' });
    const clips = createFakeEngine();
    setSpeechEngine(clips);
    release();
    expect(clips.texts()).toEqual(['Mode Quiz']);
    expect(engine.texts()).toEqual([]);
  });

  test('seules les trois phrases les plus récentes sont retenues', () => {
    const release = holdSpeechDecision();
    for (const n of [1, 2, 3, 4, 5]) speak(`Phrase ${n}`, { priority: 'high' });
    const said = [];
    const recorder = createFakeEngine();
    const start = recorder.start.bind(recorder);
    recorder.start = (text, ctx) => {
      said.push(text);
      return start(text, ctx);
    };
    setSpeechEngine(recorder);
    release();
    expect(said).toEqual(['Phrase 3', 'Phrase 4', 'Phrase 5']);
  });

  test('fin d’attente sans effet la seconde fois, ou quand une autre attente l’a remplacée', () => {
    const first = holdSpeechDecision();
    const second = holdSpeechDecision();
    speak('Mode Quiz', { priority: 'high' });
    first();
    expect(isSpeechDecisionPending()).toBe(true);
    expect(engine.texts()).toEqual([]);
    second();
    second();
    expect(engine.texts()).toEqual(['Mode Quiz']);
  });
});

describe('Préchargement', () => {
  function preloadingEngine() {
    const clips = createFakeEngine();
    clips.preload = jest.fn();
    return clips;
  }

  test('le moteur en place charge les phrases qui peuvent se dire, sans les dire', () => {
    const clips = preloadingEngine();
    setSpeechEngine(clips);
    preloadSpeech(['Raté ! La bonne réponse est 56.', '[incorrect] 56', '  ', null]);
    expect(clips.preload).toHaveBeenCalledWith(['Raté ! La bonne réponse est 56.']);
    expect(clips.texts()).toEqual([]);
  });

  test('voix coupée ou son coupé : rien n’est chargé', () => {
    const clips = preloadingEngine();
    setSpeechEngine(clips);
    storageState.voiceEnabled = false;
    preloadSpeech(['Bravo !']);
    storageState.voiceEnabled = true;
    emitVolume({ volume: 1, muted: true });
    preloadSpeech(['Bravo !']);
    emitVolume({ volume: 1, muted: false });
    expect(clips.preload).not.toHaveBeenCalled();
    preloadSpeech(['Bravo !']);
    expect(clips.preload).toHaveBeenCalledTimes(1);
  });

  test('moteur sans préchargement (synthèse) ou préchargement en échec : rien ne remonte', () => {
    expect(() => preloadSpeech(['Bravo !'])).not.toThrow();
    const clips = preloadingEngine();
    clips.preload.mockImplementation(() => {
      throw new Error('stockage plein');
    });
    setSpeechEngine(clips);
    expect(() => preloadSpeech(['Bravo !'])).not.toThrow();
  });
});
