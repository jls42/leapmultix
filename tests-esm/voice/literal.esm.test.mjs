/**
 * @jest-environment node
 */
/* eslint-env jest, node */
/**
 * Lecture littérale d'une voix (scripts/voice/literal.mjs) : le modèle (ici un faux
 * interpréteur) écrit chaque clip en deux lectures, tel quel puis entre deux silences ; le juge
 * les compare au texte dit ; un clip qu'une lecture écrit juste est confirmé, les autres sont
 * affichés et leurs empreintes écrites pour generate.mjs --redo. Fichiers de travail, reprise,
 * codes de sortie, et refus clairs quand le modèle manque ou échoue.
 */
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { voiceKey } from '../../js/core/spoken-text.js';
import { optionPathExists, readKeyList } from '../../scripts/voice/cli-options.mjs';
import { loadVoice } from '../../scripts/voice/generate.mjs';
import {
  READINGS,
  currentWritings,
  hasJudgedLiteral,
  isThreshold,
  literalModel,
  parseArgs,
  wantedKeys,
} from '../../scripts/voice/literal.mjs';
import { newManifest, sha256, storePaths, writeManifest } from '../../scripts/voice/clip-store.mjs';
import { voiceSaidText } from '../../scripts/voice/said-text.mjs';

const SCRIPT = path.resolve('scripts/voice/literal.mjs');
const VOICE = loadVoice('ja');
const MODEL = literalModel('ja');

/** Phrases du jeu et ce que le faux modèle en écrit : [sans silence, entre deux silences] */
const RIGHT = '7 わる 7 は？';
const WRONG = '11 ひく 1 は 10';
const SHIFTED = '17 ひく 12 は 7';
const ATTACK = '2 たす 4 は 5';
const KOREAN = '멋져요!';
const HEARD = new Map([
  // Juste, avec un bruit connu du modèle (« は » écrit « わ »)
  [RIGHT, ['ななわる なな わ', 'ななわる なな わ']],
  // « 11 » dit à l'anglaise : l'écart passe le seuil dans les deux lectures
  [WRONG, ['いれぶん ひく いち は じゅう', 'いれぶん ひく いち は じゅう']],
  // « 8 » dit pour « 7 » : l'écart reste sous le seuil, le nombre voisin est plus proche ;
  // entre deux silences, le modèle allonge la dernière syllabe (relevé le 8/12/2026)
  [SHIFTED, ['じゅうなな ひく じゅうに は はち', 'じゅうなな ひく じゅうに は はちい']],
  // Première syllabe écrite de travers sans silence, juste avec (relevé le 8/12/2026)
  [ATTACK, ['みたす よん は こ', 'にたす よん は こ']],
  // Coréen : ce que le modèle écrit d'un clip que Whisper entend juste (relevé le 8/12/2026)
  [KOREAN, ['맞자', '맞자']],
]);

/**
 * Faux modèle : lit la liste des clips, écrit chaque clip d'après son fichier (« mp3 <phrase> »)
 * et le silence demandé, sauf ceux déjà écrits avec ce silence ; ajoute ses arguments, le nom de
 * ses variables d'environnement et les clips lus à runs.json (un passage par lecture) ; sort avec
 * le code écrit dans exit-code, à côté de lui, s'il existe ; entre deux silences, ne lit pas les
 * clips nommés dans skip.json
 */
const FAKE_MODEL = `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const beside = name => path.join(__dirname, name);
const runs = fs.existsSync(beside('runs.json')) ? JSON.parse(fs.readFileSync(beside('runs.json'), 'utf8')) : [];
const run = { args, env: Object.keys(process.env), read: [] };
const save = () => fs.writeFileSync(beside('runs.json'), JSON.stringify([...runs, run]));
save();
if (fs.existsSync(beside('exit-code'))) process.exit(Number(fs.readFileSync(beside('exit-code'), 'utf8')));
const value = flag => args[args.indexOf(flag) + 1];
const heard = new Map(${JSON.stringify([...HEARD])});
const pad = Number(value('--pad-seconds'));
const skipped = pad > 0 && fs.existsSync(beside('skip.json')) ? JSON.parse(fs.readFileSync(beside('skip.json'), 'utf8')) : [];
const model = value('--repo') + '@' + value('--revision');
const out = value('--out');
const done = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\\n').filter(Boolean).map(line => JSON.parse(line)) : [];
for (const line of fs.readFileSync(value('--list'), 'utf8').split('\\n').filter(Boolean)) {
  const [key, sha256, file] = line.split('\\t');
  if (skipped.includes(key) || done.some(d => d.key === key && d.sha256 === sha256 && d.pad === pad)) continue;
  const text = fs.readFileSync(file, 'utf8').replace(/^mp3 /, '').trim();
  const written = heard.get(text)[pad > 0 ? 1 : 0];
  fs.appendFileSync(out, JSON.stringify({ key, sha256, model, pad, heard: written }) + '\\n');
  run.read.push(key);
}
save();
`;

