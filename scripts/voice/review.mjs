#!/usr/bin/env node
// Contrôle d'une langue en une commande, après une génération ou des refaits. Trois étapes :
// - Whisper transcrit les clips nouveaux ou changés (les autres sont déjà dans le fichier) ;
// - dans les langues qui le demandent (secondListenings, transcript-compare.mjs), les clips
//   signalés sont réécoutés, entre deux silences puis avec le vocabulaire de la langue : un
//   clip que l'une de ces écoutes entend juste est confirmé ;
// - avec --cohere, les clips encore signalés sont donnés à un autre modèle de transcription
//   (Cohere Transcribe 2, cohere_transcribe.py) : il confirme de même ceux qu'il entend justes,
//   mais seulement dans une langue où la lecture littérale est jugée (ja, de, it) ; ailleurs
//   il donne un avis et ces clips restent à réécouter ;
// - le contrôle de voice:check juge le rangement et les transcriptions ;
// - la page d'écoute (voice:listen) montre ce qu'il faut écouter.
// Aucun appel payant, rien de publié.
//
// Usage :
//   node scripts/voice/review.mjs --lang en [--out <dépôt des voix>] [--compare <liste>]
//     [--skip-whisper] [--python <interpréteur>] [--transcripts <fichier.jsonl>]
//     [--sample <n>] [--allow-missing] [--version <version>] [--cohere <interpréteur>]
//   --version      : une autre voix de la langue (alternatives.json) ; ses fichiers de
//                    travail portent la version, pour ne pas se mêler à ceux de la voix par
//                    défaut
//   --python       : interpréteur de Whisper (défaut : .venv-whisper/bin/python du dossier
//                    courant)
//   --transcripts  : transcriptions lues et complétées (défaut : transcripts-<langue>.jsonl)
//   --skip-whisper : aucune transcription de plus, celles du fichier servent telles quelles
//   --cohere       : interpréteur Python de Cohere Transcribe 2 (venv à part, voir
//                    requirements-cohere.in) ; sans cette option, rien n'est lancé. Cette
//                    écoute confirme un clip que Whisper signale ; elle ne voit pas un son
//                    déformé, que garde la lecture littérale (literal.mjs)
//   --compare      : page avant/après des clips refaits de la liste, au lieu de la page d'écoute
// Fichiers du dossier courant (ignorés par git) : transcripts-<langue>.jsonl et
// a-reecouter-<langue>.txt, ou transcripts-<langue>-<version>.jsonl et
// a-reecouter-<langue>-<version>.txt avec --version. Page : <dépôt des voix>/ecoute/.
// Code de sortie : 0 ; 1 si Whisper ou Cohere échoue, si le rangement est incohérent ou si une
// phrase manque (sauf --allow-missing).

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildCorpus } from './corpus.mjs';
import {
  checkClips,
  exitCode,
  printSummary,
  readTranscripts,
  transcriptsFile,
  writeFlagged,
} from './check.mjs';
import { inSequence } from '../lib/in-sequence.cjs';
import { childEnv } from './child-env.mjs';
import { hasJudgedLiteral } from './literal.mjs';
import { secondListenings } from './transcript-compare.mjs';
import { readManifest, storePaths } from './clip-store.mjs';
import { DEFAULT_OUT, loadVoiceVersion } from './generate.mjs';
import { DEFAULT_SAMPLE, buildComparePage, buildListenPage, writePage } from './listen-page.mjs';
import {
  assertLangCode,
  flagOption,
  integerOption,
  optionPathExists,
  parseOptions,
  pathOption,
  readKeyList,
  valueOption,
} from './cli-options.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WHISPER_SCRIPT = path.join(HERE, 'whisper_transcribe.py');
const COHERE_SCRIPT = path.join(HERE, 'cohere_transcribe.py');

/** Langues que Cohere Transcribe 2 transcrit (LANGUAGES de cohere_transcribe.py) */
export const COHERE_LANGS = Object.freeze([
  'ar',
  'de',
  'el',
  'en',
  'es',
  'fr',
  'it',
  'ja',
  'ko',
  'nl',
  'pl',
  'pt',
  'vi',
  'zh',
]);

const CLI_OPTIONS = {
  '--lang': valueOption('lang'),
  '--version': valueOption('version'),
  '--out': pathOption('out'),
  '--compare': pathOption('compare'),
  '--python': pathOption('python'),
  '--transcripts': pathOption('transcripts'),
  '--sample': integerOption('sample'),
  '--skip-whisper': flagOption('skipWhisper'),
  '--cohere': pathOption('cohere'),
  '--allow-missing': flagOption('allowMissing'),
};

/**
 * Options, et fichiers de travail rangés dans le dossier courant
 * @param {string[]} argv
 * @param {string} [cwd]
 */
