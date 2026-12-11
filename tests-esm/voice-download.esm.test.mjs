/* eslint-env jest, node */
/**
 * Voix à télécharger dans l'appli Android (js/voice-download.js), contre un faux plugin : la
 * question quand la voix de la langue du jeu manque, le « Plus tard » retenu, l'avancement,
 * l'arrivée (l'index est relu), l'échec. Et sur le site, sans plugin : rien.
 */
import { describe, test, expect, beforeEach, jest } from '@jest/globals';

const {
  DECLINED_KEY,
  attachVoiceDownloadSetting,
  checkVoiceDownload,
  startVoiceDownload,
  getVoiceDownloadState,
  initVoiceDownload,
  resetVoiceDownloadForTests,
  shouldOfferDownload,
} = await import('../js/voice-download.js');

/** Dépendances factices : un plugin qui répond « states », un stockage et un bus en mémoire */
function fakeDeps({ states = { es: 'missing' }, answer = true, stored = {}, inGame = false } = {}) {
  const storage = new Map(Object.entries(stored));
  const handlers = new Map();
  const listeners = [];
  const deps = {
    lang: 'es',
    confirm: jest.fn(async () => answer),
    notify: jest.fn(),
    /** Messages d'avancement, un par téléchargement : leurs textes successifs, puis la fin */
    toasts: [],
    /** Le premier message d'avancement (le seul dans la plupart des essais) */
    get toast() {
      return deps.toasts.at(0) ?? { texts: [], last: null };
    },
    progress: jest.fn(message => {
      const toast = { texts: [message], last: null };
      deps.toasts.push(toast);
      return {
        update: text => toast.texts.push(text),
        finish: text => {
          toast.last = text;
        },
      };
    }),
    reloadIndex: jest.fn(async () => {}),
    download: jest.fn(async () => ({ state: 'downloading' })),
    /** L'appli annonce un changement */
    change: change => Promise.all(listeners.map(listener => listener(change))),
    emitted: [],
  };
  return Object.assign(deps, {
    voice: {
      call: async (method, { lang }) => {
        if (method === 'download') return deps.download({ lang });
        return { lang, state: new Map(Object.entries(states)).get(lang) ?? 'none', percent: 0 };
      },
      onChange: listener => listeners.push(listener),
    },
    storage: {
      get: (key, fallback) => (storage.has(key) ? storage.get(key) : fallback),
      set: (key, value) => storage.set(key, value),
    },
    eventBus: {
      on: (name, handler) => handlers.set(name, handler),
      // Comme le vrai bus : l'écouteur reçoit un événement, la donnée est dans « detail »
      emit: (name, detail) => {
        deps.emitted.push([name, detail]);
        handlers.get(name)?.({ type: name, detail });
      },
    },
    translate: (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key),
    inGame: () => inGame,
    stored: storage,
  });
}

/** Les dépendances telles que le module les lit (lang est une fonction) */
const wired = deps => ({ ...deps, lang: () => deps.lang });

beforeEach(() => {
  resetVoiceDownloadForTests();
  document.body.replaceChildren();
});

describe('Sur le site', () => {
  test('sans plugin : aucune question, aucun état, rien d’écrit', async () => {
    const deps = fakeDeps();
    await initVoiceDownload({ ...wired(deps), voice: null });
    expect(deps.confirm).not.toHaveBeenCalled();
    expect(getVoiceDownloadState()).toBeNull();
    expect([...deps.stored.keys()]).toEqual([]);
  });
});

