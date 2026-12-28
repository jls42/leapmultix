#!/usr/bin/env node
// Génère les clips de la voix enregistrée d'une langue, dans le dépôt privé des voix
// (rangement : voir clip-store.mjs).
//
// Idempotent : une relance ne génère que ce qui manque. Un clip n'existe sous son nom
// final qu'une fois complet et vérifié (ffprobe) ; tout reste d'une exécution
// interrompue (crédits épuisés, arrêt, plantage) est supprimé au démarrage suivant. Un
// fichier brut déjà payé est retraité sans nouvel appel.
//
// Usage :
//   node --env-file=<fichier .env> scripts/voice/generate.mjs --lang fr [options]
//     --out <dossier>      dépôt privé des voix (défaut : LEAPMULTIX_VOICES, sinon
//                          ../leapmultix-voices)
//     --version <version>  une autre voix de la langue (alternatives.json), au lieu de sa
//                          voix par défaut (voices.json)
//     --dry-run            compte ce qui reste à générer, sans appel ni écriture
//     --max-chars <n>      caractères envoyés au plus pour cette exécution
//     --max-total-chars <n>  caractères payés au plus pour la version, toutes exécutions
//                          comprises (registre <version>.billed.jsonl) ; suffit sans solde
//                          lisible (Google, Mistral)
//     --reserve <n>        crédits à laisser sur le compte (défaut : 0) ; le budget se compte
//                          en crédits réels (en-tête character-cost : Eleven v3 décompte
//                          environ 0,53 crédit par caractère, mesuré sur le français)
//     --limit <n>          appels au plus pour cette exécution
//     --concurrency <n>    appels simultanés (défaut : 4)
//     --redo <fichier>     empreintes à refaire, une par ligne (clip écarté à l'écoute) ;
//                          l'ancien clip est mis de côté dans ecoute/avant/ (listen-page.mjs)
//     --raw-from <version> reprend les bruts rangés sous l'ancien nom d'une autre version
//                          (mêmes réglages de synthèse, seul l'encodage change)
//     --reprocess          refait les clips depuis leurs bruts, sans appel (--keys <fichier> :
//                          seulement ces empreintes) ; pour des clips pas encore publiés
// Clé : ELEVENLABS_API_KEY, GOOGLE_TTS_API_KEY ou MISTRAL_API_KEY selon le fournisseur de la
// voix, en variable d'environnement, jamais écrite ni affichée.
// Codes de sortie : 0 fait, 1 erreur ou panne, 3 crédits épuisés, 4 phrases en échec,
// 130 interrompu.

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inSequence } from '../lib/in-sequence.cjs';
import { buildCorpus } from './corpus.mjs';
import { unknownOwnSaidTexts, unknownSaidWords, voiceSaidText } from './said-text.mjs';
import {
  ClipContentError,
  checkAudioTools,
  clipProblem,
  processClip,
  probeClip,
} from './audio-process.mjs';
import { ProviderError, checkedBaseUrl, maybeBilled } from './providers/common.mjs';
import { createElevenLabs } from './providers/elevenlabs.mjs';
import { createGoogle } from './providers/google.mjs';
import { createMistral } from './providers/mistral.mjs';
import {
  assertLangCode,
  flagOption,
  integerOption,
  parseOptions,
  pathOption,
  readKeyList,
  valueOption,
} from './cli-options.mjs';
import {
  PART,
  acquireLock,
  billedChars,
  cleanLeftovers,
  migrateLegacyRaw,
  synthesisHash,
  clipFile,
  keepReplaced,
  rawExtension,
  rawFile,
  readManifest,
  reconcile,
  recordBilled,
  sha256,
  storePaths,
  writeFileAtomic,
  writeManifest,
} from './clip-store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const VOICES_PATH = path.join(ROOT, 'scripts/voice/voices.json');
/** Autres voix publiées d'une langue, au choix du joueur : leurs réglages, par version */
export const ALTERNATIVES_PATH = path.join(ROOT, 'scripts/voice/alternatives.json');
/**
 * Dépôt privé des voix : la variable LEAPMULTIX_VOICES (celle de l'appli Android), sinon le
 * dossier voisin du jeu
 * @param {Object} [env]
 * @returns {string} chemin absolu
 */
export function voicesRepo(env = process.env) {
  return path.resolve(ROOT, env.LEAPMULTIX_VOICES || '../leapmultix-voices');
}
export const DEFAULT_OUT = voicesRepo();

/**
 * Fournisseurs de synthèse : fabrique, variable de la clé, adresse de test, conseil quand la
 * voix est inaccessible
 */
