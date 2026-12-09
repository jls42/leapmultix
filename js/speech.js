// speech.js - Lecture à voix haute : une seule file de parole.
//
// La file tient deux emplacements, chacun avec son jeton :
// - la phrase active, même pendant qu'un moteur la prépare (un clip qui se télécharge) ;
// - une phrase en attente, une seule.
//
// Règles :
// - une annonce (priority: 'high') coupe la phrase active, annonce précédente comprise,
//   et oublie la phrase en attente : la dernière annonce gagne ;
// - une phrase normale arrivée pendant une annonce ne la coupe pas : elle attend sa fin
//   (en attente, la dernière arrivée gagne). Sinon, elle coupe la phrase active et part
//   tout de suite ;
// - une phrase « queue » (la question qui suit un « Bravo ») attend la fin de la phrase
//   active sans la couper. Elle est oubliée si une autre phrase arrive ou si l'enfant
//   répond (GameMode.handleAnswer appelle cancelSpeech) ;
// - une phrase coupée, remplacée ou oubliée est invalidée : ses événements tardifs (fin,
//   erreur, téléchargement, minuteur) ne font plus rien, ni lecture ni repli ;
// - fin bornée, quel que soit le moteur : au-delà d'une durée estimée d'après le texte,
//   la phrase est tenue pour finie et la file avance. Un son bloqué ne retient rien ;
// - une phrase peut tenir en plusieurs parties, dites l'une après l'autre (« Oui, 42 ! »
//   puis « Super ! ») : elles occupent ensemble l'emplacement actif. Couper la phrase coupe
//   les parties qui restent, la phrase en attente part après la dernière, et chaque partie
//   a sa propre fin bornée.
// Chaque partie part seule vers le moteur : plus aucun texte recollé.
// whenSpeechEnds() rend une promesse tenue quand la parole se tait : phrase active finie
// (ou coupée) et aucune en attente. Le Défi s'en sert pour laisser finir l'explication d'une
// erreur avant la question suivante.
//
// Contrat d'un moteur (setSpeechEngine), pour la voix enregistrée :
//   engine.start(text, { lang, token, volume, onStarted, onEnded, onFailed, setDeadline })
//     → { stop(), setVolume?(volume) }
//   - start lance la phrase ; onStarted() quand le son part ; onEnded() à la fin ;
//     onFailed(error) si la phrase ne peut pas être dite (la file passe à la suite).
//   - setDeadline(ms) fixe la fin bornée à ms depuis maintenant, pour un moteur qui
//     connaît la durée réelle (un clip : sa durée plus 1 s).
//   - stop() coupe le son ; la file ignore ensuite tout rappel de cette phrase.
//   - setVolume(volume) applique le volume à la phrase en cours, si le moteur le peut.
//   - isAvailable() (facultatif) : false si le moteur ne peut rien dire du tout.
//   - speaksLanguage() (facultatif) : false si le moteur sait dire des phrases, mais pas dans
//     la langue du jeu (aucune voix de cette langue sur l'appareil).
//   - unlock() (facultatif) : appelé pendant un geste de l'utilisateur pour déverrouiller
//     le son (iOS) ; rend un booléen ou une promesse de booléen.
//   - preload(texts) (facultatif) : prépare des phrases sans les dire (preloadSpeech).
//   Le moteur par défaut est la synthèse du navigateur (getSynthesisEngine()).
//
// Première visite : la voix enregistrée peut suspendre la décision « parole active ? »
// jusqu'à l'arrivée de son index (holdSpeechDecision). Les phrases demandées entre-temps
// attendent, puis entrent dans la file dans leur ordre d'arrivée.

import Storage from './core/storage.js';
import { AudioManager } from './core/audio.js';
import { eventBus } from './core/eventBus.js';
import { gameLanguage, stripDirectionMarks } from './core/languages.js';

// Module-level state for volume control
let currentVolume = 1;
let isMuted = false;
let audioSyncInitialized = false;