describe('La question', () => {
  test.each([
    [{ state: 'missing', voicePreference: null, declined: false, inGame: false }, true],
    [{ state: 'missing', voicePreference: true, declined: false, inGame: false }, true],
    [{ state: 'missing', voicePreference: false, declined: false, inGame: false }, false],
    [{ state: 'missing', voicePreference: null, declined: true, inGame: false }, false],
    [{ state: 'missing', voicePreference: null, declined: false, inGame: true }, false],
    [{ state: 'installed', voicePreference: null, declined: false, inGame: false }, false],
    [{ state: 'downloading', voicePreference: null, declined: false, inGame: false }, false],
    [{ state: 'none', voicePreference: null, declined: false, inGame: false }, false],
  ])('%j : posée = %s', (context, expected) => {
    expect(shouldOfferDownload(context)).toBe(expected);
  });

  test('voix manquante : la question est posée ; acceptée, le téléchargement part', async () => {
    const deps = fakeDeps();
    await initVoiceDownload(wired(deps));
    expect(deps.confirm).toHaveBeenCalledTimes(1);
    expect(deps.confirm.mock.calls[0][0]).toMatchObject({
      title: 'voice_download_title',
      confirmLabel: 'voice_download_confirm',
      cancelLabel: 'voice_download_later',
      emphasis: 'confirm',
    });
    expect(deps.download).toHaveBeenCalledWith({ lang: 'es' });
    expect(getVoiceDownloadState()).toEqual({ lang: 'es', state: 'downloading', percent: 0 });
    // Un message reste à l'écran pendant tout le téléchargement
    expect(deps.progress).toHaveBeenCalledWith('voice_download_started');
    expect(deps.notify).not.toHaveBeenCalled();
  });

  test('« Plus tard » : rien ne se télécharge, la question ne revient pas de la session', async () => {
    const deps = fakeDeps({ answer: false });
    await initVoiceDownload(wired(deps));
    expect(deps.download).not.toHaveBeenCalled();
    await checkVoiceDownload();
    expect(deps.confirm).toHaveBeenCalledTimes(1);
    expect(getVoiceDownloadState()).toMatchObject({ lang: 'es', state: 'missing' });
  });

  test('« Plus tard » ne s’écrit pas sur l’appareil : au lancement suivant, la question revient', async () => {
    const deps = fakeDeps({ answer: false });
    await initVoiceDownload(wired(deps));
    expect(deps.stored.has(DECLINED_KEY)).toBe(false);
    // Nouveau lancement : le module repart de zéro, l'appareil garde ce qu'il avait
    resetVoiceDownloadForTests();
    const next = fakeDeps({ answer: false, stored: Object.fromEntries(deps.stored) });
    await initVoiceDownload(wired(next));
    expect(next.confirm).toHaveBeenCalledTimes(1);
  });

  test('un « Plus tard » gardé par une version d’avant ne bloque plus la question, et reste écrit', async () => {
    const deps = fakeDeps({ stored: { [DECLINED_KEY]: { es: true } } });
    await initVoiceDownload(wired(deps));
    expect(deps.confirm).toHaveBeenCalledTimes(1);
    expect(deps.stored.get(DECLINED_KEY)).toEqual({ es: true });
  });

  test('voix déjà là : aucune question', async () => {
    const deps = fakeDeps({ states: { es: 'installed' } });
    await initVoiceDownload(wired(deps));
    expect(deps.confirm).not.toHaveBeenCalled();
    expect(getVoiceDownloadState()).toMatchObject({ state: 'installed' });
  });

  test('voix coupée par le joueur, ou partie en cours : aucune question', async () => {
    const muted = fakeDeps({ stored: { voiceEnabled: false } });
    await initVoiceDownload(wired(muted));
    expect(muted.confirm).not.toHaveBeenCalled();
    resetVoiceDownloadForTests();
    const playing = fakeDeps({ inGame: true });
    await initVoiceDownload(wired(playing));
    expect(playing.confirm).not.toHaveBeenCalled();
  });

  test('changement de langue vers une langue sans voix : la question est posée', async () => {
    const deps = fakeDeps({ states: { fr: 'installed', es: 'missing' } });
    deps.lang = 'fr';
    await initVoiceDownload(wired(deps));
    expect(deps.confirm).not.toHaveBeenCalled();
    deps.lang = 'es';
    deps.eventBus.emit('languageChanged', {});
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(deps.confirm).toHaveBeenCalledTimes(1);
  });
});