const PROVIDERS = {
  elevenlabs: {
    create: createElevenLabs,
    keyVariable: 'ELEVENLABS_API_KEY',
    baseUrlVariable: 'ELEVENLABS_BASE_URL',
    voiceHelp: voice =>
      `La voix ${voice.voiceId} n'est pas utilisable avec cette clé : l'ajouter depuis la ` +
      `bibliothèque de voix (propriétaire public ${voice.publicOwnerId}).`,
  },
  mistral: {
    create: createMistral,
    keyVariable: 'MISTRAL_API_KEY',
    baseUrlVariable: 'MISTRAL_BASE_URL',
    voiceHelp: voice =>
      `La voix ${voice.voiceId} (${voice.voiceName ?? voice.voice}) n'existe plus ou n'est pas ` +
      'accessible avec cette clé : voir GET /v1/audio/voices (une voix prête a un préavis de ' +
      'retrait, retention_notice).',
  },
  google: {
    create: createGoogle,
    keyVariable: 'GOOGLE_TTS_API_KEY',
    baseUrlVariable: 'GOOGLE_TTS_BASE_URL',
    voiceHelp: voice =>
      `La voix ${voice.voiceId} n'existe pas pour ${voice.languageCode} : voir GET ` +
      `/v1/voices?languageCode=${voice.languageCode} (Cloud Text-to-Speech).`,
  },
};

/** Fournisseurs que les outils savent appeler (voix déclarées, voix d'un banc d'écoute) */
export const PROVIDER_NAMES = Object.keys(PROVIDERS);

/** Chemins d'une voix : bruts rangés sous l'empreinte des réglages, dans leur format */
const voicePaths = (outDir, lang, voice) =>
  storePaths(outDir, lang, voice.version, synthesisHash(voice), rawExtension(voice.sourceFormat));

/** Ordre de génération : ce qu'on entend le plus d'abord, les longs énoncés en dernier */
export const FAMILY_ORDER = [
  'annonce',
  'bravo',
  'phrase fixe',
  'bienvenue',
  'erreur',
  'question',
  'question à trou',
  'vrai ou faux',
  'découverte',
  'divisibilité',
  'énoncé',
];
export const OPERATOR_ORDER = ['×', '÷', '+', '−'];

/** Attentes avant chaque nouvel essai (débit dépassé, serveur ou réseau en panne) */
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000, 30000];

/** Au-delà de ce nombre de phrases en échec, l'exécution s'arrête */
const MAX_FAILURES = 20;

/** Erreurs du fournisseur qui arrêtent toute l'exécution (au lieu d'une seule phrase) */
const STOPPING_KINDS = new Set(['quota', 'auth', 'voice', 'response']);

/** Erreurs passagères du fournisseur (débit, serveur, réseau) : un nouvel essai peut réussir */
const RETRIABLE_KINDS = new Set(['rate', 'server', 'network']);

/** Panne qui n'est pas celle d'une phrase (outil, disque, manifeste) : tout s'arrête */
export class FatalError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FatalError';
  }
}

const rank = (list, value) => {
  const index = list.indexOf(value);
  return index < 0 ? list.length : index;
};

/**
 * Phrases dans l'ordre de génération
 * @param {Array<{text: string, family: string, operator?: string|null}>} phrases
 */
export function generationOrder(phrases) {
  return [...phrases].sort(
    (x, y) =>
      rank(FAMILY_ORDER, x.family) - rank(FAMILY_ORDER, y.family) ||
      rank(OPERATOR_ORDER, x.operator) - rank(OPERATOR_ORDER, y.operator) ||
      x.text.localeCompare(y.text)
  );
}

/**
 * Voix d'une langue dans voices.json
 * @param {string} lang
 * @param {string} [voicesPath]
 */
export function loadVoice(lang, voicesPath = VOICES_PATH) {
  const voices = JSON.parse(fs.readFileSync(voicesPath, 'utf8'));
  const voice = voices[lang];
  if (!voice)
    throw new Error(`Aucune voix pour « ${lang} » dans ${path.relative(ROOT, voicesPath)}`);
  return { ...voice, lang };
}

/**
 * Voix d'une langue dans une version donnée : celle de voices.json si c'est la sienne (ou
 * sans version), sinon une autre voix publiée de la langue (alternatives.json)
 * @param {string} lang
 * @param {string} [version]
 * @param {{voicesPath?: string, alternativesPath?: string}} [paths]
 */
export function loadVoiceVersion(
  lang,
  version,
  { voicesPath = VOICES_PATH, alternativesPath = ALTERNATIVES_PATH } = {}
) {
  const main = loadVoice(lang, voicesPath);
  if (!version || version === main.version) return main;
  const others = fs.existsSync(alternativesPath)
    ? (JSON.parse(fs.readFileSync(alternativesPath, 'utf8'))[lang] ?? [])
    : [];
  const voice = others.find(other => other.version === version);
  if (!voice) {
    throw new Error(
      `Aucune voix « ${version} » pour « ${lang} » dans ${path.relative(ROOT, voicesPath)} ` +
        `ni ${path.relative(ROOT, alternativesPath)}`
    );
  }
  return { ...voice, lang };
}

