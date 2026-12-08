/**
 * Voix enregistrée à télécharger, dans l'appli Android. L'appli ne reçoit à l'installation
 * que la voix des langues du téléphone (js/core/app-voice.js). Quand celle de la langue du
 * jeu manque :
 * - le jeu propose de la télécharger (fenêtre de confirmation), sauf au joueur qui a coupé
 *   la voix, pendant une partie, ou après un « Plus tard » pour cette langue ;
 * - les réglages (Accessibilité & Contrôles) gardent un bouton pour la demander, avec
 *   l'avancement du téléchargement ;
 * - pendant le téléchargement, un message reste à l'écran et dit l'avancement (la voix de
 *   l'appareil peut se taire dans une langue qu'elle ne connaît pas), puis l'arrivée ;
 * - à son arrivée, l'index des voix est relu, même si le joueur a quitté la langue entre-temps :
 *   la voix enregistrée parle aussitôt.
 * Dans une langue où le jeu n'a pas de voix enregistrée, il n'y a rien à télécharger : ni
 * question ni bouton, le jeu lit avec la voix de l'appareil.
 * Sur le site, rien de tout cela n'existe : aucun plugin, donc aucune question ni bouton.
 */
import { confirmDialog } from './components/confirm-dialog.js';
import { appVoice } from './core/app-voice.js';
import { eventBus } from './core/eventBus.js';
import { hasRecordedVoice } from './core/languages.js';
import Storage from './core/storage.js';
import { gameInProgress } from './game-exit.js';
import { getCurrentLanguage } from './i18n-store.js';
import { showNotification, showProgressNotification } from './notifications.js';
import { getTranslation } from './utils-es6.js';
import { reloadVoiceIndex } from './voice-clips.js';

/** Langues pour lesquelles le joueur a répondu « Plus tard » : { es: true } */
export const DECLINED_KEY = 'voiceDownloadDeclined';

/** États que dit l'appli (VoicePlugin) */
const MISSING = 'missing';
const DOWNLOADING = 'downloading';
const INSTALLED = 'installed';
const FAILED = 'failed';

const state = {
  deps: null,
  /** État de la voix de la langue du jeu : { lang, state, percent }, ou null */
  current: null,
  /** Message d'avancement du téléchargement en cours : { lang, step, toast }, ou null */
  progress: null,
};

function defaultDeps() {
  return {
    voice: appVoice(),
    storage: Storage,
    eventBus,
    lang: getCurrentLanguage,
    translate: getTranslation,
    confirm: confirmDialog,
    notify: message => showNotification('info', '', message),
    progress: message => showProgressNotification('info', message),
    inGame: gameInProgress,
    reloadIndex: reloadVoiceIndex,
  };
}

/** État de la voix de la langue du jeu, pour les réglages : { lang, state, percent }, ou null */
export function getVoiceDownloadState() {
  return state.current;
}

function publish(current) {
  state.current = current;
  state.deps.eventBus.emit('voice:download-changed', current);
}

function declinedLanguages() {
  const stored = state.deps.storage.get(DECLINED_KEY, null);
  return new Map(Object.entries(stored && typeof stored === 'object' ? stored : {}));
}

function rememberDecline(lang) {
  const declined = declinedLanguages();
  declined.set(lang, true);
  state.deps.storage.set(DECLINED_KEY, Object.fromEntries(declined));
}

/**
 * Faut-il poser la question ? Pas au joueur qui a coupé la voix lui-même, pas pendant une
 * partie, pas après un « Plus tard » pour cette langue (le bouton des réglages reste).
 * @param {{state: string, voicePreference: boolean|null, declined: boolean, inGame: boolean}} context
 * @returns {boolean}
 */
export function shouldOfferDownload({ state: voiceState, voicePreference, declined, inGame }) {
  return voiceState === MISSING && voicePreference !== false && !declined && !inGame;
}

/** Lance le téléchargement de la voix d'une langue ; le suivi arrive par les événements */
export async function startVoiceDownload(lang = state.deps?.lang()) {
  const { deps } = state;
  if (!deps?.voice || !lang) return;
  publish({ lang, state: DOWNLOADING, percent: 0 });
  state.progress = {
    lang,
    step: -1,
    toast: deps.progress(deps.translate('voice_download_started')),
  };
  try {
    await deps.voice.call('download', { lang });
  } catch {
    // L'appli a refusé la demande (langue sans voix) : même message qu'un échec du téléchargement
    failed(lang);
  }
}

function failed(lang) {
  if (lang === state.deps.lang()) publish({ lang, state: MISSING, percent: 0 });
  endProgress(lang, state.deps.translate('voice_download_failed'));
}

/** L'avancement se lit à l'écran, par paliers de 10 % (la région live ne l'annonce pas sans fin) */
function showProgress(lang, percent) {
  const step = Math.floor(percent / 10);
  if (state.progress?.lang !== lang || step <= state.progress.step) return;
  state.progress.step = step;
  state.progress.toast.update(
    state.deps.translate('voice_download_progress', { percent: step * 10 })
  );
}

/**
 * Fin du téléchargement : le message d'avancement dit la fin et se referme ; sans lui (voix
 * demandée depuis un autre écran), un message ordinaire, pour la langue du jeu seulement
 */