const preferredVoiceRegistry = new Map([
  [
    'fr',
    {
      local: ['Amelie', 'Chantal', 'Thomas'], // macOS/iOS voices
      remote: ['Google français', 'fr-CA-Standard-A'], // Cloud voices
    },
  ],
  [
    'en',
    {
      local: ['Alex', 'Samantha', 'Daniel'],
      remote: ['Google US English', 'en-US-Standard-A'],
    },
  ],
  [
    'es',
    {
      local: ['Monica', 'Paulina', 'Diego'],
      remote: ['Google español', 'es-US-Standard-A'],
    },
  ],
  [
    'pt',
    {
      local: ['Luciana', 'Felipe'],
      remote: ['Google português do Brasil', 'pt-BR-Standard-A'],
    },
  ],
]);

const defaultPreferredVoices = { local: [], remote: [] };

/**
 * Updates the module's state from an audio event or initial state.
 * Couper le son arrête la parole ; un autre volume s'applique à la phrase en cours.
 * @param {{volume: number, muted: boolean}} audioState - The new audio state.
 */
function updateAudioState(audioState) {
  const { volume, muted } = audioState;
  currentVolume = volume;
  isMuted = muted;

  if (isMuted) {
    cancelSpeech();
    return;
  }
  try {
    active?.handle?.setVolume?.(effectiveVolume());
  } catch {
    /* le moteur ne sait pas changer le volume en cours de phrase */
  }
}

/**
 * Initializes the speech module's audio state.
 * Pulls the initial state from AudioManager and then subscribes to updates.
 */
function initializeAudioSync() {
  if (audioSyncInitialized) {
    return;
  }
  audioSyncInitialized = true;

  // Listen for subsequent updates
  eventBus.on('volumeChanged', payload => {
    const detail = payload?.detail ?? payload;
    if (!detail || typeof detail !== 'object') {
      return;
    }
    updateAudioState(detail);
  });

  // Try to get initial state, but don't fail if AudioManager is not ready
  try {
    if (AudioManager) {
      const initialState = {
        volume: AudioManager.getVolume(),
        muted: AudioManager.isMuted(),
      };
      updateAudioState(initialState);
    }
  } catch {
    // This is expected if speech.js is loaded before audio.js due to bundling.
    // The event listener above will handle the state update.
  }
}

/** Règle par défaut : le choix du joueur, voix coupée tant qu'il n'a rien choisi (v21) */
const storedVoiceChoice = () => Boolean(Storage.loadVoiceEnabled());
let voiceEnabledResolver = storedVoiceChoice;

/**
 * Remplace la règle qui dit si la parole est active : la voix enregistrée
 * (js/voice-clips.js) l'active par défaut là où elle est disponible
 * @param {(() => boolean)|null} resolver - null : retour à la règle par défaut
 */
export function setVoiceEnabledResolver(resolver) {
  voiceEnabledResolver = resolver ?? storedVoiceChoice;
}

export function isVoiceEnabled() {
  try {
    return Boolean(voiceEnabledResolver());
  } catch {
    return false;
  }
}

let speechSettings = { lang: 'fr-FR', rate: 0.9, pitch: 1.1 };
let selectedVoice = null;
let waitingForVoiceLoad = false;
let lastAnnouncedVoiceKey = null;
// Une erreur de lecture (souvent : aucune voix installée) n'est signalée qu'une fois
let speechErrorReported = false;
let unavailableReported = false;
const BENIGN_SPEECH_ERRORS = new Set(['interrupted', 'canceled']);
// Marque d'une clé de traduction absente, telle que getTranslation la rend
const MISSING_TRANSLATION = /\[[\w.-]+\]/;

function getGlobalRoot() {
  if (typeof globalThis !== 'undefined') return globalThis;
  if (typeof window !== 'undefined') return window;
  return undefined;
}

/**
 * Filters out known low-quality voices.
 * Based on research from web-speech-recommended-voices project.
 * @param {SpeechSynthesisVoice[]} voices - The list of voices to filter.
 * @returns {SpeechSynthesisVoice[]} Filtered voices without low-quality options.
 */
function filterLowQualityVoices(voices) {
  // Known low-quality voice patterns to exclude
  const lowQualityPatterns = [
    'eSpeak', // Very low quality TTS engine
    'Eloquence', // Apple low-quality voices (8 voices)
    'Albert', // Apple novelty voices
    'Bad News',
    'Bahh',
    'Bells',
    'Boing',
    'Bubbles',
    'Cellos',
    'Good News',
    'Jester',
    'Organ',
    'Superstar',
    'Trinoids',
    'Wobble',
    'Zarvox',
  ];

  return voices.filter(voice => !lowQualityPatterns.some(pattern => voice.name.includes(pattern)));
}