let work;
let outDir;
let paths;
let fake;

/** Un clip du dépôt des voix : son fichier (son contenu tient lieu de son) et son entrée */
async function addClip(text, data = `mp3 ${text}`) {
  await fsp.writeFile(path.join(paths.clipDir, `${voiceKey(text)}.mp3`), data);
  const said = voiceSaidText(VOICE, text, 'ja');
  return [voiceKey(text), { text, said, duration: 1.2, bytes: data.length, sha256: sha256(data) }];
}

async function writeClips(...texts) {
  const manifest = newManifest('ja', VOICE);
  manifest.clips = Object.fromEntries(await Promise.all(texts.map(text => addClip(text))));
  await writeManifest(paths, manifest);
}

const run = (args = [], env = {}) =>
  spawnSync(process.execPath, [SCRIPT, '--lang', 'ja', '--out', outDir, ...args], {
    cwd: work,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
const beside = name => path.join(work, name);
/** Passages du faux modèle, dans l'ordre : un par lecture */
const modelRuns = () =>
  fs.existsSync(beside('runs.json'))
    ? JSON.parse(fs.readFileSync(beside('runs.json'), 'utf8'))
    : [];
const ALL_KEYS = [RIGHT, WRONG, SHIFTED, ATTACK]
  .map(voiceKey)
  .toSorted((a, b) => a.localeCompare(b));

beforeEach(async () => {
  work = await fsp.mkdtemp(path.join(os.tmpdir(), 'voice-literal-work-'));
  outDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'voice-literal-store-'));
  paths = storePaths(outDir, 'ja', VOICE.version);
  await fsp.mkdir(paths.clipDir, { recursive: true });
  await writeClips(RIGHT, WRONG, SHIFTED, ATTACK);
  fake = beside('fake-python.cjs');
  fs.writeFileSync(fake, FAKE_MODEL, { mode: 0o755 });
});

afterEach(async () => {
  await fsp.rm(work, { recursive: true, force: true });
  await fsp.rm(outDir, { recursive: true, force: true });
});

