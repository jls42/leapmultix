/**
 * @jest-environment node
 */
/* eslint-env jest, node */
/**
 * voice:review (scripts/voice/review.mjs) : Whisper (ici un faux interpréteur), contrôle et
 * page d'écoute en une commande, avec ses fichiers de travail, ses codes de sortie, et les
 * refus clairs quand Whisper manque ou échoue.
 */
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { voiceKey } from '../../js/core/spoken-text.js';
import { loadVoice, loadVoiceVersion } from '../../scripts/voice/generate.mjs';
import { newManifest, sha256, storePaths, writeManifest } from '../../scripts/voice/clip-store.mjs';
import { saidText } from '../../scripts/voice/said-text.mjs';

const SCRIPT = path.resolve('scripts/voice/review.mjs');
const VOICE = loadVoice('en');
const RIGHT = 'Quiz Mode';
const WRONG = 'What is 7 times 8?';

/**
 * Faux Whisper : lit le manifeste, transcrit chaque clip par sa phrase, sauf WRONG entendu
 * « 7 times 6 » ; garde ses arguments et le nom de ses variables d'environnement ; sort avec
 * le code écrit dans exit-code, à côté de lui, s'il existe (une variable d'environnement ne
 * lui parviendrait pas : il reçoit un environnement réduit)
 */
const FAKE_WHISPER = `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
fs.writeFileSync(path.join(__dirname, 'args.json'), JSON.stringify(args));
fs.writeFileSync(path.join(__dirname, 'env.json'), JSON.stringify(Object.keys(process.env)));
const exitFile = path.join(__dirname, 'exit-code');
if (fs.existsSync(exitFile)) process.exit(Number(fs.readFileSync(exitFile, 'utf8')));
const value = flag => args[args.indexOf(flag) + 1];
const { clips } = JSON.parse(fs.readFileSync(value('--manifest'), 'utf8'));
const lines = Object.entries(clips).map(([key, entry]) => {
  const heard = entry.text === ${JSON.stringify(WRONG)} ? 'What is 7 times 6?' : entry.text;
  return JSON.stringify({ key, sha256: entry.sha256, heard });
});
fs.appendFileSync(value('--out'), lines.join('\\n') + '\\n');
`;

let work;
let outDir;
let paths;
let fake;

async function addClip(text, clipDir = paths.clipDir) {
  const data = `mp3 ${text}`;
  await fsp.writeFile(path.join(clipDir, `${voiceKey(text)}.mp3`), data);
  return [
    voiceKey(text),
    { text, said: text, duration: 1.2, bytes: data.length, sha256: sha256(data) },
  ];
}

const run = (args, env = {}) =>
  spawnSync(process.execPath, [SCRIPT, '--lang', 'en', '--out', outDir, ...args], {
    cwd: work,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
const pageFile = name => path.join(outDir, 'ecoute', name);

beforeEach(async () => {
  work = await fsp.mkdtemp(path.join(os.tmpdir(), 'voice-review-work-'));
  outDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'voice-review-store-'));
  paths = storePaths(outDir, 'en', VOICE.version);
  await fsp.mkdir(paths.clipDir, { recursive: true });
  const manifest = newManifest('en', VOICE);
  manifest.clips = Object.fromEntries([await addClip(RIGHT), await addClip(WRONG)]);
  await writeManifest(paths, manifest);
  fake = path.join(work, 'fake-python.cjs');
  fs.writeFileSync(fake, FAKE_WHISPER, { mode: 0o755 });
});

afterEach(async () => {
  await fsp.rm(work, { recursive: true, force: true });
  await fsp.rm(outDir, { recursive: true, force: true });
});