export function parseArgs(argv, cwd = process.cwd()) {
  const args = parseOptions(argv, CLI_OPTIONS, {
    out: DEFAULT_OUT,
    sample: DEFAULT_SAMPLE,
    skipWhisper: false,
    allowMissing: false,
  });
  assertLangCode(args.lang);
  // Une autre voix a ses propres fichiers : une transcription vaut pour un clip d'une voix
  const tag = args.version ? `${args.lang}-${args.version}` : args.lang;
  args.python ??= path.join(cwd, '.venv-whisper', 'bin', 'python');
  args.transcripts ??= transcriptsFile(args.lang, args.version, cwd);
  args.flagged = path.join(cwd, `a-reecouter-${tag}.txt`);
  args.againFile = path.join(cwd, `seconde-ecoute-${tag}.txt`);
  return args;
}

/**
 * Lance Whisper sur les clips de la version. Sa sortie reste affichée : plus de 10 minutes
 * pour 7 000 clips, même sur GPU.
 * @param {{python: string, lang: string, paths: Object, transcripts: string, again?: {keys:
 *   string, name: string, leadSilence: number, prompt?: string}}} options - again : une seconde
 *   écoute des clips d'une liste
 * @param {typeof spawnSync} [spawn]
 */
export function runWhisper({ python, lang, paths, transcripts, again }, spawn = spawnSync) {
  if (!fs.existsSync(python)) {
    throw new Error(
      `Interpréteur de Whisper introuvable : ${python}\n` +
        'Installer une fois : python3 -m venv .venv-whisper && .venv-whisper/bin/pip install ' +
        '--require-hashes --only-binary :all: -r scripts/voice/requirements-whisper.txt\n' +
        '(ou --python <interpréteur>, ou --skip-whisper)'
    );
  }
  const args = [WHISPER_SCRIPT, '--manifest', paths.manifestFile, '--clips', paths.clipDir];
  args.push('--lang', lang, '--out', transcripts);
  // Seconde écoute : seulement les clips de la liste, sous un nom qui la distingue de la première
  if (again) {
    const silence = ['--lead-silence', String(again.leadSilence)];
    const prompt = again.prompt ? ['--prompt', again.prompt] : [];
    args.push('--keys', again.keys, '--listen', again.name, ...silence, ...prompt);
  }
  // Environnement réduit : Whisper n'a pas à voir les clés que charge node --env-file
  const result = spawn(python, args, { stdio: 'inherit', env: childEnv() });
  if (result.error) throw new Error(`Whisper n'a pas pu démarrer : ${result.error.message}`);
  if (result.status !== 0) throw new Error(`Whisper a échoué (code ${result.status})`);
}

/** Page d'écoute, ou page avant/après avec --compare ; rend son chemin et son bilan */
async function writeReviewPage(args, context) {
  const page = args.compare
    ? buildComparePage({ ...context, keys: readKeyList(args.compare) })
    : buildListenPage({ ...context, sample: args.sample });
  return { file: await writePage(context.pageDir, page), summary: page.summary };
}

/**
 * Secondes écoutes de la langue (secondListenings), sur les seuls clips que Whisper signale
 * encore : chacune ajoute ses transcriptions, puis le contrôle est refait. Rien pour une langue
 * sans seconde écoute, ni quand plus rien n'est signalé.
 * @param {Object} args - Options de la commande (againFile : empreintes à réécouter)
 * @param {Object} paths - Rangement de la voix
 * @param {{transcripts: Object[]|undefined, report: Object}} state - Dernier contrôle
 * @param {() => Promise<{transcripts: Object[]|undefined, report: Object}>} check
 */
async function listenAgain(args, paths, state, check) {
  let current = state;
  await inSequence(secondListenings(args.lang), async listening => {
    const keys = flaggedKeys(current.report);
    if (keys.length === 0) return;
    writeAgainList(args.againFile, keys);
    console.log(`Seconde écoute (${listening.name}) : ${keys.length} clips signalés`);
    runWhisper({ ...args, paths, again: { ...listening, keys: args.againFile } });
    current = await check();
  });
  return current;
}

/** Empreintes des clips que la transcription signale encore */
const flaggedKeys = report => (report.transcripts?.flagged ?? []).map(flag => flag.key);

/** Liste des clips donnés à une seconde écoute, une empreinte par ligne */
function writeAgainList(file, keys) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fichier de travail du dossier courant, nommé par parseArgs : langue et version vérifiées (assertLangCode, registre des voix)
  fs.writeFileSync(file, `${keys.join('\n')}\n`);
}

/**
 * Lance Cohere Transcribe 2 sur les clips d'une liste : ses transcriptions s'ajoutent au
 * fichier, sous le nom d'écoute « cohere »
 * @param {{cohere: string, lang: string, paths: Object, transcripts: string, againFile: string}}
 *   options - cohere : interpréteur Python du modèle
 * @param {typeof spawnSync} [spawn]
 */
