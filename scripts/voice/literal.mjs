#!/usr/bin/env node
// Lecture littérale d'une voix : le second instrument de contrôle des clips, à côté de Whisper
// (review.mjs). Whisper comprend le sens et écrit le bon mot ; un modèle wav2vec2 CTC n'a pas
// de dictionnaire et écrit lettre à lettre ce qui est prononcé. Trois étapes :
// - le modèle de la langue (literal-models.json, commit fixé) écrit les clips nouveaux ou
//   changés (les autres sont déjà dans le fichier de travail), en deux lectures : le clip
//   tel quel, puis entre deux silences ;
// - le juge (literal-compare.mjs) compare chaque écriture au texte dit du clip : un clip
//   qu'une des lectures écrit juste est confirmé ;
// - les clips douteux sont affichés et leurs empreintes écrites, pour generate.mjs --redo.
// Une langue marquée « measureOnly » dans literal-models.json (le coréen : son modèle écrit mal
// des clips que Whisper entend justes) n'a que la mesure : répartition et clips les plus
// éloignés, jamais de fichier d'empreintes à refaire.
// Aucun appel payant, rien de publié, aucun clip modifié.
//
// Usage :
//   node scripts/voice/literal.mjs --lang ja [--out <dépôt des voix>] [--version <version>]
//     [--keys <liste>] [--python <interpréteur>] [--threshold <n>] [--show <n>]
//     [--skip-transcription]
//   --version   : une autre voix de la langue (alternatives.json) ; ses fichiers de travail
//                 portent la version
//   --keys      : seuls les clips de cette liste d'empreintes (un tour de refaits)
//   --python    : interpréteur du modèle (défaut : .venv-literal/bin/python du dossier courant)
//   --threshold : autre seuil d'écart que celui de la langue (0,2 s'écrit 0.2)
//   --show      : clips douteux affichés, les plus éloignés d'abord (défaut : 50 ; tous sont
//                 dans le fichier des empreintes)
//   --skip-transcription : aucune écriture de plus, celles du fichier servent telles quelles
// Fichiers du dossier courant (ignorés par git) : literal-<langue>.jsonl (écritures, avec le
// sha256 du clip, le modèle et le silence mis autour du clip), literal-<langue>.tsv (clips donnés au modèle) et
// a-refaire-<langue>.txt (une empreinte par ligne) ; « <langue>-<version> » avec --version.
// Code de sortie : 0 ; 1 si l'outil échoue (modèle absent ou en échec, clip resté sans lecture).

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { childEnv } from './child-env.mjs';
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
import { clipFile, readManifest, storePaths } from './clip-store.mjs';
import { DEFAULT_OUT, loadVoiceVersion } from './generate.mjs';
import { gapDistribution, judgeReadings, literalThreshold } from './literal-compare.mjs';
import { voiceSaidText } from './said-text.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'literal_transcribe.py');
const MODELS_PATH = path.join(HERE, 'literal-models.json');

/**
 * Lectures de chaque clip : secondes de silence mises avant et après lui. Le modèle écrit de
 * travers la première syllabe d'un clip qui démarre net (« み » pour « に ») ; entre deux
 * silences il l'écrit juste, mais allonge alors la dernière (« はちい » pour « はち »). Mesuré le
 * 8/12/2026 sur les 9 485 clips japonais : 29 clips sortent de la lecture sans silence, 27 de
 * l'autre, 14 des deux. Un clip ne sort donc que si toutes ses lectures le font sortir. Chaque
 * écriture porte son silence : changer cette liste périme celles qui n'en font plus partie.
 */
export const READINGS = Object.freeze([0, 0.5]);

/**
 * Un seuil d'écart bien écrit : « 0 » ou « 1 », suivi ou non d'un point et de chiffres, sans
 * dépasser 1 (« 0.2 », « 1.0 » ; ni « .5 », ni « 1. », ni « 00 », ni « 1.5 »)
 * @param {string} text
 * @returns {boolean}
 */
export function isThreshold(text) {
  const [whole, decimals, ...rest] = text.split('.');
  const wellFormed = rest.length === 0 && (decimals === undefined || /^\d+$/.test(decimals));
  return wellFormed && (whole === '0' || whole === '1') && Number(text) <= 1;
}

/** Option suivie d'un seuil d'écart, de 0 à 1 */
const thresholdOption = key => ({
  key,
  read: (value, option) => {
    if (!isThreshold(String(value ?? ''))) {
      throw new Error(`${option} attend un seuil de 0 à 1 (reçu : ${value ?? 'rien'})`);
    }
    return Number(value);
  },
});

