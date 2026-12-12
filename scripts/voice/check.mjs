#!/usr/bin/env node
// Contrôle des clips d'une langue dans le dépôt privé des voix, avant tout envoi :
// chaque phrase du corpus a son clip, le manifeste et les fichiers concordent, et (en
// option) chaque clip est un MP3 valide dont l'empreinte n'a pas bougé, et sa
// transcription Whisper redonne les nombres de la phrase.
//
// Usage :
//   node scripts/voice/check.mjs --lang fr [--out <dépôt des voix>] [--probe]
//     [--transcripts <fichier.jsonl>] [--flagged <fichier>] [--allow-missing] [--json]
//     [--version <version>]
//   --version     : une autre voix de la langue (alternatives.json)
//   --transcripts : sortie de whisper_transcribe.py ({ key, heard } par ligne)
//   --flagged     : écrit les empreintes à réécouter, une par ligne (pour generate --redo)
// Code de sortie 1 si une phrase manque (sauf --allow-missing) ou si le rangement est
// incohérent ; les transcriptions douteuses se réécoutent, elles n'échouent pas.

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inSequence } from '../lib/in-sequence.cjs';
import { buildCorpus } from './corpus.mjs';
import { voiceSaidText } from './said-text.mjs';
import { clipProblem, probeClip } from './audio-process.mjs';
import { flagOption, parseOptions, pathOption, valueOption } from './cli-options.mjs';
import { compareTranscript } from './transcript-compare.mjs';
import { clipFile, readManifest, sha256, storePaths } from './clip-store.mjs';
import { DEFAULT_OUT, loadVoiceVersion } from './generate.mjs';
import { hasJudgedLiteral } from './literal.mjs';

/**
 * Durée à réécouter, rapportée au débit de la voix elle-même : la médiane des secondes par
 * caractère dit de la version. Au-delà du double, des mots en trop ou de longues pauses ; en
 * deçà du tiers, un clip coupé. Une borne fixe ne vaut que pour une voix : calée sur Lucie
 * (0,2 s par caractère), elle signalait 404 clips sains de Jane, qui parle plus lentement,
 * et noyait ses vrais défauts (26/09/2026).
 */
export const DURATION_RATIO = { min: 1 / 3, max: 2 };

const charCount = text => [...text].length;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function missingReport(missing, lang, voice) {
  const byFamily = {};
  for (const phrase of missing) byFamily[phrase.family] = (byFamily[phrase.family] ?? 0) + 1;
  return {
    count: missing.length,
    chars: missing.reduce(
      (sum, phrase) => sum + charCount(voiceSaidText(voice, phrase.text, lang)),
      0
    ),
    byFamily,
  };
}

async function probeEntries(entries, paths, probe) {
  const invalid = [];
  const changed = [];
  await inSequence(entries, async ([key, entry]) => {
    const file = clipFile(paths, key);
    const problem = clipProblem(await probe(file).catch(() => ({ codec: '' })));
    if (problem) invalid.push({ key, text: entry.text, problem });
    if (sha256(await fsp.readFile(file)) !== entry.sha256) changed.push({ key, text: entry.text });
  });
  return { invalid, changed };
}

/** Clips dont la durée s'écarte du débit de la voix (voir DURATION_RATIO) */
export function durationOutliers(entries) {
  const measured = entries.map(([key, entry]) => ({
    key,
    text: entry.text,
    duration: entry.duration,
    perChar: entry.duration / Math.max(charCount(entry.said), 1),
  }));
  if (measured.length === 0) return [];
  const typical = median(measured.map(m => m.perChar));
  return measured.filter(
    ({ perChar }) =>
      perChar < typical * DURATION_RATIO.min || perChar > typical * DURATION_RATIO.max
  );
}

/**
 * Fichier des transcriptions Whisper d'une voix, dans le dossier courant (ignoré par git) : une
 * autre voix de la langue (version) a le sien, une transcription vaut pour un clip d'une voix
 * @param {string} lang
 * @param {string|null|undefined} version - Autre voix de la langue, sinon la voix par défaut
 * @param {string} [cwd]
 */
export function transcriptsFile(lang, version, cwd = process.cwd()) {
  const tag = version ? `${lang}-${version}` : lang;
  return path.join(cwd, `transcripts-${tag}.jsonl`);
}

/**
 * Transcription en vigueur de chaque clip du manifeste. Pour chaque clip, la dernière
 * transcription de son contenu actuel fait foi ; une ligne sans sha256, d'avant leur ajout,
 * vaut pour tout contenu. Un clip refait peut revenir à un contenu déjà transcrit : Google
 * redonne parfois, pour la même phrase, le même son à l'octet près, et Whisper ne le
 * retranscrit pas. Seul un clip dont aucune transcription ne porte le contenu actuel est
 * périmé. Les lignes d'une seconde écoute (« listen ») ne comptent pas ici : elles ne font que
 * confirmer un clip que la première écoute signale (voir transcriptReport).
 * @returns {{current: Map<string, Object>, seen: Set<string>}}
 */