export function runCohere({ cohere, lang, paths, transcripts, againFile }, spawn = spawnSync) {
  if (!optionPathExists(cohere)) {
    throw new Error(
      `Interpréteur de Cohere introuvable : ${cohere}\n` +
        'Installer une fois : python3 -m venv .venv-cohere && .venv-cohere/bin/pip install ' +
        '-r scripts/voice/requirements-cohere.in'
    );
  }
  const args = [COHERE_SCRIPT, '--manifest', paths.manifestFile, '--clips', paths.clipDir];
  args.push('--lang', lang, '--out', transcripts, '--keys', againFile, '--listen', 'cohere');
  // Environnement réduit, comme pour Whisper
  const result = spawn(cohere, args, { stdio: 'inherit', env: childEnv() });
  if (result.error) throw new Error(`Cohere n'a pas pu démarrer : ${result.error.message}`);
  if (result.status !== 0) throw new Error(`Cohere a échoué (code ${result.status})`);
}

/**
 * Seconde écoute par un autre modèle (--cohere), après celles de Whisper : les clips que la
 * transcription signale encore lui sont donnés, puis le contrôle est refait. Un clip qu'il
 * entend juste est confirmé, comme pour les autres secondes écoutes ; ce que les deux modèles
 * signalent reste à réécouter. Rien sans l'option, ni dans une langue qu'il ne transcrit pas.
 * Il ne confirme que là où la lecture littérale est jugée (check.mjs, confirmingListens) :
 * ailleurs il donne un avis, et les clips qu'il entend justes restent à réécouter.
 * @param {Object} args - Options de la commande (cohere : interpréteur du modèle)
 * @param {Object} paths - Rangement de la voix
 * @param {{transcripts: Object[]|undefined, report: Object}} state - Dernier contrôle
 * @param {() => Promise<{transcripts: Object[]|undefined, report: Object}>} check
 */
async function listenWithCohere(args, paths, state, check) {
  if (!args.cohere) return state;
  if (!COHERE_LANGS.includes(args.lang)) {
    console.log(`Seconde écoute par Cohere : langue « ${args.lang} » non couverte, rien de lancé`);
    return state;
  }
  const keys = flaggedKeys(state.report);
  if (keys.length === 0) return state;
  writeAgainList(args.againFile, keys);
  runCohere({ ...args, paths });
  const after = await check();
  console.log(cohereSummary(args.lang, keys.length, after.report.transcripts));
  return after;
}

/**
 * Ce que la seconde écoute par Cohere a changé. Là où la lecture littérale est jugée, il lève
 * les alertes qu'il entend justes. Ailleurs il donne un avis : ces clips restent à réécouter.
 * @param {string} lang
 * @param {number} given - Clips signalés qui lui ont été donnés
 * @param {{flagged: Object[], advised: number}} transcripts - Contrôle refait après son écoute
 * @returns {string}
 */
function cohereSummary(lang, given, { flagged, advised }) {
  const head = `Seconde écoute par Cohere : ${given} clips signalés`;
  if (hasJudgedLiteral(lang)) {
    const lifted = given - flagged.length;
    return `${head}, ${lifted} levés, ${flagged.length} signalés par les deux`;
  }
  return (
    `${head}, ${advised} clips entendus justes par Cohere, laissés à l'écoute : pas de ` +
    `lecture littérale jugée dans cette langue ; ${flagged.length - advised} signalés par les deux`
  );
}

async function main(argv) {
  const args = parseArgs(argv);
  const voice = loadVoiceVersion(args.lang, args.version);
  const paths = storePaths(args.out, args.lang, voice.version);
  if (!fs.existsSync(paths.manifestFile)) {
    throw new Error(`Manifeste introuvable : ${paths.manifestFile} (dépôt des voix : --out)`);
  }
  if (!args.skipWhisper) runWhisper({ ...args, paths });
  const phrases = buildCorpus(args.lang);
  const check = async () => {
    const transcripts = fs.existsSync(args.transcripts)
      ? readTranscripts(args.transcripts)
      : undefined;
    const checked = { lang: args.lang, phrases, voice, outDir: args.out, transcripts };
    return { transcripts, report: await checkClips(checked) };
  };
  let { transcripts, report } = await check();
  if (!args.skipWhisper) {
    ({ transcripts, report } = await listenAgain(args, paths, { transcripts, report }, check));
  }
  ({ transcripts, report } = await listenWithCohere(args, paths, { transcripts, report }, check));
  printSummary(report);
  writeFlagged(args.flagged, report);
  const context = {
    lang: args.lang,
    voice,
    manifest: readManifest(paths, args.lang, voice),
    transcripts: transcripts ?? [],
    paths,
    pageDir: path.join(args.out, 'ecoute'),
  };
  const { file, summary } = await writeReviewPage(args, context);
  console.log(`${summary}\nÀ réécouter : ${args.flagged}\n${pathToFileURL(file).href}`);
  return exitCode(report, args.allowMissing);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