/**
 * First voice of the list whose name is one of the preferred names, in their order
 * @param {SpeechSynthesisVoice[]} voiceCandidates - The voices to search.
 * @param {string[]} names - Preferred names, best first.
 * @returns {SpeechSynthesisVoice | undefined}
 */
function findPreferredVoice(voiceCandidates, names) {
  return names.map(name => voiceCandidates.find(v => v.name === name)).find(Boolean);
}

/**
 * Selects the best available voice for a given language.
 * Strategy: a voice of the device first, so that nothing leaves it. A network voice (such
 * as Chrome's « Google français ») sends each phrase to its service: it is only used when
 * the device has no voice of the language.
 * 1. Filter out known low-quality voices
 * 2. Exact locale first (fr-FR before fr-CA when fr-FR is asked)
 * 3. A preferred local voice, then any local voice
 * 4. Only then a preferred network voice, then any network voice
 *
 * @param {string} lang - The desired language code (e.g., 'fr-FR').
 * @returns {SpeechSynthesisVoice | null} The best voice found, or null.
 */
function getBestVoice(lang) {
  const Root = getGlobalRoot();
  if (!Root?.speechSynthesis) {
    return null;
  }

  const voices = Root.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) {
    console.warn('[Speech] No voices available.');
    return null;
  }

  const langPrefix = lang.split('-')[0];

  // 1. Filter out low-quality voices and match language
  const qualityCandidates = filterLowQualityVoices(voices).filter(voice =>
    voice.lang.startsWith(langPrefix)
  );

  if (qualityCandidates.length === 0) {
    console.warn(`[Speech] No quality voices found for language: ${lang}`);
    return null;
  }

  // 2. Sort by exact locale match (prefer fr-FR over fr-CA when requesting fr-FR)
  qualityCandidates.sort((a, b) => {
    const aIsExact = a.lang.toLowerCase() === lang.toLowerCase();
    const bIsExact = b.lang.toLowerCase() === lang.toLowerCase();
    if (aIsExact === bIsExact) return 0;
    return aIsExact ? -1 : 1;
  });

  const preferred = preferredVoiceRegistry.get(langPrefix) || defaultPreferredVoices;
  const localVoices = qualityCandidates.filter(v => v.localService);
  const networkVoices = qualityCandidates.filter(v => !v.localService);

  // 3. A voice of the device: nothing leaves it, and it works offline
  const localVoice = findPreferredVoice(localVoices, preferred.local) ?? localVoices[0];
  if (localVoice) {
    return localVoice;
  }

  // 4. Last resort: a network voice
  return findPreferredVoice(networkVoices, preferred.remote) ?? networkVoices[0];
}

function announceVoiceSelection(reason, voice) {
  if (!voice) {
    return;
  }

  const key = `${speechSettings.lang}:${voice.name}`;
  if (lastAnnouncedVoiceKey === key) {
    return;
  }
  lastAnnouncedVoiceKey = key;

  // Map reason to human-readable label using hardcoded strings
  let label = 'unknown';
  if (reason === 'language-change') {
    label = 'language change';
  } else if (reason === 'voiceschanged') {
    label = 'voiceschanged';
  } else if (reason === 'init') {
    label = 'boot';
  } else if (reason === 'auto') {
    label = 'auto';
  }

  console.debug(
    `[Speech] Voice ready (${label}): ${voice.name} (${voice.localService ? 'local' : 'remote'})`
  );
}

function waitForVoiceList(Root) {
  if (waitingForVoiceLoad) {
    return;
  }
  waitingForVoiceLoad = true;

  const handler = () => {
    waitingForVoiceLoad = false;
    if (typeof Root.speechSynthesis.removeEventListener === 'function') {
      Root.speechSynthesis.removeEventListener('voiceschanged', handler);
    } else {
      Root.speechSynthesis.onvoiceschanged = null;
    }
    updateVoiceSelection('voiceschanged');
  };

  if (typeof Root.speechSynthesis.addEventListener === 'function') {
    Root.speechSynthesis.addEventListener('voiceschanged', handler, { once: true });
  } else {
    Root.speechSynthesis.onvoiceschanged = handler;
  }
}

/**
 * Updates the selected voice based on the current language setting.
 */