/**
 * Fichiers de travail de la commande, dans le dossier courant : écritures du modèle, liste
 * des clips donnés au modèle, empreintes à refaire. parseArgs les nomme d'après la langue
 * (assertLangCode) et la version, que le registre des voix vérifie (loadVoiceVersion) avant
 * tout accès au disque.
 */
const workFiles = {
  /** Contenu du fichier, ou null s'il n'existe pas encore */
  read(file) {
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- fichier de travail du dossier courant, nommé par parseArgs : langue et version vérifiées (assertLangCode, registre des voix)
      return fs.readFileSync(file, 'utf8');
    } catch (error) {
      // Pas encore de fichier : aucune écriture. Toute autre erreur de lecture arrête la commande.
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  },
  write(file, text) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fichier de travail du dossier courant, nommé par parseArgs : langue et version vérifiées (assertLangCode, registre des voix)
    fs.writeFileSync(file, text);
  },
  /** Retire le fichier s'il existe */
  remove(file) {
    fs.rmSync(file, { force: true });
  },
};

const CLI_OPTIONS = {
  '--lang': valueOption('lang'),
  '--version': valueOption('version'),
  '--out': pathOption('out'),
  '--keys': pathOption('keys'),
  '--python': pathOption('python'),
  '--threshold': thresholdOption('threshold'),
  '--show': integerOption('show'),
  '--skip-transcription': flagOption('skipTranscription'),
};

/**
 * Options, et fichiers de travail rangés dans le dossier courant
 * @param {string[]} argv
 * @param {string} [cwd]
 */
export function parseArgs(argv, cwd = process.cwd()) {
  const args = parseOptions(argv, CLI_OPTIONS, {
    out: DEFAULT_OUT,
    show: 50,
    skipTranscription: false,
  });
  assertLangCode(args.lang);
  // Une autre voix a ses propres fichiers : une écriture vaut pour un clip d'une voix
  const tag = args.version ? `${args.lang}-${args.version}` : args.lang;
  args.python ??= path.join(cwd, '.venv-literal', 'bin', 'python');
  args.written = path.join(cwd, `literal-${tag}.jsonl`);
  args.list = path.join(cwd, `literal-${tag}.tsv`);
  args.redo = path.join(cwd, `a-refaire-${tag}.txt`);
  return args;
}

/**
 * Modèle littéral d'une langue : dépôt, commit et format des poids
 * @param {string} lang
 * @param {string} [modelsPath]
 * @returns {{repo: string, revision: string, weights: string, script: string, id: string,
 *   measureOnly?: boolean}} id : « dépôt@commit », écrit dans chaque ligne du fichier de
 *   travail ; measureOnly : modèle trop peu fiable dans cette langue pour dire quoi refaire
 */
export function literalModel(lang, modelsPath = MODELS_PATH) {
  const models = readModels(modelsPath);
  const model = models.get(lang);
  if (!model) {
    throw new Error(
      `Aucun modèle littéral pour « ${lang} » dans ${path.basename(modelsPath)} ` +
        `(${[...models.keys()].join(', ')})`
    );
  }
  return { ...model, id: `${model.repo}@${model.revision}` };
}

/** Table des modèles littéraux : langue → dépôt, commit, format des poids, mesure seulement */
function readModels(modelsPath) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- table des modèles du dépôt, rangée à côté de ce script (MODELS_PATH) ; le paramètre ne sert qu'aux tests, aucune option de la commande n'y mène
  return new Map(Object.entries(JSON.parse(fs.readFileSync(modelsPath, 'utf8'))));
}

/**
 * La lecture littérale est-elle jugée dans cette langue ? Oui si la langue a son modèle et
 * n'est pas en mesure seulement : la lecture littérale y passe alors sur tous les clips avant
 * publication, et rattrape ce qu'une écoute « à mots » laisse passer (un « vonti » écrit
 * « ventitré »).
 * @param {string} lang
 * @param {string} [modelsPath]
 * @returns {boolean}
 */
export function hasJudgedLiteral(lang, modelsPath = MODELS_PATH) {
  const model = readModels(modelsPath).get(lang);
  return model !== undefined && !model.measureOnly;
}

/**
 * Clips à lire : ceux de --keys, sinon tous ceux du manifeste. Une empreinte inconnue arrête
 * le script : elle viendrait d'une autre voix.
 * @param {Map<string, Object>} clips - Entrées du manifeste
 * @param {string} [keysFile]
 * @returns {string[]}
 */
export function wantedKeys(clips, keysFile) {
  if (!keysFile) return [...clips.keys()].sort((a, b) => a.localeCompare(b));
  const keys = [...new Set(readKeyList(keysFile))];
  const unknown = keys.find(key => !clips.has(key));
  if (unknown !== undefined) throw new Error(`Empreinte absente du manifeste : ${unknown}`);
  return keys;
}