describe('voice:review', () => {
  test('Whisper, contrôle et page : ce qui est mal entendu est signalé et listé', () => {
    const result = run(['--python', fake, '--allow-missing']);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Whisper : 2 transcrits, 1 à réécouter');
    const flagged = fs.readFileSync(path.join(work, 'a-reecouter-en.txt'), 'utf8');
    expect(flagged.trim()).toBe(voiceKey(WRONG));
    expect(fs.readFileSync(pageFile(`en-${VOICE.version}.html`), 'utf8')).toContain(
      voiceKey(WRONG)
    );
    expect(result.stdout).toContain(`file://${pageFile(`en-${VOICE.version}.html`)}`);
    // Whisper reçoit la langue, le manifeste, les clips et le fichier de transcriptions
    const args = JSON.parse(fs.readFileSync(path.join(work, 'args.json'), 'utf8'));
    expect(args.slice(1)).toEqual([
      '--manifest',
      paths.manifestFile,
      '--clips',
      paths.clipDir,
      '--lang',
      'en',
      '--out',
      path.join(work, 'transcripts-en.jsonl'),
    ]);
    expect(args[0]).toMatch(/scripts\/voice\/whisper_transcribe\.py$/);
  });

  test('phrases manquantes sans --allow-missing : code 1, comme voice:check', () => {
    const result = run(['--python', fake]);
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/manquants : [1-9]\d*/);
  });

  test('rangement incohérent : code 1, même avec --allow-missing', async () => {
    await fsp.rm(path.join(paths.clipDir, `${voiceKey(RIGHT)}.mp3`));
    const result = run(['--python', fake, '--allow-missing']);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('entrées sans fichier : 1');
  });

  test('Whisper absent : arrêt, avec la commande d’installation', () => {
    const result = run(['--allow-missing']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Interpréteur de Whisper introuvable');
    expect(result.stderr).toContain(
      'pip install --require-hashes --only-binary :all: -r scripts/voice/requirements-whisper.txt'
    );
  });

  test('Whisper en échec : arrêt, avec son code', () => {
    fs.writeFileSync(path.join(work, 'exit-code'), '3');
    const result = run(['--python', fake, '--allow-missing']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Whisper a échoué (code 3)');
  });

  test('Whisper reçoit un environnement réduit : ni clé des fournisseurs, ni identifiant', () => {
    const result = run(['--python', fake, '--allow-missing'], {
      ELEVENLABS_API_KEY: 'cle-elevenlabs',
      GOOGLE_TTS_API_KEY: 'cle-google',
      MISTRAL_API_KEY: 'cle-mistral',
      AWS_SECRET_ACCESS_KEY: 'secret-aws',
      HF_TOKEN: 'jeton-hf',
      CUDA_VISIBLE_DEVICES: '0',
      HF_HOME: path.join(work, 'hf'),
      LD_LIBRARY_PATH: '/opt/cuda/lib64',
    });
    expect(result.status).toBe(0);
    const names = JSON.parse(fs.readFileSync(path.join(work, 'env.json'), 'utf8'));
    expect(names).toEqual(
      expect.arrayContaining(['PATH', 'HOME', 'CUDA_VISIBLE_DEVICES', 'HF_HOME', 'LD_LIBRARY_PATH'])
    );
    for (const secret of [
      'ELEVENLABS_API_KEY',
      'GOOGLE_TTS_API_KEY',
      'MISTRAL_API_KEY',
      'AWS_SECRET_ACCESS_KEY',
      'HF_TOKEN',
    ]) {
      expect(names).not.toContain(secret);
    }
  });

  test('--skip-whisper : les transcriptions déjà là servent, Whisper n’est pas lancé', () => {
    const [right, wrong] = [RIGHT, WRONG].map(text => ({
      key: voiceKey(text),
      sha256: sha256(`mp3 ${text}`),
      heard: text,
    }));
    fs.writeFileSync(
      path.join(work, 'transcripts-en.jsonl'),
      `${JSON.stringify(right)}\n${JSON.stringify(wrong)}\n`
    );
    const result = run([
      '--python',
      path.join(work, 'absent'),
      '--skip-whisper',
      '--allow-missing',
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Whisper : 2 transcrits, 0 à réécouter');
    expect(fs.existsSync(path.join(work, 'args.json'))).toBe(false);
  });

  test('--version : une autre voix de la langue, avec ses propres fichiers de travail', async () => {
    const jane = loadVoiceVersion('en', 'jane-v1-1');
    const janePaths = storePaths(outDir, 'en', jane.version);
    await fsp.mkdir(janePaths.clipDir, { recursive: true });
    const manifest = newManifest('en', jane);
    manifest.clips = Object.fromEntries([
      await addClip(RIGHT, janePaths.clipDir),
      await addClip(WRONG, janePaths.clipDir),
    ]);
    await writeManifest(janePaths, manifest);
    // Les transcriptions de la voix par défaut ne sont ni lues ni complétées
    const defaultTranscripts = path.join(work, 'transcripts-en.jsonl');
    fs.writeFileSync(defaultTranscripts, '');
    const result = run(['--python', fake, '--allow-missing', '--version', jane.version]);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Whisper : 2 transcrits, 1 à réécouter');
    const args = JSON.parse(fs.readFileSync(path.join(work, 'args.json'), 'utf8'));
    expect(args.slice(1)).toEqual([
      '--manifest',
      janePaths.manifestFile,
      '--clips',
      janePaths.clipDir,
      '--lang',
      'en',
      '--out',
      path.join(work, `transcripts-en-${jane.version}.jsonl`),
    ]);
    const flagged = fs.readFileSync(path.join(work, `a-reecouter-en-${jane.version}.txt`), 'utf8');
    expect(flagged.trim()).toBe(voiceKey(WRONG));
    expect(fs.readFileSync(defaultTranscripts, 'utf8')).toBe('');
    expect(fs.existsSync(path.join(work, 'a-reecouter-en.txt'))).toBe(false);
    expect(fs.existsSync(pageFile(`en-${jane.version}.html`))).toBe(true);
  });

  test('--compare : page avant/après des clips de la liste', () => {
    fs.writeFileSync(path.join(work, 'ecartes-en.txt'), `${voiceKey(WRONG)}\n`);
    const result = run(['--python', fake, '--allow-missing', '--compare', 'ecartes-en.txt']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Comparaison en ${VOICE.version} : 1 clip refait`);
    expect(fs.existsSync(pageFile(`en-${VOICE.version}-refaits.html`))).toBe(true);
  });
});

describe('voice:review : seconde écoute des clips signalés', () => {
  const KO = loadVoice('ko');
  const HEARD_AT_ONCE = '퀴즈 모드';
  const HEARD_AGAIN = '18 빼기 3?';
  const NEVER_HEARD = '7 곱하기 8, 얼마일까요?';

  /**
   * Faux Whisper : à la première écoute, seule la première phrase est entendue juste ; la
   * deuxième ne l'est qu'avec le vocabulaire de la langue, la troisième jamais. Garde les
   * arguments de chaque appel.
   */
  const FAKE = `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
fs.appendFileSync(path.join(__dirname, 'calls.jsonl'), JSON.stringify(args) + '\\n');
const value = flag => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const { clips } = JSON.parse(fs.readFileSync(value('--manifest'), 'utf8'));
const only = value('--keys') ? fs.readFileSync(value('--keys'), 'utf8').trim().split('\\n') : null;
const listen = value('--listen');
const hears = text =>
  text === ${JSON.stringify(HEARD_AT_ONCE)} ||
  (text === ${JSON.stringify(HEARD_AGAIN)} && Boolean(value('--prompt')));
const lines = Object.entries(clips)
  .filter(([key]) => !only || only.includes(key))
  .map(([key, entry]) =>
    JSON.stringify({ key, sha256: entry.sha256, heard: hears(entry.text) ? entry.text : '18 백 3', ...(listen ? { listen } : {}) })
  );
fs.appendFileSync(value('--out'), lines.join('\\n') + '\\n');
`;
  let koPaths;

  /** Un clip coréen rangé avec son texte dit (nombres en hangeul), comme generate.mjs le range */
  async function addKoreanClip(text) {
    const [key, entry] = await addClip(text, koPaths.clipDir);
    return [key, { ...entry, said: saidText(text, 'ko') }];
  }

  beforeEach(async () => {
    koPaths = storePaths(outDir, 'ko', KO.version);
    await fsp.mkdir(koPaths.clipDir, { recursive: true });
    const manifest = newManifest('ko', KO);
    const clips = await Promise.all(
      [HEARD_AT_ONCE, HEARD_AGAIN, NEVER_HEARD].map(text => addKoreanClip(text))
    );
    manifest.clips = Object.fromEntries(clips);
    await writeManifest(koPaths, manifest);
    fs.writeFileSync(fake, FAKE, { mode: 0o755 });
  });

  const runKo = args =>
    spawnSync(process.execPath, [SCRIPT, '--lang', 'ko', '--out', outDir, ...args], {
      cwd: work,
      encoding: 'utf8',
    });
  const calls = () =>
    fs
      .readFileSync(path.join(work, 'calls.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map(line => JSON.parse(line));
  const option = (args, flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);

  test('silence, puis vocabulaire : un clip entendu juste à l’une des écoutes est confirmé', () => {
    const result = runKo(['--python', fake, '--allow-missing']);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Seconde écoute (silence) : 2 clips signalés');
    expect(result.stdout).toContain('Seconde écoute (vocabulaire) : 2 clips signalés');
    expect(result.stdout).toContain(
      'Whisper : 3 transcrits, 1 à réécouter, 1 confirmés à la seconde écoute'
    );
    // Seul le clip jamais entendu juste reste à réécouter
    expect(fs.readFileSync(path.join(work, 'a-reecouter-ko.txt'), 'utf8').trim()).toBe(
      voiceKey(NEVER_HEARD)
    );
    // Trois appels : tous les clips, puis les seuls signalés, entre deux silences, puis de même
    // avec le vocabulaire de la langue ; jamais la phrase attendue
    const [first, silence, vocabulary] = calls();
    expect(first).not.toContain('--keys');
    expect(first).not.toContain('--listen');
    expect([option(silence, '--listen'), option(silence, '--lead-silence')]).toEqual([
      'silence',
      '0.6',
    ]);
    expect(silence).not.toContain('--prompt');
    expect(option(vocabulary, '--listen')).toBe('vocabulaire');
    expect(option(vocabulary, '--prompt')).toContain('빼기');
    expect(option(vocabulary, '--prompt')).not.toContain('18');
    expect(option(silence, '--keys')).toBe(path.join(work, 'seconde-ecoute-ko.txt'));
  });

  test('rien de signalé à la première écoute : aucune seconde écoute', async () => {
    const manifest = newManifest('ko', KO);
    manifest.clips = Object.fromEntries([await addKoreanClip(HEARD_AT_ONCE)]);
    await writeManifest(koPaths, manifest);
    await Promise.all(
      [HEARD_AGAIN, NEVER_HEARD].map(text =>
        fsp.rm(path.join(koPaths.clipDir, `${voiceKey(text)}.mp3`))
      )
    );
    const result = runKo(['--python', fake, '--allow-missing']);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('Seconde écoute');
    expect(calls()).toHaveLength(1);
  });

  test('une langue sans seconde écoute : un seul appel, même avec un clip signalé', () => {
    fs.writeFileSync(fake, FAKE_WHISPER, { mode: 0o755 });
    const result = run(['--python', fake, '--allow-missing']);
    expect(result.stdout).toContain('Whisper : 2 transcrits, 1 à réécouter');
    expect(result.stdout).not.toContain('Seconde écoute');
  });
});