function updateVoiceSelection(reason = 'auto') {
  const Root = getGlobalRoot();
  if (!Root?.speechSynthesis) {
    return;
  }

  // Voices may not be loaded yet. getVoices() is async.
  const voices = Root.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) {
    waitForVoiceList(Root);
    return;
  }

  const nextVoice = getBestVoice(speechSettings.lang);
  if (!nextVoice) {
    selectedVoice = null;
    return;
  }

  if (selectedVoice?.name === nextVoice.name) {
    return;
  }

  selectedVoice = nextVoice;
  announceVoiceSelection(reason, selectedVoice);
}

function setupUtterance(text, settings) {
  const utterance = new SpeechSynthesisUtterance(String(text || ''));
  utterance.lang = settings.lang || 'fr-FR';
  utterance.rate = settings.rate ?? 0.9;
  utterance.pitch = settings.pitch ?? 1.1;

  // Assign the selected high-quality voice if available
  if (selectedVoice) {
    utterance.voice = selectedVoice;
  }

  return utterance;
}

function reportSpeechError(reason, detail) {
  if (speechErrorReported) return;
  speechErrorReported = true;
  console.warn(
    `[Speech] Lecture à voix haute indisponible (${reason}) : les textes restent affichés.`,
    detail
  );
}

/** Nom du module par lequel l'appli Android lit une phrase avec la voix du téléphone */
const APP_SPEECH_PLUGIN = 'LeapMultixSpeech';

/**
 * La voix du téléphone, offerte par l'appli Android, ou null. La page de l'appli n'a pas
 * speechSynthesis : la « voix de l'appareil » y est la synthèse vocale d'Android, pour le
 * joueur qui décoche « Voix enregistrée » comme pour une appli construite sans elle.
 * @returns {((method: string, options?: Object) => Promise<Object>)|null}
 */
function appSpeech() {
  const bridge = getGlobalRoot()?.Capacitor;
  const offered = bridge?.PluginHeaders?.some(header => header.name === APP_SPEECH_PLUGIN);
  if (!offered || typeof bridge.nativePromise !== 'function') return null;
  return (method, options = {}) => bridge.nativePromise(APP_SPEECH_PLUGIN, method, options);
}

/**
 * Une phrase dite par la voix du téléphone : l'appli répond quand la phrase est finie ou
 * coupée, et refuse quand elle ne peut pas la dire (langue absente, synthèse en panne)
 * @param {(method: string, options?: Object) => Promise<Object>} call - Voir appSpeech
 * @param {string} text
 * @param {{volume: number, onEnded: Function, onFailed: Function}} events
 * @returns {{stop: () => void}}
 */
function startInApp(call, text, { volume, onEnded, onFailed }) {
  let done = false;
  const settle = callback => value => {
    if (done) return;
    done = true;
    callback(value);
  };
  const { lang, rate, pitch } = speechSettings;
  call('speak', { text: String(text || ''), lang, rate, pitch, volume }).then(
    settle(onEnded),
    settle(onFailed)
  );
  return {
    stop() {
      done = true;
      call('stop').catch(error => console.warn('[Speech] Error cancelling:', error));
    },
  };
}

/**
 * Langue d'une voix ou d'un réglage, sans sa région : « ar » pour « ar-SA » ou « ar_EG »
 * @param {string} tag
 * @returns {string}
 */
function languageOf(tag) {
  return String(tag ?? '')
    .toLowerCase()
    .replaceAll('_', '-')
    .split('-')[0];
}

/**
 * Le navigateur a-t-il une voix de la langue demandée ? Sinon, il lirait la phrase avec sa voix
 * par défaut, d'une autre langue : un calcul arabe dit « quatre neuf » par une voix française,
 * ses lettres sautées. Toutes les voix comptent, celles de piètre qualité comprises (eSpeak dit
 * mal, mais dans la bonne langue). Liste vide (pas encore chargée, ou navigateur qui ne la
 * remplit pas) ou voix sans langue déclarée : on ne sait pas, la phrase lui est confiée.
 * @param {SpeechSynthesis} synth
 * @param {string} lang - « ar-SA »
 * @returns {boolean}
 */
function browserSpeaksLanguage(synth, lang) {
  const voices = synth.getVoices?.() ?? [];
  if (voices.length === 0) return true;
  const wanted = languageOf(lang);
  return voices.some(voice => {
    const own = languageOf(voice.lang);
    return own === '' || own === wanted;
  });
}