const charCount = text => [...text].length;

/** Contrôle d'un clip traité : son entrée de manifeste, ou une erreur */
async function inspectWith(probeAudio, file) {
  const info = await probeAudio(file);
  const problem = clipProblem(info);
  if (problem) throw new ClipContentError(problem);
  const data = await fsp.readFile(file);
  return {
    duration: Math.round(info.duration * 1000) / 1000,
    bytes: data.length,
    sha256: sha256(data),
  };
}

/**
 * Attente avant un nouvel essai, ou null s'il n'y en a pas : arrêt demandé, erreur qu'un
 * nouvel essai ne corrigerait pas, ou essais épuisés
 */
function retryDelay(error, attempt, { delays, signal }) {
  const retriable = error instanceof ProviderError && RETRIABLE_KINDS.has(error.kind);
  if (signal?.aborted || !retriable || attempt >= delays.length) return null;
  // Un délai annoncé démesuré arrête l'exécution : au-delà de la borne de setTimeout, il
  // deviendrait un nouvel essai immédiat, et le fournisseur ne répondrait pas mieux
  if ((error.retryAfterMs ?? 0) > MAX_RETRY_AFTER_MS) return null;
  return Math.max(error.retryAfterMs ?? 0, delays[attempt]);
}

/** Plus long délai annoncé (retry-after) que l'on attend avant un nouvel essai : 10 minutes */
export const MAX_RETRY_AFTER_MS = 10 * 60 * 1000;

/**
 * Tâche relancée après une erreur passagère du fournisseur (débit, serveur, réseau)
 * @param {() => Promise<any>} task
 * @param {{delays: number[], signal?: AbortSignal, sleep: (ms: number) => Promise<void>}} options
 */
export async function withRetries(task, options) {
  return tryFrom(0, task, options);
}

/** Essai numéro `attempt` ; après une erreur passagère, attente puis essai suivant */
async function tryFrom(attempt, task, options) {
  try {
    return await task();
  } catch (error) {
    const delay = retryDelay(error, attempt, options);
    if (delay === null) throw error;
    await options.sleep(delay);
  }
  return tryFrom(attempt + 1, task, options);
}

/**
 * Écarte les clips à refaire (liste d'empreintes) avant la réconciliation. Chaque clip écarté
 * est mis de côté (ecoute/avant/) pour la comparaison avant/après de la page d'écoute.
 */
async function forgetKeys(paths, manifest, keys) {
  await inSequence(keys, async key => {
    delete manifest.clips[key];
    await keepReplaced(paths, key);
    const raws = fs.existsSync(paths.rawDir) ? fs.readdirSync(paths.rawDir) : [];
    const keyRaws = raws.filter(n => n.startsWith(`${key}-`));
    await inSequence(keyRaws, name => fsp.rm(path.join(paths.rawDir, name), { force: true }));
  });
}

function createState(options) {
  return {
    stop: null,
    chars: 0,
    reserved: 0,
    requests: 0,
    generated: 0,
    reprocessed: 0,
    failed: [],
    sinceSave: 0,
    saving: Promise.resolve(),
    credits: 0,
    reservedCredits: 0,
    // Crédits par caractère : 1 tant qu'aucun coût réel n'est connu (estimation prudente)
    ratio: 1,
    // Le fournisseur dit-il le coût de ses appels ? Sinon (Mistral) on ne parle que de
    // caractères
    costSeen: false,
    maxChars: options.maxChars ?? Infinity,
    maxCredits: options.maxCredits ?? Infinity,
    limit: options.limit ?? Infinity,
  };
}

/**
 * Réserve le budget d'un appel (caractères, et crédits estimés au coût moyen observé) ;
 * null (et arrêt) si la phrase n'y tient plus. On s'arrête à la première phrase qui
 * dépasse, pour respecter l'ordre de génération.
 * @returns {{chars: number, credits: number}|null}
 */
function reserve(state, chars) {
  if (state.requests >= state.limit) {
    state.stop ??= 'limit';
    return null;
  }
  const credits = chars * state.ratio;
  const overChars = state.chars + state.reserved + chars > state.maxChars;
  const overCredits = state.credits + state.reservedCredits + credits > state.maxCredits;
  if (overChars || overCredits) {
    state.stop ??= 'budget';
    return null;
  }
  state.requests++;
  state.reserved += chars;
  state.reservedCredits += credits;
  return { chars, credits };
}

