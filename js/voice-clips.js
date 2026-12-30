/**
 * Voix enregistrée : le jeu lit des phrases pré-enregistrées (clips MP3) au lieu de la
 * synthèse de l'appareil, qui reste le repli de chaque phrase. Voir docs/voix-enregistree.md.
 *
 * - Adresse de base : balise <meta name="leapmultix-voice-base">, que deploy.sh remplit
 *   avec « /voice/ », seule valeur acceptée. Vide dans le dépôt : forks et développement
 *   local n'envoient aucune requête ; ?voix=local lit /voice/ d'un serveur local.
 * - Voix de l'appareil : balise <meta name="leapmultix-device-voice">, vide sur le site. « on »
 *   (variante F-Droid de l'appli) : dans une langue sans voix enregistrée, elle lit d'office.
 * - Index /voice/index.json (js/core/voice-index.js) : langues, versions, audience. La
 *   dernière copie reçue sert hors ligne. ?voix=test marque le navigateur comme testeur,
 *   ?voix=off retire les marques.
 * - Activation (js/core/voice-activation.js) : parole active et moteur.
 * - Moteur des clips (createClipEngine), branché sur la file de js/speech.js : un seul
 *   <audio>, clip téléchargé par fetch() puis joué depuis une URL blob: ; repli sur la
 *   synthèse si le clip manque, n'est pas un MP3, ne démarre pas en 1,5 s, est refusé
 *   par le navigateur, ou si le réseau fait défaut.
 */
import Storage from './core/storage.js';
import { eventBus } from './core/eventBus.js';
import { ANNOUNCED_MODES, voiceKey } from './core/spoken-text.js';
import { VOICE_FORMATS, clipPath, parseVoiceIndex } from './core/voice-index.js';
import {
  availableVoices,
  isSpeechActive,
  recordedVoiceEntry,
  speechEngineFor,
} from './core/voice-activation.js';
import { getCurrentLanguage, getTranslations } from './i18n-store.js';
import {
  cancelSpeech,
  getSynthesisEngine,
  holdSpeechDecision,
  setSpeechEngine,
  setVoiceEnabledResolver,
} from './speech.js';

export const ACCEPTED_VOICE_BASE = '/voice/';
const META_NAME = 'leapmultix-voice-base';
const DEVICE_VOICE_META = 'leapmultix-device-voice';
/** Un clip qui n'a pas démarré dans ce délai laisse la place à la synthèse */
export const CLIP_START_TIMEOUT_MS = 1500;
/** Première visite : attente maximale de l'index avant de décider si la parole est active */
export const FIRST_DECISION_TIMEOUT_MS = 1500;

export const VOICE_STORAGE_KEYS = {
  index: 'voiceIndexCopy',
  tester: 'voiceTester',
  local: 'voiceLocal',
  recorded: 'recordedVoiceEnabled',
  /** Voix choisie par le joueur, par langue : { en: 'jane' } */
  choice: 'recordedVoiceChoice',
};

/** Services qui créent les voix, tels que le menu des réglages les nomme */
const PROVIDER_LABELS = { elevenlabs: 'ElevenLabs', google: 'Google', mistral: 'Mistral AI' };

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Silence MP3 de 0,1 s (157 octets), joué dans un geste pour déverrouiller l'élément
 * <audio> sur iOS. Inclus ici : pas de réseau, et la CSP refuse les URL data:.
 */
const SILENCE_MP3 =
  '//MQxAAAAANIAAAAAExBTUUzLjEwMFVVVVX/8xLEDQAAA0gAAAAAVVVVVVVVVVVVVVVVVVX/8xDEGwAAA0gAAAAAVVVVVVVVVVVVVVVVVf/zEMQoAAADSAAAAABVVVVVVVVVVVVVVVVV//MQxDUAAANIAAAAAFVVVVVVVVVVVVVVVVX/8xDEQgAAA0gAAAAAVVVVVVVVVVVVVVVVVQ==';

// ---------------------------------------------------------------------------------------
// Adresse de base, marques du navigateur, index
// ---------------------------------------------------------------------------------------

/**
 * Pose ou retire les marques du navigateur (?voix=test, ?voix=local, ?voix=off)
 * @param {string|null} param - Valeur de ?voix=
 * @param {{hostname: string, storage?: Object}} context
 */