/** Liste donnée au modèle : empreinte, sha256 du clip et fichier, un clip par ligne */
function writeClipList(file, keys, clips, paths) {
  const lines = keys.map(key => `${key}\t${clips.get(key).sha256}\t${clipFile(paths, key)}`);
  workFiles.write(file, `${lines.join('\n')}\n`);
}

/**
 * Lance le modèle sur les clips de la liste, pour une lecture. Sa sortie reste affichée.
 * @param {{python: string, list: string, written: string}} args
 * @param {{repo: string, revision: string, weights: string}} model
 * @param {number} padSeconds - Silence de cette lecture
 * @param {typeof spawnSync} [spawn]
 */
export function runModel({ python, list, written }, model, padSeconds, spawn = spawnSync) {
  if (!optionPathExists(python)) {
    throw new Error(
      `Interpréteur du modèle littéral introuvable : ${python}\n` +
        'Installer une fois : python3 -m venv .venv-literal && .venv-literal/bin/pip install ' +
        '--require-hashes --only-binary :all: -r scripts/voice/requirements-literal.txt\n' +
        '(ou --python <interpréteur>, ou --skip-transcription)'
    );
  }
  const { repo, revision, weights } = model;
  const reading = ['--repo', repo, '--revision', revision, '--weights', weights];
  const args = [SCRIPT, '--list', list, '--out', written, ...reading];
  args.push('--pad-seconds', String(padSeconds));
  // Environnement réduit : le modèle n'a pas à voir les clés que charge node --env-file
  const result = spawn(python, args, { stdio: 'inherit', env: childEnv() });
  if (result.error) throw new Error(`Le modèle n'a pas pu démarrer : ${result.error.message}`);
  if (result.status !== 0) throw new Error(`Le modèle a échoué (code ${result.status})`);
}

/**
 * Écritures en vigueur de chaque clip, une par lecture : pour chacune, la dernière faite par ce
 * modèle sur le contenu actuel du clip (sha256 du manifeste). Un clip refait, un autre commit
 * du modèle ou un silence qui n'est plus une lecture périment la ligne. Un clip auquel il
 * manque une lecture n'est pas rendu : il n'est pas jugé à moitié.
 * @param {string} file - Fichier de travail (JSONL), absent : aucune écriture
 * @param {Map<string, Object>} clips
 * @param {string} modelId
 * @param {readonly number[]} [readings]
 * @returns {Map<string, string[]>} Empreinte → écritures du modèle, dans l'ordre des lectures
 */
export function currentWritings(file, clips, modelId, readings = READINGS) {
  const byReading = new Map(readings.map(pad => [pad, new Map()]));
  const written = workFiles.read(file);
  if (written === null) return new Map();
  for (const line of written.split('\n').filter(Boolean)) {
    const { key, sha256, model, pad, heard } = JSON.parse(line);
    const current = model === modelId && clips.get(key)?.sha256 === sha256;
    if (current) byReading.get(pad)?.set(key, heard);
  }
  const complete = [...clips.keys()].filter(key =>
    readings.every(pad => byReading.get(pad).has(key))
  );
  return new Map(complete.map(key => [key, readings.map(pad => byReading.get(pad).get(key))]));
}

/**
 * Juge les clips qui ont toutes leurs lectures ; les plus éloignés d'abord
 * @param {string[]} keys
 * @param {Map<string, Object>} clips
 * @param {Map<string, string[]>} writings
 * @param {{lang: string, threshold?: number, saidOf: (text: string) => string}} options
 * @returns {{judged: Object[], unread: string[]}} unread : clips auxquels il manque une lecture
 */
export function judgeAll(keys, clips, writings, { lang, threshold, saidOf }) {
  const judged = keys
    .filter(key => writings.has(key))
    .map(key => {
      const { text, said } = clips.get(key);
      const verdict = judgeReadings({ text, said }, writings.get(key), lang, { threshold, saidOf });
      return { key, text, said, ...verdict };
    })
    .sort((a, b) => b.gap - a.gap || a.key.localeCompare(b.key));
  return { judged, unread: keys.filter(key => !writings.has(key)) };
}

const decimal = value => String(value).replace('.', ',');

/** Nom d'une lecture, d'après son silence */
const readingName = pad =>
  pad === 0 ? 'sans silence' : `entre deux silences de ${decimal(pad)} s`;

/** Répartition des écarts, sur une ligne ; chaque tranche comprend sa borne haute */
function distributionLine(judged) {
  return gapDistribution(judged.map(clip => clip.gap))
    .map(({ upTo, count }) =>
      Number.isFinite(upTo) ? `jusqu'à ${decimal(upTo)} : ${count}` : `au-delà : ${count}`
    )
    .join(' ; ');
}