function release(state, reservation) {
  state.reserved -= reservation.chars;
  state.reservedCredits -= reservation.credits;
}

/**
 * Compte un appel payé : caractères envoyés et crédits réels (estimés s'ils manquent). Un coût
 * nul ou négatif compte comme absent : il ramènerait le coût moyen à zéro ou au-dessous, et
 * plus aucune phrase ne dépasserait le budget en crédits.
 */
function account(state, chars, cost) {
  const known = Number.isFinite(cost) && cost > 0 ? cost : null;
  state.chars += chars;
  state.credits += known ?? chars * state.ratio;
  if (known === null) return;
  state.costSeen = true;
  state.ratio = state.credits / state.chars;
}

/**
 * Appel payé : compté, puis inscrit au registre aussitôt (le total payé doit survivre à un
 * arrêt brutal, avant que le journal des exécutions ne soit écrit). uncertain : appel peut-être
 * facturé, sans audio (maybeBilled), inscrit par prudence.
 */
async function recordPaid(ctx, key, chars, cost, uncertain) {
  account(ctx.state, chars, cost);
  try {
    const at = ctx.options.now().toISOString();
    await recordBilled(ctx.paths, { key, chars, cost, at, ...(uncertain && { uncertain }) });
  } catch (error) {
    throw new FatalError(`Registre des caractères payés impossible à écrire : ${error.message}`);
  }
}

/** Arrête l'exécution : la première cause et le premier message sont gardés */
function stopRun(state, reason, message) {
  state.stop ??= reason;
  state.stopMessage ??= message;
}

/** Écrit le brut payé ; un échec ici est une panne (disque), pas celle d'une phrase */
async function writeRaw(raw, audio) {
  try {
    await writeFileAtomic(raw, audio);
  } catch (error) {
    throw new FatalError(`Écriture du brut impossible : ${error.message}`);
  }
}

/**
 * Demande la synthèse d'une phrase, dans la limite du budget, et écrit son brut. Rend
 * l'identifiant et le coût de l'appel, ou null si le budget ne permet plus l'appel.
 * @returns {Promise<{requestId: string|null, cost: number|null}|null>}
 */
async function synthesizeRaw(key, said, raw, ctx) {
  const { voice, provider, state, options } = ctx;
  const reservation = reserve(state, charCount(said));
  if (!reservation) return null;
  // Chaque essai qui a pu être facturé sans rendre d'audio (réseau coupé, arrêt demandé en
  // cours d'appel) s'inscrit au registre avant le suivant ; arrêté avant l'envoi, rien ne part
  const attempt = async () => {
    options.signal?.throwIfAborted();
    try {
      return await provider.synthesize({ text: said, voice, signal: options.signal });
    } catch (error) {
      const uncertain = maybeBilled(error, options.signal);
      if (uncertain) await recordPaid(ctx, key, reservation.chars, null, uncertain);
      throw error;
    }
  };
  try {
    const { audio, requestId, cost } = await withRetries(attempt, options);
    // Payé dès la réponse : compté même si l'écriture échoue ensuite
    await recordPaid(ctx, key, reservation.chars, cost ?? null);
    await writeRaw(raw, audio);
    return { requestId, cost };
  } catch (error) {
    // Réponse payée mais inutilisable : payée quand même, donc comptée
    if (error instanceof ProviderError && error.kind === 'response') {
      await recordPaid(ctx, key, reservation.chars, null);
    }
    throw error;
  } finally {
    release(state, reservation);
  }
}

/** Traite le brut en clip, le contrôle, puis le range sous son nom final avec son entrée */
async function finishClip({ phrase, said, raw, requestId, cost }, ctx) {
  const { voice, paths, manifest, options } = ctx;
  const target = clipFile(paths, phrase.key);
  const part = `${target}${PART}`;
  try {
    await fsp.mkdir(paths.clipDir, { recursive: true });
    await options.processAudio(raw, part, voice.encoding);
    const entry = await inspectWith(options.probeAudio, part);
    await fsp.rename(part, target);
    manifest.clips[phrase.key] = {
      text: phrase.text,
      said,
      ...entry,
      requestId,
      cost,
      at: options.now().toISOString(),
    };
  } catch (error) {
    await fsp.rm(part, { force: true });
    // Seul un contenu jugé mauvais (muet, illisible, hors bornes) rend le brut inutile ; une
    // panne d'outil (ffmpeg absent, interruption) garde le brut payé et arrête tout
    if (error instanceof ClipContentError) {
      await fsp.rm(raw, { force: true });
      throw error;
    }
    throw new FatalError(`Traitement impossible, brut gardé : ${error.message}`);
  }
}