/**
 * Moteur de synthèse, la « voix de l'appareil » : celle du navigateur (speechSynthesis), ou
 * celle du téléphone dans l'appli Android (appSpeech). Une seule phrase à la fois : la file ne
 * lui confie jamais deux énoncés en même temps.
 */
function createSynthesisEngine() {
  const synthesis = () => getGlobalRoot()?.speechSynthesis;
  const hasBrowserVoice = () =>
    Boolean(synthesis()) && typeof SpeechSynthesisUtterance !== 'undefined';
  return {
    name: 'synthesis',

    isAvailable() {
      return hasBrowserVoice() || appSpeech() !== null;
    },

    /** L'appli Android refuse elle-même une langue absente (refus rendu par sa réponse) */
    speaksLanguage() {
      return !hasBrowserVoice() || browserSpeaksLanguage(synthesis(), speechSettings.lang);
    },

    start(text, { volume, onStarted, onEnded, onFailed }) {
      const synth = synthesis();
      const app = hasBrowserVoice() ? null : appSpeech();
      if (app) return startInApp(app, text, { volume, onEnded, onFailed });
      let done = false;
      const settle = callback => event => {
        if (done) return;
        done = true;
        callback(event);
      };
      if (!synth) {
        settle(onFailed)(new Error('speechSynthesis indisponible'));
        return { stop() {} };
      }
      // Pas de voix de la langue : mieux vaut se taire que la lire avec une voix d'une autre
      if (!browserSpeaksLanguage(synth, speechSettings.lang)) {
        settle(onFailed)(new Error(`aucune voix ${speechSettings.lang} sur l'appareil`));
        return { stop() {} };
      }
      const utterance = setupUtterance(text, speechSettings);
      utterance.volume = volume;
      utterance.onstart = () => {
        if (!done) onStarted();
      };
      utterance.onend = settle(onEnded);
      utterance.onerror = settle(event => {
        // Une coupure venue d'ailleurs (autre onglet, système) vaut fin de phrase
        if (BENIGN_SPEECH_ERRORS.has(event?.error)) onEnded();
        else onFailed(event);
      });
      synth.speak(utterance);
      return {
        stop() {
          done = true;
          try {
            synth.cancel();
          } catch (error) {
            console.warn('[Speech] Error cancelling:', error);
          }
        },
      };
    },

    /** Amorce la synthèse dans un geste de l'utilisateur (iOS) : un énoncé vide */
    unlock() {
      const synth = synthesis();
      if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return false;
      const primer = new SpeechSynthesisUtterance('');
      primer.volume = 0;
      synth.speak(primer);
      return true;
    },
  };
}

const SYNTHESIS_ENGINE = createSynthesisEngine();
let engine = SYNTHESIS_ENGINE;

/** Moteur de synthèse du navigateur, celui de la file par défaut et du repli */
export function getSynthesisEngine() {
  return SYNTHESIS_ENGINE;
}

/**
 * Branche un autre moteur sur la file (la voix enregistrée), ou revient à la synthèse.
 * La phrase en cours est coupée : elle appartenait à l'ancien moteur.
 * @param {Object|null} next - Moteur (voir le contrat en tête de fichier), null : synthèse
 */
export function setSpeechEngine(next) {
  // Les phrases retenues par la première décision attendent le moteur qu'elle choisit
  cancelQueue();
  engine = next ?? SYNTHESIS_ENGINE;
  // Un moteur pas encore déverrouillé (la voix enregistrée, branchée après le premier geste)
  // le sera au geste suivant
  if (typeof document !== 'undefined' && lockedEngines().length) addUnlockListeners();
}

// ---------------------------------------------------------------------------------------
// File de parole
// ---------------------------------------------------------------------------------------

/**
 * Fin bornée de la synthèse : large, pour ne jamais couper une voix lente (Android lit
 * parfois moins de 8 caractères par seconde à ce débit) ; elle ne sert qu'à débloquer un
 * son qui ne signale jamais sa fin. 5 caractères par seconde, plus 3 s.
 */
const MS_PER_CHARACTER = 200;
const END_MARGIN_MS = 3000;
/** Délai accordé au moteur pour faire partir le son (voix distante, clip qui charge) */
const START_ALLOWANCE_MS = 4000;