function endProgress(lang, message) {
  if (state.progress?.lang === lang) {
    state.progress.toast.finish(message);
    state.progress = null;
  } else if (lang === state.deps.lang()) {
    state.deps.notify(message);
  }
}

async function offer(lang) {
  const { deps } = state;
  const accepted = await deps.confirm({
    title: deps.translate('voice_download_title'),
    message: deps.translate('voice_download_message'),
    confirmLabel: deps.translate('voice_download_confirm'),
    cancelLabel: deps.translate('voice_download_later'),
    emphasis: 'confirm',
  });
  if (!accepted) {
    rememberDecline(lang);
    return;
  }
  try {
    await startVoiceDownload(lang);
  } catch {
    // Affichage du départ impossible : la voix reste à télécharger, le bouton des réglages aussi
    failed(lang);
  }
}

/**
 * Demande à l'appli l'état de la voix de la langue du jeu, le publie, et propose le
 * téléchargement quand elle manque
 */
export async function checkVoiceDownload() {
  const { deps } = state;
  if (!deps?.voice) return;
  const lang = deps.lang();
  // Langue sans voix enregistrée : rien à télécharger, le jeu y lit avec la voix de l'appareil
  if (!hasRecordedVoice(lang)) {
    publish(null);
    return;
  }
  let status;
  try {
    status = await deps.voice.call('status', { lang });
  } catch {
    // Appli sans réponse : rien à proposer
    return;
  }
  if (deps.lang() !== lang) return;
  publish({ lang, state: status.state, percent: status.percent ?? 0 });
  const context = {
    state: status.state,
    voicePreference: deps.storage.get('voiceEnabled', null),
    declined: declinedLanguages().has(lang),
    inGame: deps.inGame(),
  };
  if (shouldOfferDownload(context)) await offer(lang);
}

/** Un changement dit par l'appli : avancement, arrivée ou échec d'une voix demandée */
async function onChange(change) {
  const { deps } = state;
  if (!change) return;
  // Une voix arrivée se lit tout de suite, même pour une langue quittée entre-temps : sans
  // relecture de l'index, le jeu y garderait la voix de l'appareil jusqu'au relancement
  if (change.state === INSTALLED) await deps.reloadIndex();
  const shown = change.lang === deps.lang();
  if (change.state === DOWNLOADING) downloading(change.lang, change.percent ?? 0, shown);
  else if (change.state === FAILED) failed(change.lang);
  else if (change.state === INSTALLED) installed(change.lang, shown);
}

/** Avancement : l'état des réglages (langue du jeu seulement) et le message à l'écran */
function downloading(lang, percent, shown) {
  if (shown) publish({ lang, state: DOWNLOADING, percent });
  showProgress(lang, percent);
}

function installed(lang, shown) {
  if (shown) publish({ lang, state: INSTALLED, percent: 100 });
  endProgress(lang, state.deps.translate('voice_download_done'));
}

/**
 * Met en place la voix à télécharger. Sans le plugin de l'appli (site), ne fait rien.
 * @param {Object} [deps] - Dépendances (tests)
 */
export async function initVoiceDownload(deps = defaultDeps()) {
  if (!deps.voice) return;
  state.deps = deps;
  deps.voice.onChange(change => {
    onChange(change).catch(() => {
      // Index illisible juste après l'arrivée : la prochaine ouverture le relira
    });
  });
  deps.eventBus.on('languageChanged', () => {
    checkVoiceDownload().catch(() => {
      // Appli sans réponse : rien à proposer, le prochain changement de langue redemande
    });
  });
  await checkVoiceDownload();
}

/** Texte d'avancement des réglages : « Téléchargement de la voix : 42 % », ou vide */
function progressText(current, translate) {
  if (current?.state !== DOWNLOADING) return '';
  return translate('voice_download_progress', { percent: current.percent ?? 0 });
}

/**
 * Bloc « voix à télécharger » des réglages (Accessibilité & Contrôles) : visible quand la
 * voix de la langue du jeu manque ou se télécharge, avec son bouton et l'avancement.
 * @param {Document} [doc]
 */
export function attachVoiceDownloadSetting(doc = globalThis.document) {
  const option = doc?.getElementById('voice-download-option');
  const button = doc?.getElementById('voice-download-btn');
  const progress = doc?.getElementById('voice-download-progress');
  if (!option || !button || button.dataset.voiceDownloadBound) return;
  button.dataset.voiceDownloadBound = 'true';
  // Le bus remet un événement, pas l'état : l'état se relit ici
  const sync = () => {
    const current = state.current;
    const pending = current?.state === MISSING || current?.state === DOWNLOADING;
    option.hidden = !pending;
    button.disabled = current?.state === DOWNLOADING;
    if (progress)
      progress.textContent = progressText(current, state.deps?.translate ?? getTranslation);
  };
  button.addEventListener('click', () => {
    startVoiceDownload().catch(() => {
      // Départ impossible : le bouton reste là pour redemander
    });
  });
  (state.deps?.eventBus ?? eventBus).on('voice:download-changed', sync);
  sync();
}

/** Remet le module à zéro (tests) */
export function resetVoiceDownloadForTests() {
  state.deps = null;
  state.current = null;
}