/**
 * Génère (ou retraite) le clip d'une phrase. Rend false si la phrase n'a pas été tentée
 * (budget atteint).
 */
async function produceClip(phrase, ctx) {
  const said = voiceSaidText(ctx.voice, phrase.text, ctx.lang);
  const raw = rawFile(ctx.paths, phrase.key, said);
  const fresh = !fs.existsSync(raw);
  // Un brut déjà payé est retraité sans nouvel appel
  const call = fresh
    ? await synthesizeRaw(phrase.key, said, raw, ctx)
    : { requestId: null, cost: null };
  if (!call) return false;
  await finishClip({ phrase, said, raw, ...call }, ctx);
  if (fresh) ctx.state.generated++;
  else ctx.state.reprocessed++;
  return true;
}

/** Cause d'arrêt de toute l'exécution, ou null si l'erreur ne touche que sa phrase */
function stoppingReason(error) {
  if (error instanceof FatalError) return 'fatal';
  if (error instanceof ProviderError && STOPPING_KINDS.has(error.kind)) return error.kind;
  return null;
}

function recordFailure(state, phrase, error) {
  const reason = stoppingReason(error);
  if (reason) {
    stopRun(state, reason, error.message);
    return;
  }
  state.failed.push({ key: phrase.key, text: phrase.text, error: error.message });
  if (state.failed.length >= MAX_FAILURES) state.stop ??= 'failures';
}

function scheduleSave(ctx, force = false) {
  const { state, paths, manifest } = ctx;
  state.sinceSave++;
  if (!force && state.sinceSave < 20) return state.saving;
  state.sinceSave = 0;
  state.saving = state.saving
    .then(() => writeManifest(paths, manifest))
    .catch(error => stopRun(state, 'fatal', `Manifeste impossible à écrire : ${error.message}`));
  return state.saving;
}

function reportProgress(ctx, total) {
  const { state, options } = ctx;
  const done = state.generated + state.reprocessed;
  if (done % 25 !== 0) return;
  const credits = state.costSeen ? `, ${Math.round(state.credits)} crédits` : '';
  const failed = state.failed.length ? `, ${state.failed.length} en échec` : '';
  options.log(`  ${done}/${total} clips, ${state.chars} caractères${credits}${failed}`);
}

/** L'arrêt a-t-il été demandé (signal) ? Si oui, il devient la cause d'arrêt */
function stopIfInterrupted({ state, options }) {
  if (!options.signal?.aborted) return false;
  state.stop ??= 'interrupted';
  return true;
}

/** Clip d'une phrase, échec compris ; false si le budget arrête la file */
async function workOn(phrase, total, ctx) {
  try {
    if (!(await produceClip(phrase, ctx))) return false;
    await scheduleSave(ctx);
    reportProgress(ctx, total);
  } catch (error) {
    if (!stopIfInterrupted(ctx)) recordFailure(ctx.state, phrase, error);
  }
  return true;
}

/** Travailleur de la génération : prend les phrases de la file une par une, jusqu'à un arrêt */
async function worker(queue, ctx) {
  if (ctx.state.stop || stopIfInterrupted(ctx)) return;
  const phrase = queue.shift();
  if (!phrase || !(await workOn(phrase, queue.total, ctx))) return;
  await worker(queue, ctx);
}

/**
 * Génère les clips manquants d'une langue.
 * @param {Object} options
 * @param {string} options.lang
 * @param {Array<{text: string, key: string, family: string, operator?: string|null}>} options.phrases
 * @param {Object} options.voice - Entrée de voices.json
 * @param {string} options.outDir - Dépôt privé des voix
 * @param {Object} [options.provider] - Fournisseur (inutile en dryRun)
 * @returns {Promise<Object>} bilan de l'exécution
 */
export async function runGeneration(options) {
  const opts = {
    concurrency: 4,
    dryRun: false,
    redo: [],
    delays: RETRY_DELAYS_MS,
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    processAudio: processClip,
    probeAudio: probeClip,
    now: () => new Date(),
    log: console.log,
    ...options,
  };
  const { lang, voice, outDir, dryRun } = opts;
  const paths = voicePaths(outDir, lang, voice);
  // Le verrou d'abord : le nettoyage ci-dessous effacerait les fichiers d'une autre exécution
  const lock = dryRun ? null : await acquireLock(paths, opts.lockOptions);
  try {
    return await generateLocked(opts, paths);
  } finally {
    await lock?.release();
  }
}

/**
 * Remet le dépôt en ordre avant la génération : bruts rangés sous un ancien nom, restes
 * d'une exécution interrompue, clips à refaire (--redo). Rend les restes trouvés.
 */