/**
 * Un clip douteux : empreinte, écart et raisons de sa lecture la plus proche, puis phrase,
 * texte dit, cette lecture et les autres quand elles diffèrent
 */
function doubtLines({ key, gap, reasons, text, said, written, others }) {
  const lines = [`  ${key}  écart ${decimal(gap.toFixed(2))}  ${reasons.join(' ; ')}`];
  lines.push(`      phrase  : ${text}`);
  if (said !== text) lines.push(`      dit     : ${said}`);
  lines.push(`      entendu : ${written}`);
  const different = [...new Set(others)].filter(other => other !== written);
  return [...lines, ...different.map(other => `      ou bien : ${other}`)];
}

/**
 * Bilan affiché : répartition des écarts, puis clips douteux
 * @param {{judged: Object[], unread: string[]}} report
 * @param {{lang: string, threshold: number, show: number, redo: string, measureOnly?:
 *   boolean}} options
 * @returns {string[]}
 */
export function summaryLines(report, { lang, threshold, show, redo, measureOnly }) {
  const { judged, unread } = report;
  const doubtful = judged.filter(clip => clip.flagged);
  const title = measureOnly ? 'Plus éloignés (mesure seulement)' : 'Douteux';
  const lines = [
    `Lecture littérale (${lang}) : ${judged.length} clips jugés, seuil ${decimal(threshold)}`,
    `Lectures de chaque clip : ${READINGS.map(readingName).join(', ')}`,
    `Écarts : ${distributionLine(judged)}`,
  ];
  if (unread.length > 0) lines.push(`Sans toutes leurs lectures (non jugés) : ${unread.length}`);
  lines.push(`${title} : ${doubtful.length}`, ...doubtful.slice(0, show).flatMap(doubtLines));
  if (doubtful.length > show) lines.push(`  … et ${doubtful.length - show} autres (--show)`);
  lines.push(measureOnly ? unreliableLine(lang) : `À refaire : ${redo}`);
  return lines;
}

/** Ce que dit l'outil d'une langue où il ne fait que mesurer */
function unreliableLine(lang) {
  const name = new Intl.DisplayNames(['fr'], { type: 'language' }).of(lang);
  return `Lecture littérale non fiable en ${name} : rien à refaire d'après cet outil, voir Whisper`;
}

/**
 * Empreintes à refaire, une par ligne. Langue en mesure seulement : aucun fichier, et celui
 * d'un passage plus ancien est retiré, pour qu'il ne nourrisse jamais generate.mjs --redo.
 * @param {string} file
 * @param {Object[]} judged
 * @param {boolean} [measureOnly]
 */
export function writeRedoList(file, judged, measureOnly) {
  if (measureOnly) {
    workFiles.remove(file);
    return;
  }
  const doubtful = judged.filter(clip => clip.flagged).map(clip => clip.key);
  workFiles.write(file, doubtful.map(key => `${key}\n`).join(''));
}

/** Manifeste de la voix, clips en table ; absent, le dépôt des voix n'est pas le bon */
function loadClips(args, voice) {
  const paths = storePaths(args.out, args.lang, voice.version);
  if (!optionPathExists(paths.manifestFile)) {
    throw new Error(`Manifeste introuvable : ${paths.manifestFile} (dépôt des voix : --out)`);
  }
  const manifest = readManifest(paths, args.lang, voice);
  return { paths, clips: new Map(Object.entries(manifest.clips)) };
}

async function main(argv) {
  const args = parseArgs(argv);
  const model = literalModel(args.lang);
  const threshold = args.threshold ?? literalThreshold(args.lang);
  const voice = loadVoiceVersion(args.lang, args.version);
  const { paths, clips } = loadClips(args, voice);
  const keys = wantedKeys(clips, args.keys);
  if (!args.skipTranscription) {
    writeClipList(args.list, keys, clips, paths);
    for (const padSeconds of READINGS) runModel(args, model, padSeconds);
  }
  const writings = currentWritings(args.written, clips, model.id);
  const saidOf = text => voiceSaidText(voice, text, args.lang);
  const report = judgeAll(keys, clips, writings, { lang: args.lang, threshold, saidOf });
  writeRedoList(args.redo, report.judged, model.measureOnly);
  const shown = { ...args, threshold, measureOnly: model.measureOnly };
  console.log(summaryLines(report, shown).join('\n'));
  // Après un passage du modèle, un clip sans écriture est un échec de l'outil
  return !args.skipTranscription && report.unread.length > 0 ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