/**
 * Durée au-delà de laquelle une phrase lue par la synthèse est tenue pour finie
 * @param {string} text
 * @returns {number} millisecondes
 */
export function estimateSpeechDurationMs(text) {
  return END_MARGIN_MS + [...String(text ?? '')].length * MS_PER_CHARACTER;
}

let nextToken = 0;
/**
 * text : la partie en cours ; rest : les parties qui la suivent dans la même phrase
 * @type {{token: number, text: string, rest: string[], priority: string, handle: Object|null, deadline: any}|null}
 */
let active = null;
/** @type {{token: number, text: string, rest: string[], priority: string}|null} */
let pending = null;
/** Attentes de whenSpeechEnds, tenues quand plus rien n'est dit ni en attente */
let silenceWaiters = [];

/** Tient les attentes de silence si la file est vide */
function settleSilence() {
  if (active || pending) return;
  const waiters = silenceWaiters;
  silenceWaiters = [];
  for (const resolve of waiters) resolve();
}

/**
 * Promesse tenue quand la parole se tait : la phrase active finie ou coupée, et aucune en
 * attente. Tout de suite si rien n'est dit. Une phrase dont la fin n'est jamais signalée est
 * tenue pour finie à son échéance (fin bornée) : l'attente ne dure pas davantage.
 * @returns {Promise<void>}
 */
export function whenSpeechEnds() {
  if (!active && !pending) return Promise.resolve();
  return new Promise(resolve => {
    silenceWaiters.push(resolve);
  });
}

function effectiveVolume() {
  if (isMuted) return 0;
  return Math.max(0, Math.min(1, Number(currentVolume || 0)));
}

function clearDeadline(phrase) {
  if (phrase?.deadline) {
    clearTimeout(phrase.deadline);
    phrase.deadline = null;
  }
}

/** Coupe et invalide la phrase active */
function stopActive() {
  const phrase = active;
  if (!phrase) return;
  active = null;
  clearDeadline(phrase);
  try {
    phrase.handle?.stop();
  } catch (error) {
    console.warn('[Speech] Arrêt de la phrase impossible :', error);
  }
}

/** Fait partir la phrase en attente, s'il y en a une */
function playPending() {
  const next = pending;
  pending = null;
  if (next) startPhrase(next);
}

/**
 * Après une partie finie (ou tenue pour finie) : la partie suivante de la même phrase,
 * sinon la phrase en attente
 */
function continueAfter(phrase) {
  const [text, ...rest] = phrase.rest;
  if (text !== undefined) {
    const { priority } = phrase;
    startPhrase({ token: ++nextToken, text, rest, priority, handle: null, deadline: null });
    return;
  }
  playPending();
  settleSilence();
}

/** Fin (ou abandon) de la partie active : la file passe à la suite */
function finishActive(phrase) {
  if (active !== phrase) return;
  active = null;
  clearDeadline(phrase);
  continueAfter(phrase);
}

function setDeadlineFor(phrase, ms) {
  if (active !== phrase) return;
  clearDeadline(phrase);
  phrase.deadline = setTimeout(() => {
    if (active !== phrase) return;
    // Son bloqué ou fin jamais signalée : la partie est tenue pour finie
    stopActive();
    continueAfter(phrase);
  }, ms);
}

function startPhrase(phrase) {
  active = phrase;
  const isCurrent = () => active === phrase;
  setDeadlineFor(phrase, START_ALLOWANCE_MS + estimateSpeechDurationMs(phrase.text));
  try {
    const handle = engine.start(phrase.text, {
      lang: speechSettings.lang,
      token: phrase.token,
      volume: effectiveVolume(),
      onStarted: () => {
        if (isCurrent()) setDeadlineFor(phrase, estimateSpeechDurationMs(phrase.text));
      },
      onEnded: () => finishActive(phrase),
      onFailed: error => {
        if (!isCurrent()) return;
        reportSpeechError(error?.error || error?.message || 'unknown', error);
        finishActive(phrase);
      },
      setDeadline: ms => setDeadlineFor(phrase, ms),
    });
    // Une phrase déjà finie pendant start (fin signalée tout de suite) n'a rien à arrêter :
    // stop() couperait la phrase suivante, déjà partie
    if (isCurrent()) phrase.handle = handle;
  } catch (error) {
    console.error('[Speech] Exception:', error);
    finishActive(phrase);
  }
}