async function prepareStore(opts, paths, manifest) {
  const { lang, dryRun } = opts;
  if (!dryRun) {
    await migrateLegacyRaw(paths);
    if (opts.rawFrom) {
      await migrateLegacyRaw(paths, storePaths(opts.outDir, lang, opts.rawFrom).legacyRawDir);
    }
  }
  const leftovers = await cleanLeftovers(paths, { dryRun });
  if (!dryRun && opts.redo.length) {
    await forgetKeys(paths, manifest, opts.redo);
    // Aussitôt sur disque : un arrêt ensuite ne rendrait pas l'ancienne entrée au nouveau clip
    await writeManifest(paths, manifest);
  }
  return leftovers;
}

/** Bilan avant génération : ce qui est fait, ce qui reste, ce que la réconciliation a trouvé */
function plannedSummary({ lang, voice, phrases }, queue, leftovers, reconciled) {
  return {
    lang,
    version: voice.version,
    phrases: phrases.length,
    alreadyDone: phrases.length - queue.length,
    toDo: queue.length,
    toDoChars: queue.reduce(
      (sum, phrase) => sum + charCount(voiceSaidText(voice, phrase.text, lang)),
      0
    ),
    leftovers: leftovers.length,
    ...reconciled,
  };
}

/** Génère la file (plusieurs appels à la fois), puis écrit le manifeste une dernière fois */
async function generateQueue(queue, ctx) {
  if (queue.length) {
    const workers = Math.max(1, Math.min(ctx.options.concurrency, queue.length));
    await Promise.all(Array.from({ length: workers }, () => worker(queue, ctx)));
  }
  await scheduleSave(ctx, true);
}

/** Bilan de l'exécution : le bilan prévu, complété de ce qui a été fait et de la cause d'arrêt */
function finalSummary(summary, { state, manifest, options }) {
  return {
    ...summary,
    generated: state.generated,
    reprocessed: state.reprocessed,
    chars: state.chars,
    // Coût inconnu du fournisseur (Mistral) : pas de crédits inventés
    credits: state.costSeen ? Math.round(state.credits) : null,
    requests: state.requests,
    failed: state.failed,
    stop: state.stop,
    stopMessage: state.stopMessage ?? null,
    remaining: options.phrases.filter(phrase => !manifest.clips[phrase.key]).length,
  };
}

/** Textes dits propres à la voix : chaque phrase et chaque mot visés existent dans le corpus */
function assertOwnSaidTexts(voice, phrases) {
  const unknown = unknownOwnSaidTexts(voice, phrases);
  if (unknown.length) {
    throw new Error(
      `Texte dit propre à la voix pour une phrase absente du corpus : ${unknown.join(' | ')}`
    );
  }
  const words = unknownSaidWords(voice, phrases);
  if (words.length) {
    throw new Error(
      `Mot écrit autrement pour la voix, absent du corpus ou sans graphie : ${words.join(' | ')}`
    );
  }
}

async function generateLocked(opts, paths) {
  const { lang, voice, phrases } = opts;
  assertOwnSaidTexts(voice, phrases);
  const manifest = readManifest(paths, lang, voice);
  const leftovers = await prepareStore(opts, paths, manifest);
  const reconciled = await reconcile({
    paths,
    manifest,
    phrasesByKey: new Map(phrases.map(phrase => [phrase.key, phrase])),
    said: text => voiceSaidText(voice, text, lang),
    inspect: file => inspectWith(opts.probeAudio, file),
    dryRun: opts.dryRun,
  });

  const queue = generationOrder(phrases.filter(phrase => !manifest.clips[phrase.key]));
  queue.total = queue.length;
  const summary = plannedSummary(opts, queue, leftovers, reconciled);
  if (opts.dryRun) return { ...summary, dryRun: true, next: queue.slice(0, 20) };

  const state = createState(opts);
  const ctx = { lang, voice, paths, provider: opts.provider, state, manifest, options: opts };
  await generateQueue(queue, ctx);
  return finalSummary(summary, ctx);
}

/** Travailleur du retraitement : prend les clips de la file un par un, jusqu'à la vider */
async function reprocessQueue(queue, context) {
  const key = queue.shift();
  if (!key) return;
  await reprocessOne(key, context);
  await reprocessQueue(queue, context);
}