export function currentTranscripts(transcripts, manifest) {
  const current = new Map();
  const seen = new Set();
  for (const line of transcripts) {
    const entry = manifest.clips[line.key];
    if (!entry || line.listen) continue;
    seen.add(line.key);
    if (!line.sha256 || line.sha256 === entry.sha256) current.set(line.key, line);
  }
  return { current, seen };
}

/**
 * Secondes écoutes du contenu actuel de chaque clip (lignes « listen » de voice:review)
 * @returns {Map<string, string[]>} Empreinte → ce que chaque écoute de plus a entendu
 */
function secondHearings(transcripts, manifest) {
  const again = new Map();
  for (const line of transcripts) {
    const entry = manifest.clips[line.key];
    if (!entry || !line.listen || line.sha256 !== entry.sha256) continue;
    again.set(line.key, [...(again.get(line.key) ?? []), line]);
  }
  return again;
}

/** Nom d'écoute de Cohere Transcribe 2 (cohere_transcribe.py, voice:review --cohere) */
export const COHERE_LISTEN = 'cohere';

/**
 * Une seconde écoute peut-elle confirmer un clip dans cette langue ? Celles de Whisper,
 * toujours : c'est le même modèle, réécouté autrement. Celle de Cohere, seulement là où la
 * lecture littérale est jugée (hasJudgedLiteral : ja, de, it). Cohere écrit le bon mot pour un
 * son déformé : sur 32 prises italiennes à la faute connue (« vonti », « vanti » pour
 * « venti »), sa transcription passait ce contrôle pour 27 (8/12/2026). Là où aucune lecture
 * littérale ne rattrape cela, il donne un avis et le clip reste à écouter.
 * @param {string} lang
 * @returns {(line: {listen: string}) => boolean}
 */
function confirmingListens(lang) {
  const cohereConfirms = hasJudgedLiteral(lang);
  return line => line.listen !== COHERE_LISTEN || cohereConfirms;
}

/**
 * Transcriptions comparées aux phrases (voir currentTranscripts). Un clip que la première
 * écoute signale est confirmé quand une seconde écoute de son contenu actuel entend la phrase :
 * Whisper ne se trompe pas deux fois de la même façon sur un clip juste, et il ne connaît
 * jamais la phrase attendue. Un clip confirmé n'est plus à réécouter.
 */
export function transcriptReport(transcripts, manifest, lang) {
  const { current, seen } = currentTranscripts(transcripts, manifest);
  const again = secondHearings(transcripts, manifest);
  const confirms = confirmingListens(lang);
  const flagged = [];
  let confirmed = 0;
  for (const [key, { heard }] of current) {
    const entry = manifest.clips[key];
    const result = compareTranscript(entry.text, heard, lang);
    if (!result.flagged) continue;
    const hearsRight = line => !compareTranscript(entry.text, line.heard, lang).flagged;
    const lines = again.get(key) ?? [];
    if (lines.filter(confirms).some(hearsRight)) {
      confirmed += 1;
      continue;
    }
    // Entendu juste par une écoute qui ne confirme pas ici : un avis, le clip reste signalé
    const advised = lines.some(hearsRight);
    const heardAgain = lines.map(line => line.heard);
    flagged.push({
      key,
      text: entry.text,
      said: entry.said,
      heard,
      heardAgain,
      advised,
      ...result,
    });
  }
  // Les clips qu'aucune écoute n'entend justes d'abord : ce sont eux qu'il faut écouter en premier
  flagged.sort((a, b) => Number(a.advised) - Number(b.advised));
  const advised = flagged.filter(flag => flag.advised).length;
  return { checked: current.size, stale: seen.size - current.size, flagged, confirmed, advised };
}

/**
 * Contrôle des clips d'une langue
 * @param {Object} options
 * @param {string} options.lang
 * @param {Array<{text: string, key: string, family: string}>} options.phrases
 * @param {Object} options.voice
 * @param {string} options.outDir
 * @param {Function} [options.probe] - ffprobe (contrôle des fichiers), sinon non fait
 * @param {Array<{key: string, heard: string}>} [options.transcripts]
 */