function cancelQueue() {
  pending = null;
  stopActive();
  settleSilence();
}

/**
 * Coupe la phrase en cours et oublie les phrases qui attendent : sortie de mode,
 * navigation, « Continuer », changement de langue, voix ou son coupés, onglet caché.
 */
export function cancelSpeech() {
  heldPhrases = [];
  cancelQueue();
}

// ---------------------------------------------------------------------------------------
// Première décision (voir l'en-tête) et préchargement
// ---------------------------------------------------------------------------------------

/** Phrases retenues pendant la première décision : les plus récentes seulement */
const MAX_HELD_PHRASES = 3;
/** Attente en cours : son jeton, null sinon */
let decisionHold = null;
/** @type {{text: string[], options: Object}[]} */
let heldPhrases = [];

/**
 * Suspend la décision « parole active ? » : speak() retient les phrases au lieu de les
 * dire, jusqu'à l'appel de la fonction rendue. Celle-ci les fait entrer dans la file,
 * dans leur ordre d'arrivée ; chacune n'est dite que si la parole est alors active.
 * @returns {() => void} Fin de l'attente (sans effet après le premier appel, ou si une
 *   autre attente a pris sa place)
 */
export function holdSpeechDecision() {
  const hold = {};
  decisionHold = hold;
  return () => {
    if (decisionHold !== hold) return;
    decisionHold = null;
    const phrases = heldPhrases;
    heldPhrases = [];
    for (const { text, options } of phrases) speak(text, options);
  };
}

/** La décision « parole active ? » attend-elle encore ? (bouton de la barre du haut) */
export function isSpeechDecisionPending() {
  return decisionHold !== null;
}

/**
 * Prépare des phrases que le jeu dira peut-être bientôt (la phrase d'une erreur) : le
 * moteur en place les charge sans les dire. Sans effet si la parole est coupée, ou pour
 * la synthèse, qui n'a rien à charger.
 * @param {string[]} texts
 */
export function preloadSpeech(texts) {
  if (isMuted || !engine.preload || !isVoiceEnabled()) return;
  const sayable = texts.filter(
    text => typeof text === 'string' && text.trim() && !MISSING_TRANSLATION.test(text)
  );
  try {
    if (sayable.length) engine.preload(sayable);
  } catch (error) {
    console.warn('[Speech] Préchargement impossible :', error);
  }
}

/**
 * Cette phrase serait-elle dite à l'instant ? Non quand le son est coupé, quand la voix est
 * éteinte ou indisponible, ou quand la phrase est vide. Les modes s'en servent pour ne donner
 * qu'un signal sonore par erreur : la voix, ou à défaut le son d'erreur (GameMode)
 * @param {string} text
 * @returns {boolean}
 */
export function willSpeak(text) {
  return canSpeak(String(text ?? ''));
}

function canSpeak(text) {
  if (isMuted) return false;
  // Une traduction manquante (« [table_of_n] ») ne se lit pas : ce serait un nom technique
  if (!text.trim() || MISSING_TRANSLATION.test(text)) return false;
  if (!isVoiceEnabled()) return false;
  if (engine.isAvailable && !engine.isAvailable()) {
    if (!unavailableReported) {
      unavailableReported = true;
      console.warn('[Speech] speechSynthesis API not available');
    }
    return false;
  }
  return true;
}

/**
 * Lit une phrase à voix haute, selon les règles de la file (en tête de fichier).
 * @param {string|string[]} text - Phrase telle qu'elle doit être dite, ou ses parties, dites
 *   l'une après l'autre comme une seule phrase (une partie qui ne peut pas se dire est sautée)
 * @param {{priority?: 'high'|'normal', queue?: boolean}} [options]
 *   priority 'high' : annonce de mode ; queue : attendre la fin de la phrase en cours
 */