describe('lecture littérale d’une voix', () => {
  test('modèle puis juge : les clips douteux sont affichés et listés, le clip juste ne l’est pas', () => {
    const result = run(['--python', fake]);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Lecture littérale (ja) : 4 clips jugés, seuil 0,2');
    expect(result.stdout).toContain('Douteux : 2');
    // Empreintes à refaire, la plus éloignée d'abord, lisibles par generate.mjs --redo
    expect(readKeyList(beside('a-refaire-ja.txt'))).toEqual([voiceKey(WRONG), voiceKey(SHIFTED)]);
    expect(result.stdout).toContain(`À refaire : ${beside('a-refaire-ja.txt')}`);
    expect(result.stdout).not.toContain(voiceKey(RIGHT));
  });

  test('deux lectures par clip, tel quel puis entre deux silences ; l’une juste, le clip est confirmé', () => {
    const result = run(['--python', fake]);
    expect(READINGS).toEqual([0, 0.5]);
    expect(modelRuns().map(({ args }) => args.at(-1))).toEqual(['0', '0.5']);
    expect(result.stdout).toContain(
      'Lectures de chaque clip : sans silence, entre deux silences de 0,5 s'
    );
    // « 2 たす 4 は 5 » : « みたす » sans silence (écart 0,29, au-delà du seuil), « にたす » entre
    // deux silences (0,14) : il ne sort pas, et compte pour sa lecture la plus proche
    expect(result.stdout).not.toContain(voiceKey(ATTACK));
    expect(result.stdout).toContain("jusqu'à 0,15 : 1");
  });

  test('chaque clip douteux dit sa phrase, ce que le modèle a écrit, son écart et sa raison', () => {
    const { stdout } = run(['--python', fake]);
    expect(stdout).toContain(`${voiceKey(WRONG)}  écart 0,36  écart 0,36 au-delà de 0,20`);
    expect(stdout).toContain(`phrase  : ${WRONG}`);
    expect(stdout).toContain('entendu : いれぶん ひく いち は じゅう');
    expect(stdout).toContain(
      `${voiceKey(SHIFTED)}  écart 0,17  « 8 » plus proche de ce qui est entendu que « 7 »`
    );
    // La lecture la plus proche, puis l'autre quand elle diffère ; jamais deux fois la même
    expect(stdout).toContain(
      '      entendu : じゅうなな ひく じゅうに は はち\n      ou bien : じゅうなな ひく じゅうに は はちい'
    );
    expect(stdout.match(/ou bien/g)).toHaveLength(1);
    expect(stdout).toContain(
      "Écarts : jusqu'à 0,05 : 1 ; jusqu'à 0,1 : 0 ; jusqu'à 0,15 : 1 ; jusqu'à 0,2 : 1 ; " +
        "jusqu'à 0,3 : 0 ; jusqu'à 0,5 : 1 ; au-delà : 0"
    );
  });

  test('le texte dit est affiché quand il diffère de la phrase', async () => {
    // « 3こ » se dit « さんこ » : le clip porte les deux
    const counted = 'りんごが3こあるよ。';
    await writeClips(counted);
    const line = pad =>
      JSON.stringify({
        key: voiceKey(counted),
        sha256: sha256(`mp3 ${counted}`),
        model: MODEL.id,
        pad,
        heard: 'ばなな',
      });
    fs.writeFileSync(beside('literal-ja.jsonl'), `${READINGS.map(line).join('\n')}\n`);
    const { stdout } = run(['--skip-transcription']);
    expect(stdout).toContain(`phrase  : ${counted}`);
    // « ばなな » pour toute la phrase : au-delà de la dernière borne de la répartition
    expect(stdout).toContain("jusqu'à 0,5 : 0 ; au-delà : 1");
    expect(stdout).toContain(`dit     : ${voiceSaidText(VOICE, counted, 'ja')}`);
    expect(voiceSaidText(VOICE, counted, 'ja')).not.toBe(counted);
  });

  test('le modèle reçoit la liste des clips, le fichier de sortie, son dépôt, son commit et le silence', () => {
    run(['--python', fake]);
    const [first, second] = modelRuns().map(({ args }) => args);
    expect(first[0]).toMatch(/scripts\/voice\/literal_transcribe\.py$/);
    const common = [
      '--list',
      beside('literal-ja.tsv'),
      '--out',
      beside('literal-ja.jsonl'),
      '--repo',
      MODEL.repo,
      '--revision',
      MODEL.revision,
      '--weights',
      MODEL.weights,
      '--pad-seconds',
    ];
    expect(first.slice(1)).toEqual([...common, '0']);
    expect(second.slice(1)).toEqual([...common, '0.5']);
    expect(MODEL.revision).toMatch(/^[0-9a-f]{40}$/);
    // Liste : empreinte, sha256 du clip, fichier ; un clip par ligne, triés par empreinte
    const rows = fs
      .readFileSync(beside('literal-ja.tsv'), 'utf8')
      .trim()
      .split('\n')
      .map(line => line.split('\t'));
    expect(rows.map(row => row.at(0))).toEqual(ALL_KEYS);
    for (const [key, sha, file] of rows) {
      expect(file).toBe(path.join(paths.clipDir, `${key}.mp3`));
      expect(sha).toBe(sha256(fs.readFileSync(file)));
    }
  });

  test('le modèle reçoit un environnement réduit : ni clé des fournisseurs, ni identifiant', () => {
    const result = run(['--python', fake], {
      ELEVENLABS_API_KEY: 'cle-elevenlabs',
      GOOGLE_TTS_API_KEY: 'cle-google',
      AWS_SECRET_ACCESS_KEY: 'secret-aws',
      HF_TOKEN: 'jeton-hf',
      HF_HOME: '/tmp/cache-hf',
    });
    expect(result.status).toBe(0);
    for (const { env: names } of modelRuns()) {
      expect(names).toContain('PATH');
      expect(names).toContain('HF_HOME');
      for (const secret of ['ELEVENLABS_API_KEY', 'GOOGLE_TTS_API_KEY', 'AWS_SECRET_ACCESS_KEY']) {
        expect(names).not.toContain(secret);
      }
      expect(names).not.toContain('HF_TOKEN');
    }
  });

  test('second passage : seul un clip refait est relu, les autres écritures servent encore', async () => {
    run(['--python', fake]);
    expect(modelRuns().map(({ read }) => read.length)).toEqual([4, 4]);
    // Le clip « 11 » est refait : nouveau son, que le modèle entend juste cette fois
    const redone = `mp3 ${RIGHT}\n`;
    await fsp.writeFile(path.join(paths.clipDir, `${voiceKey(WRONG)}.mp3`), redone);
    const manifest = JSON.parse(fs.readFileSync(paths.manifestFile, 'utf8'));
    Object.assign(new Map(Object.entries(manifest.clips)).get(voiceKey(WRONG)), {
      sha256: sha256(redone),
    });
    fs.writeFileSync(paths.manifestFile, JSON.stringify(manifest));
    // Avant que le modèle repasse, ses anciennes écritures ne valent plus pour le nouveau son
    const stale = run(['--skip-transcription']);
    expect(stale.stdout).toContain('3 clips jugés');
    expect(stale.stdout).toContain('Sans toutes leurs lectures (non jugés) : 1');
    expect(stale.stdout).not.toContain('いれぶん');
    const result = run(['--python', fake]);
    expect(
      modelRuns()
        .slice(2)
        .map(({ read }) => read)
    ).toEqual([[voiceKey(WRONG)], [voiceKey(WRONG)]]);
    // Ses anciennes écritures (« いれぶん ») ne comptent plus : seules celles du son actuel
    expect(result.stdout).toContain('4 clips jugés');
    expect(result.stdout).not.toContain('いれぶん');
  });

  test('--keys : seuls les clips de la liste sont lus et jugés', () => {
    fs.writeFileSync(beside('tour.txt'), `${voiceKey(WRONG)}\n`);
    const result = run(['--python', fake, '--keys', beside('tour.txt')]);
    expect(result.status).toBe(0);
    expect(modelRuns().map(({ read }) => read)).toEqual([[voiceKey(WRONG)], [voiceKey(WRONG)]]);
    expect(result.stdout).toContain('1 clips jugés');
    expect(readKeyList(beside('a-refaire-ja.txt'))).toEqual([voiceKey(WRONG)]);
  });

  test('--keys a-refaire-ja.txt : la liste est lue avant d’être récrite, et ne garde que les clips encore douteux', () => {
    // Après un tour de refaits, la liste d'un passage précédent sert de --keys : elle porte
    // ici un clip toujours douteux et un clip que le modèle écrit juste
    const list = beside('a-refaire-ja.txt');
    const given = [WRONG, RIGHT].map(voiceKey);
    fs.writeFileSync(list, `${given.join('\n')}\n`);
    const result = run(['--python', fake, '--keys', list]);
    expect(result.status).toBe(0);
    // Les deux clips de la liste ont été lus (elle n'a pas été vidée avant), eux seuls
    const sorted = keys => keys.toSorted((a, b) => a.localeCompare(b));
    expect(modelRuns().map(({ read }) => sorted(read))).toEqual([sorted(given), sorted(given)]);
    expect(result.stdout).toContain('2 clips jugés');
    // Le même fichier ne garde que le clip encore douteux
    expect(readKeyList(list)).toEqual([voiceKey(WRONG)]);
    expect(result.stdout).toContain(`À refaire : ${list}`);
  });

  test('--keys a-refaire-ja.txt, modèle en échec : la liste reste telle qu’elle était', () => {
    const list = beside('a-refaire-ja.txt');
    const content = `${voiceKey(WRONG)}\n${voiceKey(RIGHT)}\n`;
    fs.writeFileSync(list, content);
    fs.writeFileSync(beside('exit-code'), '3');
    const result = run(['--python', fake, '--keys', list]);
    expect(result.status).toBe(1);
    expect(fs.readFileSync(list, 'utf8')).toBe(content);
  });

  test('--keys avec une empreinte d’une autre voix : arrêt', () => {
    fs.writeFileSync(beside('tour.txt'), 'zzzzzzzzzz\n');
    const result = run(['--python', fake, '--keys', beside('tour.txt')]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Empreinte absente du manifeste : zzzzzzzzzz');
  });

  test('--threshold : un autre seuil que celui de la langue', () => {
    const strict = run(['--python', fake, '--threshold', '0.5']);
    // À 0,5, l'écart de « 11 » (0,36) ne suffit plus ; le nombre voisin signale toujours
    expect(strict.stdout).toContain('seuil 0,5');
    expect(readKeyList(beside('a-refaire-ja.txt'))).toEqual([voiceKey(SHIFTED)]);
    const refused = run(['--python', fake, '--threshold', 'beaucoup']);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('--threshold attend un seuil de 0 à 1');
  });

  test('--show : les plus éloignés d’abord, le reste est compté', () => {
    const { stdout } = run(['--python', fake, '--show', '1']);
    expect(stdout).toContain(voiceKey(WRONG));
    expect(stdout).not.toContain(`${voiceKey(SHIFTED)}  écart`);
    expect(stdout).toContain('… et 1 autres (--show)');
    // Le fichier des empreintes, lui, les garde toutes
    expect(readKeyList(beside('a-refaire-ja.txt'))).toHaveLength(2);
  });

  test('--skip-transcription : le modèle n’est pas lancé, les écritures du fichier servent', () => {
    run(['--python', fake]);
    expect(modelRuns()).toHaveLength(2);
    const result = run(['--skip-transcription']);
    expect(result.status).toBe(0);
    expect(modelRuns()).toHaveLength(2);
    expect(result.stdout).toContain('Douteux : 2');
  });

  test('--skip-transcription sans écriture : rien n’est jugé, et c’est dit', () => {
    const result = run(['--skip-transcription']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('0 clips jugés');
    expect(result.stdout).toContain('Sans toutes leurs lectures (non jugés) : 4');
  });

  test('un clip auquel il manque une lecture après le passage du modèle : pas jugé, code 1', () => {
    // Le faux modèle ne lit pas ce clip entre deux silences : il n'a que sa lecture sans silence
    fs.writeFileSync(beside('skip.json'), JSON.stringify([voiceKey(WRONG)]));
    const result = run(['--python', fake]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('3 clips jugés');
    expect(result.stdout).toContain('Sans toutes leurs lectures (non jugés) : 1');
    // Une seule lecture ne suffit pas à le faire sortir
    expect(readKeyList(beside('a-refaire-ja.txt'))).toEqual([voiceKey(SHIFTED)]);
  });

  test('modèle absent : arrêt, avec la commande d’installation', () => {
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Interpréteur du modèle littéral introuvable');
    expect(result.stderr).toContain(
      'pip install --require-hashes --only-binary :all: -r scripts/voice/requirements-literal.txt'
    );
  });

  test('modèle en échec : arrêt, avec son code', () => {
    fs.writeFileSync(beside('exit-code'), '3');
    const result = run(['--python', fake]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Le modèle a échoué (code 3)');
    // Arrêt dès la première lecture : la seconde n'est pas tentée
    expect(modelRuns()).toHaveLength(1);
  });

  test('manifeste introuvable : arrêt, le dépôt des voix n’est pas le bon', () => {
    fs.rmSync(paths.manifestFile);
    const result = run(['--python', fake]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Manifeste introuvable');
  });

  test('langue sans modèle littéral : arrêt, avec les langues qui en ont un', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--lang', 'fr', '--out', outDir], {
      cwd: work,
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Aucun modèle littéral pour « fr »');
    expect(result.stderr).toContain('ja, ko, de, it');
  });
});

describe('langue en mesure seulement', () => {
  /** Dépôt des voix d'un seul clip coréen, et un fichier d'empreintes resté d'un ancien passage */
  async function koreanStore() {
    const voice = loadVoice('ko');
    const koPaths = storePaths(outDir, 'ko', voice.version);
    await fsp.mkdir(koPaths.clipDir, { recursive: true });
    const data = `mp3 ${KOREAN}`;
    await fsp.writeFile(path.join(koPaths.clipDir, `${voiceKey(KOREAN)}.mp3`), data);
    const said = voiceSaidText(voice, KOREAN, 'ko');
    const entry = { text: KOREAN, said, duration: 1, bytes: data.length, sha256: sha256(data) };
    const manifest = newManifest('ko', voice);
    manifest.clips = Object.fromEntries([[voiceKey(KOREAN), entry]]);
    await writeManifest(koPaths, manifest);
    fs.writeFileSync(beside('a-refaire-ko.txt'), `${voiceKey(KOREAN)}\n`);
  }
  const runKorean = () =>
    spawnSync(process.execPath, [SCRIPT, '--lang', 'ko', '--out', outDir, '--python', fake], {
      cwd: work,
      encoding: 'utf8',
    });

  test('coréen : la mesure est affichée, aucune empreinte à refaire n’est écrite', async () => {
    await koreanStore();
    const result = runKorean();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Lecture littérale (ko) : 1 clips jugés, seuil 0,5');
    expect(result.stdout).toContain('Plus éloignés (mesure seulement) : 1');
    expect(result.stdout).toContain(`${voiceKey(KOREAN)}  écart 0,67`);
    expect(result.stdout).toContain(
      "Lecture littérale non fiable en coréen : rien à refaire d'après cet outil, voir Whisper"
    );
    expect(result.stdout).not.toContain('À refaire');
    expect(result.stdout).not.toContain('Douteux');
  });

  test('coréen : le fichier d’empreintes d’un ancien passage est retiré', async () => {
    await koreanStore();
    expect(fs.existsSync(beside('a-refaire-ko.txt'))).toBe(true);
    runKorean();
    expect(fs.existsSync(beside('a-refaire-ko.txt'))).toBe(false);
  });

  test('japonais : la langue garde ses clips douteux et son fichier', () => {
    const result = run(['--python', fake]);
    expect(result.stdout).toContain('Douteux : 2');
    expect(result.stdout).not.toContain('mesure seulement');
    expect(fs.existsSync(beside('a-refaire-ja.txt'))).toBe(true);
  });
});

describe('fichiers de travail et écritures en vigueur', () => {
  test('fichiers du dossier courant, au nom de la langue ; une autre voix a les siens', () => {
    const plain = parseArgs(['--lang', 'ja'], '/travail');
    expect(plain.written).toBe('/travail/literal-ja.jsonl');
    expect(plain.list).toBe('/travail/literal-ja.tsv');
    expect(plain.redo).toBe('/travail/a-refaire-ja.txt');
    expect(plain.python).toBe('/travail/.venv-literal/bin/python');
    const other = parseArgs(['--lang', 'ja', '--version', 'leda-v1'], '/travail');
    expect(other.written).toBe('/travail/literal-ja-leda-v1.jsonl');
    expect(other.redo).toBe('/travail/a-refaire-ja-leda-v1.txt');
    expect(() => parseArgs(['--lang', 'japonais'])).toThrow('--lang attend un code');
    expect(() => parseArgs(['--lang', 'ja', '--inconnue'])).toThrow('Option inconnue');
  });

  test('écritures en vigueur : contenu actuel du clip, ce commit du modèle, toutes les lectures', () => {
    const clips = new Map(['a', 'b', 'c', 'd', 'e'].map(key => [key, { sha256: `s-${key}` }]));
    const line = (key, sha, pad, heard, model = MODEL.id) =>
      JSON.stringify({ key, sha256: sha, model, pad, heard });
    const other = `${MODEL.repo}@${'0'.repeat(40)}`;
    const file = path.join(work, 'literal-essai.jsonl');
    fs.writeFileSync(
      file,
      [
        line('a', 's-a', 0, 'première'),
        // La dernière écriture du même contenu, pour la même lecture, fait foi
        line('a', 's-a', 0, 'sans silence'),
        line('a', 's-a', 0.5, 'avec silence'),
        // Clip refait depuis : périmées
        line('b', 'ancien', 0, 'périmée'),
        line('b', 'ancien', 0.5, 'périmée'),
        // Autre commit du modèle : ses écritures ne se mêlent pas à celles du commit fixé
        line('c', 's-c', 0, 'autre commit', other),
        line('c', 's-c', 0.5, 'autre commit', other),
        // Une seule lecture : le clip n'est pas jugé à moitié
        line('d', 's-d', 0.5, 'une seule lecture'),
        // Un silence qui n'est pas une lecture, ou une ligne d'avant ce réglage
        line('e', 's-e', 0, 'sans silence'),
        line('e', 's-e', 0.25, 'autre silence'),
        JSON.stringify({ key: 'e', sha256: 's-e', model: MODEL.id, heard: 'ancienne ligne' }),
        // Clip qui n'est plus au manifeste
        line('z', 's-z', 0, 'inconnu'),
        line('z', 's-z', 0.5, 'inconnu'),
      ].join('\n')
    );
    expect([...currentWritings(file, clips, MODEL.id)]).toEqual([
      ['a', ['sans silence', 'avec silence']],
    ]);
    // Une seule lecture demandée : « d » et « e » sont alors complets
    expect([...currentWritings(file, clips, MODEL.id, [0.5]).keys()]).toEqual(['a', 'd']);
    expect(currentWritings(path.join(work, 'absent.jsonl'), clips, MODEL.id).size).toBe(0);
  });

  test('fichier de travail absent : aucune écriture ; illisible : la commande s’arrête', () => {
    const clips = new Map([['a', { sha256: 's-a' }]]);
    expect(currentWritings(path.join(work, 'jamais-ecrit.jsonl'), clips, MODEL.id)).toEqual(
      new Map()
    );
    // Un dossier à la place du fichier : ce n'est pas « pas encore de fichier »
    expect(() => currentWritings(work, clips, MODEL.id)).toThrow(/EISDIR/);
  });

  test('seuil bien écrit : 0 ou 1, un point et des chiffres au plus, jamais au-delà de 1', () => {
    for (const text of ['0', '1', '0.2', '0.05', '1.0', '1.000', '0.999']) {
      expect([text, isThreshold(text)]).toEqual([text, true]);
    }
    for (const text of ['', '.5', '0.', '1.', '00', '01', '1.5', '1.01', '2', '-0.2', '0,2']) {
      expect([text, isThreshold(text)]).toEqual([text, false]);
    }
    for (const text of ['0.2.1', '1e0', ' 0.2', '0.2 ', 'beaucoup']) {
      expect([text, isThreshold(text)]).toEqual([text, false]);
    }
  });

  test('un chemin donné en option existe, ou non', () => {
    expect(optionPathExists(work)).toBe(true);
    expect(optionPathExists(path.join(work, 'absent'))).toBe(false);
  });

  test('clips voulus : tous ceux du manifeste, triés, ou ceux de la liste sans doublon', () => {
    const clips = new Map([
      ['b2', {}],
      ['a1', {}],
    ]);
    expect(wantedKeys(clips)).toEqual(['a1', 'b2']);
    const list = path.join(work, 'liste.txt');
    fs.writeFileSync(list, 'b2\nb2\n');
    expect(wantedKeys(clips, list)).toEqual(['b2']);
  });

  test('lecture littérale jugée : la langue a son modèle et n’est pas en mesure seulement', () => {
    expect(['ja', 'de', 'it'].map(lang => hasJudgedLiteral(lang))).toEqual([true, true, true]);
    // Coréen : mesure seulement ; anglais, français : pas de modèle
    expect(['ko', 'en', 'fr'].map(lang => hasJudgedLiteral(lang))).toEqual([false, false, false]);
  });

  test('modèle d’une langue : dépôt, commit et format des poids, lus dans la table', () => {
    expect(MODEL.id).toBe(`${MODEL.repo}@${MODEL.revision}`);
    expect(literalModel('de').weights).toBe('pickle');
    expect(() => literalModel('fr')).toThrow('Aucun modèle littéral pour « fr »');
  });
});