/** Refait le clip d'une empreinte depuis son brut ; le réécrit seulement s'il change */
async function reprocessOne(key, { opts, paths, manifest, voice, report }) {
  const entry = manifest.clips[key];
  const raw = rawFile(paths, key, entry.said);
  if (!fs.existsSync(raw)) {
    report.missingRaw.push(key);
    return;
  }
  report.checked++;
  const part = `${clipFile(paths, key)}${PART}`;
  try {
    await opts.processAudio(raw, part, voice.encoding);
    const fresh = await inspectWith(opts.probeAudio, part);
    if (fresh.sha256 === entry.sha256) {
      await fsp.rm(part, { force: true });
      return;
    }
    await fsp.rename(part, clipFile(paths, key));
    manifest.clips[key] = { ...entry, ...fresh, reprocessedAt: opts.now().toISOString() };
    report.changed++;
  } catch (error) {
    await fsp.rm(part, { force: true });
    if (!(error instanceof ClipContentError)) throw error;
    report.failed.push({ key, text: entry.text, error: error.message });
  }
}

/**
 * Refait les clips depuis leurs bruts, sans appel au fournisseur (traitement corrigé) :
 * seuls les clips dont le contenu change sont réécrits et leur entrée mise à jour. Pour des
 * clips pas encore publiés : un clip publié ne se réécrit jamais.
 * @param {Object} options - Comme runGeneration, plus keys (empreintes, toutes sinon)
 */
export async function reprocessClips(options) {
  const opts = {
    processAudio: processClip,
    probeAudio: probeClip,
    now: () => new Date(),
    ...options,
  };
  const { lang, voice, outDir } = opts;
  const paths = voicePaths(outDir, lang, voice);
  const lock = await acquireLock(paths, opts.lockOptions);
  try {
    const manifest = readManifest(paths, lang, voice);
    await migrateLegacyRaw(paths);
    await cleanLeftovers(paths);
    const keys = opts.keys?.length ? opts.keys : Object.keys(manifest.clips);
    const report = { checked: 0, changed: 0, missingRaw: [], failed: [] };
    const queue = keys.filter(key => manifest.clips[key]);
    const context = { opts, paths, manifest, voice, report };
    const workers = Array.from({ length: Math.max(1, opts.concurrency ?? 4) }, () =>
      reprocessQueue(queue, context)
    );
    await Promise.all(workers);
    await writeManifest(paths, manifest);
    return report;
  } finally {
    await lock.release();
  }
}

const CLI_OPTIONS = {
  '--dry-run': flagOption('dryRun'),
  '--reprocess': flagOption('reprocess'),
  '--lang': valueOption('lang'),
  '--version': valueOption('version'),
  '--out': pathOption('out'),
  '--redo': valueOption('redoFile'),
  '--keys': valueOption('keysFile'),
  '--raw-from': valueOption('rawFrom'),
  '--max-chars': integerOption('maxChars'),
  '--max-total-chars': integerOption('maxTotalChars'),
  '--limit': integerOption('limit'),
  '--concurrency': integerOption('concurrency', 1),
  '--reserve': integerOption('reserve'),
};

export function parseArgs(argv) {
  const args = parseOptions(argv, CLI_OPTIONS, {
    concurrency: 4,
    reserve: 0,
    out: DEFAULT_OUT,
    dryRun: false,
    reprocess: false,
  });
  if (!args.lang) throw new Error('--lang est requis (fr, en, es)');
  assertLangCode(args.lang);
  return args;
}

/**
 * Plafond de caractères de l'exécution : --max-chars, borné par ce qui reste du plafond
 * cumulé --max-total-chars une fois déduit ce qui a déjà été payé pour la version. Refuse de
 * partir si ce plafond cumulé est déjà atteint.
 * @param {{maxChars?: number, maxTotalChars?: number}} args
 * @param {number} billed - Caractères déjà payés (billedChars)
 * @returns {number|undefined} undefined : aucun plafond de caractères
 */
export function charCap({ maxChars, maxTotalChars }, billed) {
  if (maxTotalChars === undefined) return maxChars;
  const left = maxTotalChars - billed;
  if (left <= 0) {
    throw new Error(
      `Plafond cumulé atteint : ${billed} caractères déjà payés pour un plafond de ` +
        `${maxTotalChars} (--max-total-chars)`
    );
  }
  return Math.min(maxChars ?? Infinity, left);
}

/**
 * Crédits que l'exécution peut dépenser : les crédits restants moins la réserve. Crédits
 * illisibles (clé sans droit user_read, ou fournisseur sans solde comme Mistral) : départ
 * refusé sans plafond de caractères (--max-chars ou --max-total-chars).
 */
export async function creditBudget(args, provider, log) {
  const credits = await provider.credits();
  if (!credits) {
    if (args.maxChars === undefined) {
      throw new Error(
        'Crédits illisibles avec cette clé : donner --max-chars ou --max-total-chars pour ' +
          'plafonner la dépense'
      );
    }
    log(`Crédits : illisibles avec cette clé, plafond ${args.maxChars} caractères`);
    return Infinity;
  }
  const left = credits.limit - credits.used;
  log(`Crédits : ${credits.used} utilisés sur ${credits.limit}, ${left} restants`);
  return left - args.reserve;
}