export function applyVoiceParam(param, { hostname, storage = Storage }) {
  if (param === 'test') storage.set(VOICE_STORAGE_KEYS.tester, true);
  else if (param === 'local' && LOCAL_HOSTS.has(hostname))
    storage.set(VOICE_STORAGE_KEYS.local, true);
  else if (param === 'off') {
    storage.remove(VOICE_STORAGE_KEYS.tester);
    storage.remove(VOICE_STORAGE_KEYS.local);
  }
}

/**
 * Adresse de base des clips : « /voice/ », ou null (aucune requête)
 * @param {{meta: string|null, localMark: boolean, hostname: string}} context
 */
export function resolveVoiceBase({ meta, localMark, hostname }) {
  if (localMark && LOCAL_HOSTS.has(hostname)) return ACCEPTED_VOICE_BASE;
  return meta === ACCEPTED_VOICE_BASE ? ACCEPTED_VOICE_BASE : null;
}

/**
 * Index publié : validé, null s'il manque ou ne vaut rien, undefined si le réseau fait
 * défaut (on garde alors la dernière copie)
 * @param {string} base
 * @param {typeof fetch} [fetchImpl]
 */
export async function fetchVoiceIndex(base, fetchImpl = fetch) {
  let res;
  try {
    res = await fetchImpl(`${base}index.json`, { cache: 'no-cache' });
  } catch {
    return undefined;
  }
  if (!res.ok) return null;
  try {
    return parseVoiceIndex(await res.json());
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------
// Moteur des clips
// ---------------------------------------------------------------------------------------

/**
 * La réponse est-elle un clip du format annoncé ? Le type exact, paramètres à part :
 * « audio/mpegurl » (liste de lecture) commence comme « audio/mpeg »
 */
function isClipResponse(res, format) {
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  return (VOICE_FORMATS.get(format)?.responses ?? []).includes(type);
}

function silenceBlob() {
  const bytes = Uint8Array.from(atob(SILENCE_MP3), char => char.codePointAt(0));
  return new Blob([bytes], { type: 'audio/mpeg' });
}

/**
 * Moteur de la file de parole (contrat en tête de js/speech.js) qui joue les clips d'une
 * langue et se replie de lui-même sur la synthèse, phrase par phrase.
 * @param {Object} options
 * @param {string} options.base - « /voice/ »
 * @param {string} options.lang
 * @param {{version: string, format?: string}} options.entry - Entrée de l'index pour la langue
 * @param {Object} options.synthesis - Moteur de repli (getSynthesisEngine())
 * @param {typeof fetch} [options.fetchImpl]
 * @param {HTMLAudioElement} [options.audio]
 * @param {(cause: string) => void} [options.onFallback] - Cause d'un repli
 * @param {number} [options.startTimeoutMs]
 */
export function createClipEngine({
  base,
  lang,
  entry,
  synthesis,
  fetchImpl = (...args) => fetch(...args),
  audio = new Audio(),
  onFallback = () => {},
  startTimeoutMs = CLIP_START_TIMEOUT_MS,
  createObjectURL = blob => URL.createObjectURL(blob),
  revokeObjectURL = url => URL.revokeObjectURL(url),
}) {
  /** Phrases sans clip, retenues pour la session : on ne les redemande pas */
  const absent = new Set();
  const preloaded = new Set();
  /** Phrase qui possède l'élément <audio> */
  let owner = null;
  /** Phrases dont le clip se télécharge pour être joué : les préchargements leur cèdent la
   * bande passante et attendent qu'elles démarrent ou s'arrêtent */
  const loading = new Set();
  let deferredPreloads = [];

  const urlFor = key => `${base}${clipPath(lang, entry, key)}`;
  // Une entrée sans format (index d'avant) est en MP3
  const isClip = res => isClipResponse(res, entry.format ?? 'mp3');

  function preloadNow(texts) {
    for (const text of texts) {
      const key = voiceKey(text);
      if (absent.has(key) || preloaded.has(key)) continue;
      preloaded.add(key);
      fetchImpl(urlFor(key), { priority: 'low' })
        .then(res => (res.ok && isClip(res) ? res.blob() : absent.add(key)))
        .catch(() => preloaded.delete(key));
    }
  }

  function doneLoading(phrase) {
    if (!loading.delete(phrase) || loading.size) return;
    const texts = deferredPreloads;
    deferredPreloads = [];
    preloadNow(texts);
  }

  function releaseAudio(phrase) {
    if (owner === phrase) {
      owner = null;
      audio.pause();
      audio.removeAttribute('src');
    }
    if (phrase.blobUrl) {
      revokeObjectURL(phrase.blobUrl);
      phrase.blobUrl = null;
    }
  }

  function settle(phrase) {
    if (phrase.done) return false;
    phrase.done = true;
    clearTimeout(phrase.timer);
    doneLoading(phrase);
    return true;
  }

  function finish(phrase) {
    if (!phrase || !settle(phrase)) return;
    releaseAudio(phrase);
    phrase.handlers.onEnded();
  }

  /** Repli sur la synthèse ; keepDownload : le téléchargement continue, pour le cache */
  function fallBack(phrase, cause, { keepDownload = false } = {}) {
    if (!settle(phrase)) return;
    if (!keepDownload) phrase.controller.abort();
    releaseAudio(phrase);
    onFallback(cause);
    phrase.fallback = synthesis.start(phrase.text, phrase.handlers);
  }

  function applyVolume(volume) {
    try {
      // iOS : volume en lecture seule, seul « muted » coupe le son
      audio.muted = volume <= 0;
      audio.volume = Math.min(1, Math.max(0, volume));
    } catch {
      // Élément sans réglage de volume : le son part au volume du système
    }
  }

  /**
   * audio.play(), appelé tout de suite ; fonction async : un refus immédiat (exception)
   * devient un rejet, comme un refus différé, et les deux arrivent par le même chemin
   */
  async function startPlayback() {
    return audio.play();
  }

  function play(phrase, blob) {
    owner = phrase;
    phrase.blobUrl = createObjectURL(blob);
    audio.src = phrase.blobUrl;
    applyVolume(phrase.handlers.volume ?? 1);
    startPlayback().catch(() => {
      if (owner === phrase && !phrase.started) fallBack(phrase, 'refused');
    });
  }

  async function download(phrase, key) {
    let blob;
    try {
      const res = await fetchImpl(urlFor(key), { signal: phrase.controller.signal });
      if (!res.ok || !isClip(res)) {
        absent.add(key);
        fallBack(phrase, 'absent');
        return;
      }
      blob = await res.blob();
    } catch {
      fallBack(phrase, 'network');
      return;
    }
    // Arrivé trop tard (repli déjà fait) ou phrase coupée : le clip a seulement servi au cache
    if (phrase.done) return;
    try {
      play(phrase, blob);
    } catch {
      // Clip reçu mais illisible (adresse du blob refusée) : la voix de l'appareil, sans attendre
      fallBack(phrase, 'error');
    }
  }

  audio.addEventListener('playing', () => {
    const phrase = owner;
    if (!phrase || phrase.done || phrase.started) return;
    phrase.started = true;
    clearTimeout(phrase.timer);
    doneLoading(phrase);
    phrase.handlers.onStarted();
    if (Number.isFinite(audio.duration))
      phrase.handlers.setDeadline?.(audio.duration * 1000 + 1000);
  });
  audio.addEventListener('ended', () => finish(owner));
  audio.addEventListener('error', () => {
    const phrase = owner;
    if (!phrase || phrase.done) return;
    if (phrase.started) finish(phrase);
    else fallBack(phrase, 'error');
  });

  return {
    name: 'clips',

    start(text, handlers) {
      const key = voiceKey(text);
      if (absent.has(key)) {
        onFallback('absent');
        return synthesis.start(text, handlers);
      }
      const phrase = {
        text,
        handlers,
        done: false,
        started: false,
        blobUrl: null,
        fallback: null,
        controller: new AbortController(),
        timer: null,
      };
      // Repli au délai seulement si l'appareil sait dire la langue : sinon le clip, même en
      // retard, vaut mieux que le silence (ou qu'une voix d'une autre langue)
      if (synthesis.speaksLanguage?.() !== false) {
        phrase.timer = setTimeout(
          () => fallBack(phrase, 'timeout', { keepDownload: true }),
          startTimeoutMs
        );
      }
      loading.add(phrase);
      // download() ne rejette pas : chaque échec passe par le repli sur la synthèse
      void download(phrase, key);
      return {
        stop() {
          if (settle(phrase)) {
            phrase.controller.abort();
            releaseAudio(phrase);
          }
          phrase.fallback?.stop();
        },
        setVolume(volume) {
          if (phrase.fallback) phrase.fallback.setVolume?.(volume);
          else if (owner === phrase) applyVolume(volume);
        },
      };
    },

    /** Déverrouille l'élément <audio> (iOS), dans un geste de l'utilisateur */
    unlock() {
      // Une phrase tient l'élément : ne pas le toucher (ce serait couper son clip). Un clip
      // qui joue prouve que l'élément est déjà déverrouillé.
      if (owner) return Promise.resolve(owner.started);
      let url = null;
      return new Promise(resolve => {
        url = createObjectURL(silenceBlob());
        audio.src = url;
        resolve(audio.play());
      })
        .then(
          () => {
            // Un clip a pu prendre l'élément entre-temps : ne pas l'arrêter
            if (!owner) {
              audio.pause();
              audio.removeAttribute('src');
            }
            return true;
          },
          () => false
        )
        .finally(() => {
          if (url) revokeObjectURL(url);
        });
    },

    /**
     * Télécharge des clips à l'avance, sans les jouer (le service worker les garde) ;
     * après le démarrage du clip en cours, pour ne pas lui prendre la bande passante
     */
    preload(texts) {
      if (loading.size) deferredPreloads.push(...texts);
      else preloadNow(texts);
    },
  };
}

// ---------------------------------------------------------------------------------------
// Branchement dans le jeu
// ---------------------------------------------------------------------------------------

const state = {
  base: null,
  index: null,
  engine: null,
  engineId: null,
  /** Un moteur par langue et version, gardé pour la session : il se souvient des clips
   * absents et déjà chargés, même si la case est décochée puis recochée */
  engines: new Map(),
  /** Un seul élément <audio> pour tous les moteurs : iOS n'en déverrouille qu'un */
  audio: null,
  deps: null,
  /** Première visite : attente de l'index avant de décider (holdFirstDecision) */
  decision: null,
};

/**
 * Une cause de repli n'est comptée qu'une fois par session, par langue et par voix
 * (Plausible) : les replis de deux voix d'une même langue se distinguent
 */
const reportedFallbacks = new Set();

function reportFallback(cause, lang, voice) {
  const id = `${lang}:${voice}:${cause}`;
  if (reportedFallbacks.has(id)) return;
  reportedFallbacks.add(id);
  try {
    globalThis.plausible?.('Voice fallback', { props: { cause, lang, voice } });
  } catch {
    // Mesure d'audience indisponible : rien à faire
  }
}

/**
 * Formats de clips que ce navigateur dit savoir lire (VOICE_FORMATS)
 * @param {() => {canPlayType: (type: string) => string}} [createProbe]
 * @returns {string[]}
 */
export function playableFormats(createProbe = () => new Audio()) {
  try {
    const probe = createProbe();
    return [...VOICE_FORMATS]
      .filter(([, { type }]) => probe.canPlayType(type) !== '')
      .map(([format]) => format);
  } catch {
    return [];
  }
}

function browserState(deps) {
  return {
    tester: Boolean(deps.storage.get(VOICE_STORAGE_KEYS.tester, false)) || Boolean(deps.localMark),
    formats: deps.playableFormats(),
  };
}

/** Voix choisie par le joueur pour une langue, ou null */
function choiceFor(lang) {
  const choices = state.deps?.storage.get(VOICE_STORAGE_KEYS.choice, null);
  const voice = choices && typeof choices === 'object' ? choices[lang] : null;
  return typeof voice === 'string' ? voice : null;
}

/** Voix de l'index pour la langue du jeu, si la voix enregistrée y est disponible */
function currentEntry() {
  const { deps } = state;
  if (!deps || !state.index) return null;
  const lang = deps.lang();
  return recordedVoiceEntry(state.index, lang, browserState(deps), choiceFor(lang));
}

/**
 * Voix que le joueur peut choisir pour la langue du jeu, dans l'ordre de l'index
 * @returns {{voice: string, provider?: string}[]}
 */
export function getRecordedVoiceChoices() {
  const { deps } = state;
  if (!deps || !state.index) return [];
  return availableVoices(state.index, deps.lang(), browserState(deps)).map(
    ({ voice, provider }) => ({ voice, provider })
  );
}

/**
 * Voix que le joueur entendra pour la langue du jeu, ou null
 * @returns {{voice: string, provider?: string}|null}
 */
export function getRecordedVoiceChoice() {
  const entry = currentEntry();
  return entry ? { voice: entry.voice, provider: entry.provider } : null;
}

/**
 * Choisit la voix de la langue du jeu
 * @param {string} voice - Nom de la voix (entrée de l'index)
 */
export function setRecordedVoiceChoice(voice) {
  const { deps } = state;
  if (!deps) return;
  const stored = deps.storage.get(VOICE_STORAGE_KEYS.choice, null);
  const choices = stored && typeof stored === 'object' ? { ...stored } : {};
  choices[deps.lang()] = voice;
  deps.storage.set(VOICE_STORAGE_KEYS.choice, choices);
  refreshVoiceEngine();
}

/** Choix du joueur pour la parole : true, false, ou null s'il n'en a fait aucun */
function voicePreference() {
  const value = state.deps?.storage.get('voiceEnabled', null);
  return typeof value === 'boolean' ? value : null;
}

/** La voix enregistrée est-elle disponible pour la langue du jeu ? */
export function isRecordedVoiceAvailable() {
  return Boolean(currentEntry());
}

/** Case « Voix enregistrée » : cochée tant que le joueur ne l'a pas décochée */
export function getRecordedVoicePreference() {
  return state.deps?.storage.get(VOICE_STORAGE_KEYS.recorded, null) !== false;
}

/**
 * Parole active, d'après le choix du joueur ou la voix activée par défaut (enregistrée, ou de
 * l'appareil quand la page le demande) ; branché dans js/speech.js (isVoiceEnabled)
 */
export function resolveVoiceEnabled() {
  return isSpeechActive({
    voicePreference: voicePreference(),
    entry: currentEntry(),
    deviceVoiceOn: state.deps?.deviceVoiceOn,
  });
}

/** Branche le moteur qui convient (clips ou synthèse), sans couper s'il ne change pas */
export function refreshVoiceEngine() {
  const { deps } = state;
  if (!deps) return;
  const entry = currentEntry();
  const kind = speechEngineFor({
    speechActive: resolveVoiceEnabled(),
    entry,
    recordedPreference: deps.storage.get(VOICE_STORAGE_KEYS.recorded, null),
  });
  const lang = deps.lang();
  // Le format compte : après une mise à jour de l'appli, la copie gardée de l'index peut dire
  // « mp3 » pour une version que l'index reçu annonce en « opus » ; le moteur est alors refait
  const engineId = kind === 'clips' ? `${lang}/${entry.version}/${entry.format}` : null;
  if (engineId !== state.engineId) {
    state.engineId = engineId;
    state.engine = engineId ? engineFor(engineId, lang, entry) : null;
    setSpeechEngine(state.engine);
  }
  deps.eventBus.emit('voice:changed', {
    available: Boolean(entry),
    active: resolveVoiceEnabled(),
    engine: kind,
  });
}

/**
 * Clips chargés d'avance : les annonces de mode, première phrase de chaque partie, et les
 * « Bravo », qui reviennent sans cesse
 */
function preloadCommonPhrases(engine) {
  const translations = state.deps.translations() ?? {};
  const texts = [
    ...ANNOUNCED_MODES.map(mode => translations[`${mode}_mode`]),
    translations.correct,
  ];
  engine.preload?.(texts.flat().filter(text => typeof text === 'string' && text));
}

function engineFor(engineId, lang, entry) {
  if (!state.engines.has(engineId)) {
    state.audio ??= state.deps.createAudio();
    const engine = state.deps.createEngine({
      base: state.base,
      lang,
      entry,
      audio: state.audio,
      synthesis: getSynthesisEngine(),
      onFallback: cause => reportFallback(cause, lang, entry.voice),
    });
    state.engines.set(engineId, engine);
    preloadCommonPhrases(engine);
  }
  return state.engines.get(engineId);
}

/**
 * Coche ou décoche la case « Voix enregistrée »
 * @param {boolean} enabled
 */
export function setRecordedVoicePreference(enabled) {
  state.deps?.storage.set(VOICE_STORAGE_KEYS.recorded, Boolean(enabled));
  refreshVoiceEngine();
}

function saveIndexCopy(index) {
  if (index) state.deps.storage.set(VOICE_STORAGE_KEYS.index, index);
  else state.deps.storage.remove(VOICE_STORAGE_KEYS.index);
}

/**
 * Élément <audio> de la voix enregistrée. Lucie suit la règle des bruitages (eux aussi
 * joués par <audio>) : c'est le bouton muet du jeu qui fait foi, pas le commutateur
 * silencieux de l'iPhone (navigator.audioSession, iOS 16.4 et plus).
 */
function createSharedAudio() {
  try {
    if (globalThis.navigator?.audioSession) globalThis.navigator.audioSession.type = 'playback';
  } catch {
    // Réglage refusé : le navigateur garde son comportement par défaut
  }
  return new Audio();
}

const metaContent = name =>
  globalThis.document?.querySelector(`meta[name="${name}"]`)?.content ?? null;

/** Ce que la page dit de la voix : paramètre ?voix=, hôte, balises */
function pageVoiceContext() {
  const location = globalThis.location;
  return {
    param: new URLSearchParams(location?.search ?? '').get('voix'),
    hostname: location?.hostname ?? '',
    meta: metaContent(META_NAME),
    deviceVoiceOn: metaContent(DEVICE_VOICE_META) === 'on',
  };
}

function defaultDeps() {
  const { param, hostname, meta, deviceVoiceOn } = pageVoiceContext();
  applyVoiceParam(param, { hostname });
  const localMark = Boolean(Storage.get(VOICE_STORAGE_KEYS.local, false));
  return {
    base: resolveVoiceBase({ meta, localMark, hostname }),
    localMark: localMark && LOCAL_HOSTS.has(hostname),
    deviceVoiceOn,
    storage: Storage,
    eventBus,
    lang: getCurrentLanguage,
    translations: getTranslations,
    playableFormats,
    fetchImpl: (...args) => fetch(...args),
    createAudio: createSharedAudio,
    createEngine: options => createClipEngine(options),
  };
}

/**
 * Première visite : la décision « parole active ? » attend l'index, au plus timeoutMs.
 * Le bouton de la barre du haut reste masqué jusque-là.
 * @returns {Object} L'attente, à passer à endFirstDecision
 */
function holdFirstDecision(timeoutMs) {
  const decision = { release: holdSpeechDecision(), timer: null };
  decision.timer = setTimeout(() => endFirstDecision(decision), timeoutMs);
  state.decision = decision;
  return decision;
}

/**
 * Fin de l'attente (index reçu, réseau absent ou délai écoulé) : les phrases retenues
 * partent avec le moteur choisi, ou pas si la parole reste coupée, puis la barre du haut
 * reçoit l'état (voice:changed)
 * @param {Object|null} decision
 */
function endFirstDecision(decision) {
  if (!decision || state.decision !== decision) return;
  state.decision = null;
  clearTimeout(decision.timer);
  decision.release();
  refreshVoiceEngine();
}

/**
 * Met en place la voix enregistrée : décision immédiate d'après la dernière copie de
 * l'index, puis d'après l'index reçu. Première visite (ni copie ni choix du joueur) : la
 * décision attend l'index, au plus 1,5 s. Sans adresse de base (forks, développement),
 * rien ne change : synthèse, voix coupée par défaut.
 * @param {Object} [deps] - Dépendances (tests)
 * @returns {Promise<void>}
 */
export async function initRecordedVoice(deps = defaultDeps()) {
  if (!deps.base) return;
  state.deps = deps;
  state.base = deps.base;
  state.index = parseVoiceIndex(deps.storage.get(VOICE_STORAGE_KEYS.index, null));
  setVoiceEnabledResolver(resolveVoiceEnabled);
  deps.eventBus.on('languageChanged', refreshVoiceEngine);
  deps.eventBus.on('voice:preference-changed', refreshVoiceEngine);
  const decision =
    !state.index && voicePreference() === null
      ? holdFirstDecision(deps.firstDecisionTimeoutMs ?? FIRST_DECISION_TIMEOUT_MS)
      : null;
  refreshVoiceEngine();

  await reloadVoiceIndex();
  endFirstDecision(decision);
}

/**
 * Relit l'index des voix et rebranche le moteur : au démarrage, puis quand une voix vient
 * d'arriver dans l'appli Android (js/voice-download.js). Hors ligne, la copie fait foi.
 * @returns {Promise<void>}
 */
export async function reloadVoiceIndex() {
  const { deps } = state;
  if (!deps) return;
  const fresh = await fetchVoiceIndex(state.base, deps.fetchImpl);
  // undefined : hors ligne, la copie fait foi
  if (fresh === undefined) return;
  state.index = fresh;
  saveIndexCopy(fresh);
  refreshVoiceEngine();
}

/** Remet le module à zéro (tests) */
export function resetRecordedVoiceForTests() {
  if (state.decision) {
    clearTimeout(state.decision.timer);
    cancelSpeech();
    state.decision.release();
    state.decision = null;
  }
  state.base = null;
  state.index = null;
  state.engine = null;
  state.engineId = null;
  state.engines.clear();
  state.audio = null;
  state.deps = null;
  reportedFallbacks.clear();
}

/** Nom d'une voix dans le menu : son nom dans l'index, avec une majuscule, et son service */
export function voiceLabel({ voice, provider }) {
  const name = voice.charAt(0).toUpperCase() + voice.slice(1);
  return provider ? `${name} (${PROVIDER_LABELS[provider]})` : name;
}

/**
 * Mention sous la case : le service de la voix entendue, ou la mention de la langue si
 * l'index ne le dit pas. La clé reste sur l'élément : un changement de langue la retraduit.
 */
function syncHint(hint, entry) {
  if (!hint) return;
  const key = entry?.provider ? `recorded_voice_hint_${entry.provider}` : 'recorded_voice_hint';
  if (hint.dataset.translate === key) return;
  hint.dataset.translate = key;
  const text = state.deps?.translations()?.[key];
  if (typeof text === 'string') hint.textContent = text;
}

/** Menu « Voix » : les voix de la langue, visible dès qu'il y en a deux */
function syncChoice(row, select, toggle) {
  if (!row || !select) return;
  const voices = getRecordedVoiceChoices();
  row.hidden = voices.length < 2;
  if (row.hidden) return;
  const current = getRecordedVoiceChoice()?.voice;
  select.replaceChildren(
    ...voices.map(voice => {
      const option = select.ownerDocument.createElement('option');
      option.value = voice.voice;
      option.textContent = voiceLabel(voice);
      option.selected = voice.voice === current;
      return option;
    })
  );
  // Case décochée : la voix de l'appareil lit, le choix ne compte pas
  select.disabled = !toggle.checked;
}

/**
 * Case « Voix enregistrée » (Accessibilité & Contrôles) : visible là où la voix
 * enregistrée est disponible, cochée tant que le joueur ne l'a pas décochée. Décochée,
 * la parole continue avec la voix de l'appareil. Menu « Voix » dessous, là où la langue
 * en propose plusieurs ; la mention nomme le service de la voix choisie.
 * @param {Document} [doc]
 */
export function attachRecordedVoiceSetting(doc = globalThis.document) {
  const option = doc?.getElementById('recorded-voice-option');
  const toggle = doc?.getElementById('recorded-voice-toggle');
  if (!option || !toggle || toggle.dataset.recordedVoiceBound) return;
  toggle.dataset.recordedVoiceBound = 'true';
  const hint = doc.getElementById('recorded-voice-hint');
  const row = doc.getElementById('recorded-voice-choice-row');
  const select = doc.getElementById('recorded-voice-choice');
  const sync = () => {
    option.hidden = !isRecordedVoiceAvailable();
    toggle.checked = getRecordedVoicePreference();
    syncHint(hint, currentEntry());
    syncChoice(row, select, toggle);
  };
  toggle.addEventListener('change', () => setRecordedVoicePreference(toggle.checked));
  select?.addEventListener('change', () => setRecordedVoiceChoice(select.value));
  (state.deps?.eventBus ?? eventBus).on('voice:changed', sync);
  sync();
}