describe('Langue sans voix enregistrée', () => {
  test('néerlandais : l’appli n’est pas interrogée, aucune question, bouton des réglages caché', async () => {
    document.body.innerHTML = `
      <div id="voice-download-option"><button id="voice-download-btn"></button>
        <span id="voice-download-progress"></span></div>`;
    // L'appli répondrait « manquante » pour toute langue qu'elle n'a pas : le jeu ne demande pas
    const deps = fakeDeps({ states: { nl: 'missing', es: 'missing' } });
    const calls = [];
    const { call } = deps.voice;
    deps.voice.call = (method, options) => {
      calls.push([method, options.lang]);
      return call(method, options);
    };
    deps.lang = 'nl';
    await initVoiceDownload(wired(deps));
    attachVoiceDownloadSetting(document);
    expect(calls).toEqual([]);
    expect(deps.confirm).not.toHaveBeenCalled();
    expect(getVoiceDownloadState()).toBeNull();
    expect(document.getElementById('voice-download-option').hidden).toBe(true);
  });

  test('de l’espagnol (voix manquante, bouton affiché) au néerlandais : le bouton se cache', async () => {
    document.body.innerHTML = `
      <div id="voice-download-option"><button id="voice-download-btn"></button>
        <span id="voice-download-progress"></span></div>`;
    const deps = fakeDeps({ states: { es: 'missing' }, answer: false });
    await initVoiceDownload(wired(deps));
    attachVoiceDownloadSetting(document);
    expect(document.getElementById('voice-download-option').hidden).toBe(false);
    deps.lang = 'nl';
    deps.eventBus.emit('languageChanged', {});
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(getVoiceDownloadState()).toBeNull();
    expect(document.getElementById('voice-download-option').hidden).toBe(true);
    expect(deps.confirm).toHaveBeenCalledTimes(1);
  });
});

describe('Le téléchargement', () => {
  test('avancement, puis arrivée : l’index des voix est relu et le joueur prévenu', async () => {
    const deps = fakeDeps();
    await initVoiceDownload(wired(deps));
    await deps.change({ lang: 'es', state: 'downloading', percent: 42 });
    await deps.change({ lang: 'es', state: 'downloading', percent: 47 });
    await deps.change({ lang: 'es', state: 'downloading', percent: 83 });
    expect(getVoiceDownloadState()).toEqual({ lang: 'es', state: 'downloading', percent: 83 });
    // L'avancement se lit à l'écran, par paliers de 10 %
    expect(deps.toast.texts).toEqual([
      'voice_download_started',
      'voice_download_progress {"percent":40}',
      'voice_download_progress {"percent":80}',
    ]);
    expect(deps.reloadIndex).not.toHaveBeenCalled();
    await deps.change({ lang: 'es', state: 'installed', percent: 100 });
    expect(deps.reloadIndex).toHaveBeenCalledTimes(1);
    expect(getVoiceDownloadState()).toEqual({ lang: 'es', state: 'installed', percent: 100 });
    expect(deps.toast.last).toBe('voice_download_done');
    expect(deps.notify).not.toHaveBeenCalled();
  });

  // Le code vient de Google Play : -6 est le réseau ; -15 (appli « non possédée », Android 17),
  // -100 (erreur sans code) et les autres ne sont pas la faute de la connexion
  test.each([
    [-6, 'voice_download_failed'],
    [-15, 'voice_download_failed_other'],
    [-100, 'voice_download_failed_other'],
    [undefined, 'voice_download_failed_other'],
  ])('échec (code %s) : la voix reste à télécharger, message %s', async (error, message) => {
    const deps = fakeDeps();
    await initVoiceDownload(wired(deps));
    await deps.change({ lang: 'es', state: 'failed', percent: 0, error });
    expect(getVoiceDownloadState()).toEqual({ lang: 'es', state: 'missing', percent: 0 });
    expect(deps.toast.last).toBe(message);
    expect(deps.reloadIndex).not.toHaveBeenCalled();
  });

  test('demande refusée par l’appli : le message qui n’accuse pas la connexion', async () => {
    const deps = fakeDeps();
    deps.download.mockRejectedValueOnce(new Error('refus'));
    await initVoiceDownload(wired(deps));
    expect(getVoiceDownloadState()).toEqual({ lang: 'es', state: 'missing', percent: 0 });
    expect(deps.toast.last).toBe('voice_download_failed_other');
  });

  test('deux voix demandées à la suite : chacune garde son message jusqu’à sa fin', async () => {
    const deps = fakeDeps({ states: { es: 'missing', de: 'missing' } });
    await initVoiceDownload(wired(deps));
    deps.lang = 'de';
    deps.eventBus.emit('languageChanged', { lang: 'de' });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(deps.download.mock.calls).toEqual([[{ lang: 'es' }], [{ lang: 'de' }]]);
    // L'appli fait attendre la seconde (0 %) tant que la première n'est pas finie
    await deps.change({ lang: 'es', state: 'downloading', percent: 50 });
    await deps.change({ lang: 'de', state: 'downloading', percent: 0 });
    await deps.change({ lang: 'es', state: 'installed', percent: 100 });
    await deps.change({ lang: 'de', state: 'downloading', percent: 30 });
    await deps.change({ lang: 'de', state: 'failed', percent: 0, error: -6 });
    expect(deps.toasts).toEqual([
      {
        texts: ['voice_download_started', 'voice_download_progress {"percent":50}'],
        last: 'voice_download_done',
      },
      {
        texts: ['voice_download_started', 'voice_download_progress {"percent":30}'],
        last: 'voice_download_failed',
      },
    ]);
  });

  test('une voix déjà en cours : la redemander ne relance rien', async () => {
    const deps = fakeDeps();
    await initVoiceDownload(wired(deps));
    await startVoiceDownload('es');
    expect(deps.download).toHaveBeenCalledTimes(1);
    expect(deps.progress).toHaveBeenCalledTimes(1);
  });

  test('une voix d’une autre langue arrive : l’index est relu, sans message ni état changé', async () => {
    const deps = fakeDeps({ answer: false });
    await initVoiceDownload(wired(deps));
    await deps.change({ lang: 'en', state: 'installed', percent: 100 });
    expect(deps.reloadIndex).toHaveBeenCalledTimes(1);
    expect(deps.notify).not.toHaveBeenCalled();
    expect(getVoiceDownloadState()).toMatchObject({ lang: 'es', state: 'missing' });
  });

  test('langue quittée pendant le téléchargement : le message d’avancement dit quand même la fin', async () => {
    const deps = fakeDeps();
    await initVoiceDownload(wired(deps));
    deps.lang = 'en';
    await deps.change({ lang: 'es', state: 'downloading', percent: 55 });
    await deps.change({ lang: 'es', state: 'installed', percent: 100 });
    expect(deps.toast.texts.at(-1)).toBe('voice_download_progress {"percent":50}');
    expect(deps.toast.last).toBe('voice_download_done');
    // L'état affiché reste celui de la langue du jeu
    expect(getVoiceDownloadState()).toMatchObject({ lang: 'es', state: 'downloading' });
  });

  test('langue quittée pendant le téléchargement : en y revenant, sa voix enregistrée parle', async () => {
    // Le joueur demande la voix allemande, passe en espagnol avant son arrivée, puis revient
    const deps = fakeDeps({ states: { de: 'downloading', es: 'installed' } });
    deps.lang = 'de';
    await initVoiceDownload(wired(deps));
    deps.lang = 'es';
    deps.eventBus.emit('languageChanged', { lang: 'es' });
    await deps.change({ lang: 'de', state: 'installed', percent: 100 });
    deps.lang = 'de';
    deps.eventBus.emit('languageChanged', { lang: 'de' });
    await new Promise(resolve => setTimeout(resolve, 0));
    // Sans relecture de l'index, le jeu garderait la voix de l'appareil jusqu'au relancement
    expect(deps.reloadIndex).toHaveBeenCalled();
  });
});