const EXIT_CODES = {
  quota: 3,
  failures: 4,
  auth: 1,
  voice: 1,
  response: 1,
  fatal: 1,
  interrupted: 130,
};

/** Code de sortie d'un bilan : une phrase en échec ne passe jamais pour un succès */
export function exitCodeFor(summary) {
  return EXIT_CODES[summary.stop] ?? (summary.failed.length ? 4 : 0);
}

function logFailures(failed, log) {
  for (const failure of failed)
    log(`  échec ${failure.key} « ${failure.text} » : ${failure.error}`);
}

/** --reprocess : clips refaits depuis leurs bruts, sans appel */
async function mainReprocess(args, base) {
  await checkAudioTools();
  const report = await reprocessClips({
    ...base,
    keys: readKeyList(args.keysFile),
    concurrency: args.concurrency,
  });
  base.log(JSON.stringify({ ...report, missingRaw: report.missingRaw.length }, null, 2));
  logFailures(report.failed, base.log);
  return report.failed.length ? 4 : 0;
}

/** --dry-run : ce qui reste à générer, sans appel ni écriture */
async function mainDryRun(base) {
  const summary = await runGeneration({ ...base, dryRun: true });
  const billed = billedChars(storePaths(base.outDir, base.lang, base.voice.version));
  base.log(JSON.stringify({ ...summary, billedChars: billed }, null, 2));
  return 0;
}

/**
 * Fournisseur de la voix, après avoir vérifié que la voix est utilisable avec cette clé. La
 * clé est lue dans la variable propre au fournisseur (ELEVENLABS_API_KEY, MISTRAL_API_KEY,
 * GOOGLE_TTS_API_KEY).
 * @param {Object} voice - Entrée de voices.json
 * @param {Object} [env] - Variables d'environnement
 */
export async function openProvider(voice, env = process.env) {
  const entry = Object.hasOwn(PROVIDERS, voice.provider) ? PROVIDERS[voice.provider] : null;
  if (!entry) throw new Error(`Fournisseur inconnu : ${voice.provider}`);
  const provider = entry.create({
    apiKey: env[entry.keyVariable],
    baseUrl: checkedBaseUrl(env[entry.baseUrlVariable], entry.baseUrlVariable),
  });
  try {
    await provider.checkVoice(voice);
  } catch (error) {
    if (error.kind !== 'voice') throw error;
    throw new Error(`${error.message}\n${entry.voiceHelp(voice)}`);
  }
  return provider;
}

/** Signal d'arrêt levé par Ctrl+C ou SIGTERM : les appels en cours finissent, puis nettoyage */
function stopSignal(log) {
  const controller = new AbortController();
  const onSignal = () => {
    log('Arrêt demandé : fin des appels en cours, nettoyage…');
    controller.abort();
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  return controller.signal;
}

/** Génération payante : budget en crédits, appels, trace dans le journal des exécutions */
async function mainGenerate(args, base) {
  const { voice, log } = base;
  await checkAudioTools();
  const provider = await openProvider(voice);
  const billed = billedChars(storePaths(args.out, args.lang, voice.version));
  log(`Déjà payé pour ${voice.version} : ${billed} caractères`);
  const maxChars = charCap(args, billed);
  const maxCredits = await creditBudget({ ...args, maxChars }, provider, log);
  const signal = stopSignal(log);

  const startedAt = new Date();
  const summary = await runGeneration({
    ...base,
    provider,
    maxChars,
    maxCredits,
    limit: args.limit,
    concurrency: args.concurrency,
    signal,
  });
  const credits = await provider.credits().catch(() => null);
  // ledger : les appels de cette exécution sont au registre des caractères payés
  const record = {
    startedAt,
    endedAt: new Date(),
    ...summary,
    creditsAfter: credits,
    ledger: true,
  };
  const { runLogFile } = storePaths(args.out, args.lang, voice.version);
  await fsp.appendFile(runLogFile, `${JSON.stringify(record)}\n`);
  log(JSON.stringify({ ...summary, failed: summary.failed.length }, null, 2));
  logFailures(summary.failed, log);
  return exitCodeFor(summary);
}

async function main(argv) {
  const args = parseArgs(argv);
  const voice = loadVoiceVersion(args.lang, args.version);
  const phrases = buildCorpus(args.lang);
  const base = {
    lang: args.lang,
    voice,
    outDir: args.out,
    phrases,
    redo: readKeyList(args.redoFile),
    log: console.log,
    rawFrom: args.rawFrom,
  };
  if (args.reprocess) return mainReprocess(args, base);
  if (args.dryRun) return mainDryRun(base);
  return mainGenerate(args, base);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