export function speak(text, options = {}) {
  const { priority = 'normal', queue = false } = options;
  // Les marques de sens d'écriture posées autour d'un calcul (langue de droite à gauche) ne
  // se lisent pas, et ne doivent pas changer la phrase que la voix enregistrée reconnaît
  const parts = (Array.isArray(text) ? text : [text]).map(part =>
    stripDirectionMarks(String(part ?? ''))
  );
  if (decisionHold) {
    heldPhrases = [...heldPhrases, { text: parts, options }].slice(-MAX_HELD_PHRASES);
    return;
  }
  const [first, ...rest] = parts.filter(canSpeak);
  if (first === undefined) return;

  const phrase = { token: ++nextToken, text: first, rest, priority, handle: null, deadline: null };
  if (priority === 'high') {
    cancelSpeech();
    startPhrase(phrase);
    return;
  }
  if (queue || active?.priority === 'high') {
    if (active) {
      pending = phrase;
      return;
    }
  } else {
    cancelSpeech();
  }
  startPhrase(phrase);
}

export function updateSpeechVoice(langCode) {
  const voiceLang = gameLanguage(langCode).speech;
  if (speechSettings.lang === voiceLang) {
    return;
  }
  // Une phrase de l'ancienne langue ne continue pas dans la nouvelle
  cancelSpeech();
  speechSettings = { ...speechSettings, lang: voiceLang };
  // Update the selected voice when the language changes
  updateVoiceSelection('language-change');
}

// ---------------------------------------------------------------------------------------
// Déverrouillage du son (iOS) : la première lecture doit partir d'un geste
// ---------------------------------------------------------------------------------------

// click, touchend et keydown : pour un doigt, WebKit ne compte pas pointerdown comme un
// geste qui autorise le son
const UNLOCK_EVENTS = ['click', 'touchend', 'keydown'];
let unlockTried = false;
/** Moteurs déjà déverrouillés : un moteur branché plus tard l'est à son tour */
const unlockedEngines = new WeakSet();

function addUnlockListeners() {
  for (const type of UNLOCK_EVENTS) {
    document.addEventListener(type, onUnlockGesture, { capture: true, passive: true });
  }
}

function removeUnlockListeners() {
  for (const type of UNLOCK_EVENTS) {
    document.removeEventListener(type, onUnlockGesture, true);
  }
}

/** Moteurs encore à déverrouiller ; un moteur qui ne peut rien dire n'en a pas besoin */
function lockedEngines() {
  return [...new Set([SYNTHESIS_ENGINE, engine])].filter(
    candidate => !unlockedEngines.has(candidate) && candidate.isAvailable?.() !== false
  );
}

function unlockEngine(candidate) {
  let result;
  try {
    result = candidate.unlock ? candidate.unlock() : true;
  } catch {
    result = false;
  }
  return Promise.resolve(result)
    .catch(() => false)
    .then(ok => {
      if (ok) unlockedEngines.add(candidate);
      return Boolean(ok);
    });
}

/**
 * Déverrouille le son des moteurs qui ne le sont pas encore ; à appeler pendant un geste
 * de l'utilisateur. Le bouton de la barre du haut l'appelle en allumant la voix : le
 * déverrouillage automatique de son clic est passé avant, voix encore coupée.
 * @returns {Promise<boolean>} true si tout est déverrouillé
 */
export function unlockSpeech() {
  if (unlockTried) return Promise.resolve(false);
  const pending = lockedEngines();
  if (!pending.length) {
    removeUnlockListeners();
    return Promise.resolve(true);
  }
  // Posé tout de suite, dans le geste : touchend puis click, ou une touche répétée,
  // n'empilent pas d'énoncés vides
  unlockTried = true;
  return Promise.all(pending.map(unlockEngine)).then(results => {
    // Échec : le prochain geste réessaie ; réussite : plus besoin d'écouter les gestes
    unlockTried = false;
    if (!lockedEngines().length) removeUnlockListeners();
    return results.every(Boolean);
  });
}

function onUnlockGesture() {
  if (unlockTried) return;
  // Voix coupée : rien à déverrouiller, un geste suivant s'en chargera
  if (isMuted || !isVoiceEnabled()) return;
  // Ne rejette pas : un moteur qui refuse rend false, et le geste suivant réessaie
  void unlockSpeech();
}

function initializeSpeechLifecycle() {
  addUnlockListeners();
  // Onglet caché : la parole s'arrête (elle ne reprend pas au retour)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') cancelSpeech();
  });
}

if (typeof document !== 'undefined') {
  initializeSpeechLifecycle();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeAudioSync, { once: true });
  } else {
    // DOM is already ready: synchronise immediately for late imports
    initializeAudioSync();
  }
}

// Initial voice selection when the module is loaded
updateVoiceSelection('init');