export async function checkClips({ lang, phrases, voice, outDir, probe, transcripts }) {
  const paths = storePaths(outDir, lang, voice.version);
  const manifest = readManifest(paths, lang, voice);
  const inCorpus = new Set(phrases.map(phrase => phrase.key));
  const entries = Object.entries(manifest.clips);
  const files = fs.existsSync(paths.clipDir)
    ? fs.readdirSync(paths.clipDir).filter(name => name.endsWith('.mp3'))
    : [];
  const fileKeys = new Set(files.map(name => name.slice(0, -'.mp3'.length)));

  const report = {
    lang,
    version: voice.version,
    phrases: phrases.length,
    clips: entries.filter(([key]) => inCorpus.has(key) && fileKeys.has(key)).length,
    missing: missingReport(
      phrases.filter(phrase => !manifest.clips[phrase.key]),
      lang,
      voice
    ),
    stale: entries
      .filter(
        ([key, entry]) => inCorpus.has(key) && entry.said !== voiceSaidText(voice, entry.text, lang)
      )
      .map(([key, entry]) => ({ key, text: entry.text })),
    entriesWithoutFile: entries.filter(([key]) => !fileKeys.has(key)).map(([key]) => key),
    filesWithoutEntry: [...fileKeys].filter(key => !manifest.clips[key]),
    orphans: entries
      .filter(([key]) => !inCorpus.has(key))
      .map(([key, e]) => ({ key, text: e.text })),
    durationOutliers: durationOutliers(entries),
  };
  if (probe) {
    const present = entries.filter(([key]) => fileKeys.has(key));
    Object.assign(report, await probeEntries(present, paths, probe));
  }
  if (transcripts) report.transcripts = transcriptReport(transcripts, manifest, lang);
  return report;
}

/** Listes du bilan dont un seul élément rend le rangement incohérent */
const INCONSISTENCIES = ['stale', 'entriesWithoutFile', 'filesWithoutEntry'];
/** Les mêmes, établies seulement par --probe (absentes sinon) */
const PROBE_INCONSISTENCIES = ['invalid', 'changed'];

/** Le rangement est-il cohérent (hors phrases manquantes) ? */
export function isConsistent(report) {
  return (
    INCONSISTENCIES.every(field => report[field].length === 0) &&
    PROBE_INCONSISTENCIES.every(field => !report[field]?.length)
  );
}

const CLI_OPTIONS = {
  '--lang': valueOption('lang'),
  '--version': valueOption('version'),
  '--out': pathOption('out'),
  '--probe': flagOption('probe'),
  '--allow-missing': flagOption('allowMissing'),
  '--json': flagOption('json'),
  '--transcripts': valueOption('transcripts'),
  '--flagged': valueOption('flagged'),
};

function parseArgs(argv) {
  const args = parseOptions(argv, CLI_OPTIONS, {
    out: DEFAULT_OUT,
    probe: false,
    allowMissing: false,
    json: false,
  });
  if (!args.lang) throw new Error('--lang est requis');
  return args;
}

export function printSummary(report) {
  const lines = [
    `${report.lang} ${report.version} : ${report.clips}/${report.phrases} clips`,
    `  manquants : ${report.missing.count} (${report.missing.chars} caractères) ${JSON.stringify(report.missing.byFamily)}`,
    `  périmés : ${report.stale.length}, entrées sans fichier : ${report.entriesWithoutFile.length}, fichiers sans entrée : ${report.filesWithoutEntry.length}, hors corpus : ${report.orphans.length}`,
    `  durées à réécouter : ${report.durationOutliers.length}`,
  ];
  if (report.invalid) {
    lines.push(`  invalides : ${report.invalid.length}, modifiés : ${report.changed.length}`);
  }
  if (report.transcripts) {
    lines.push(
      `  Whisper : ${report.transcripts.checked} transcrits, ${report.transcripts.flagged.length} à réécouter` +
        (report.transcripts.confirmed
          ? `, ${report.transcripts.confirmed} confirmés à la seconde écoute`
          : '') +
        (report.transcripts.stale
          ? `, ${report.transcripts.stale} transcriptions périmées (relancer Whisper)`
          : '')
    );
  }
  console.log(lines.join('\n'));
}

/** Transcriptions Whisper d'un fichier JSONL, ou undefined sans fichier */
export function readTranscripts(file) {
  if (!file) return undefined;
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
}

/** Empreintes à réécouter (transcription douteuse, durée anormale), une par ligne */
export function writeFlagged(file, report) {
  const keys = [
    ...(report.transcripts?.flagged ?? []).map(f => f.key),
    ...report.durationOutliers.map(o => o.key),
  ];
  fs.writeFileSync(file, `${[...new Set(keys)].join('\n')}\n`);
}

/** 1 si le rangement est incohérent, ou si une phrase manque sans --allow-missing */
export function exitCode(report, allowMissing) {
  if (!isConsistent(report)) return 1;
  return report.missing.count > 0 && !allowMissing ? 1 : 0;
}

async function main(argv) {
  const args = parseArgs(argv);
  const transcripts = readTranscripts(args.transcripts);
  const report = await checkClips({
    lang: args.lang,
    phrases: buildCorpus(args.lang),
    voice: loadVoiceVersion(args.lang, args.version),
    outDir: args.out,
    probe: args.probe ? probeClip : undefined,
    transcripts,
  });
  if (args.json) console.log(JSON.stringify(report, null, 2));
  else printSummary(report);
  if (args.flagged) writeFlagged(args.flagged, report);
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