describe('Le bouton des réglages', () => {
  function settings() {
    const option = document.createElement('div');
    option.id = 'voice-download-option';
    option.hidden = true;
    const button = document.createElement('button');
    button.id = 'voice-download-btn';
    const progress = document.createElement('output');
    progress.id = 'voice-download-progress';
    option.append(button, progress);
    document.body.append(option);
    return { option, button, progress };
  }

  test('caché tant que la voix est là ; visible quand elle manque, et il la demande', async () => {
    const deps = fakeDeps({ answer: false });
    await initVoiceDownload(wired(deps));
    const { option, button, progress } = settings();
    attachVoiceDownloadSetting();
    expect(option.hidden).toBe(false);
    expect(button.disabled).toBe(false);
    button.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(deps.download).toHaveBeenCalledWith({ lang: 'es' });
    expect(button.disabled).toBe(true);
    // Pas encore d'avancement (ou une voix en attente) : « se télécharge », pas « 0 % »
    expect(progress.textContent).toBe('voice_download_started');
    await deps.change({ lang: 'es', state: 'downloading', percent: 42 });
    expect(progress.textContent).toBe('voice_download_progress {"percent":42}');
    await deps.change({ lang: 'es', state: 'installed', percent: 100 });
    expect(option.hidden).toBe(true);
    expect(progress.textContent).toBe('');
  });

  test('sur le site : le bloc reste caché', () => {
    const { option } = settings();
    attachVoiceDownloadSetting();
    expect(option.hidden).toBe(true);
  });
});
