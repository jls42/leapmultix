/**
 * @jest-environment node
 */
/* eslint-env jest, node */
/**
 * voice:review --cohere (scripts/voice/review.mjs) : une seconde écoute par un autre modèle de
 * transcription, facultative. Les clips que Whisper signale encore lui sont donnés ; ceux qu'il
 * entend justes sont confirmés, ce que les deux signalent reste à réécouter. Whisper et Cohere
 * sont ici de faux interpréteurs.
 */
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { voiceKey } from '../../js/core/spoken-text.js';
import { readKeyList } from '../../scripts/voice/cli-options.mjs';
import { loadVoice } from '../../scripts/voice/generate.mjs';
import { newManifest, sha256, storePaths, writeManifest } from '../../scripts/voice/clip-store.mjs';
import { COHERE_LISTEN, transcriptReport } from '../../scripts/voice/check.mjs';
import { COHERE_LANGS } from '../../scripts/voice/review.mjs';
import { voiceSaidText } from '../../scripts/voice/said-text.mjs';

const SCRIPT = path.resolve('scripts/voice/review.mjs');

/**
 * Phrases et ce que chaque modèle en entend : [Whisper, Cohere]. En italien, la lecture
 * littérale est jugée : Cohere confirme. En coréen (mesure seulement), il donne un avis.
 */
const RIGHT = 'Modalità Quiz';
const LIFTED = '6 più quanto fa 15?';
const BOTH = '1008 è divisibile per 9';
const KO_LIFTED = '7 곱하기 8은?';
const KO_BOTH = '9 곱하기 9는?';
const HEARD = new Map([
  [RIGHT, ['Modalità Quiz', 'Modalità Quiz']],
  // Relevés le 8/12/2026 : Whisper se trompe, Cohere entend juste
  [LIFTED, ['Sai più quanto fa 15.', 'Sei più quanto fa quindici.']],
  // Relevés le 8/12/2026 : les deux entendent un autre nombre, une vraie ambiguïté
  [BOTH, ['1.800 è divisibile per 9.', '1800 è divisibile per 9.']],
  [KO_LIFTED, ['7 곱하기 6은?', '7 곱하기 8은?']],
  [KO_BOTH, ['9 곱하기 5는?', '9 곱하기 4는?']],
]);

/**
 * Faux interpréteur, Whisper ou Cohere selon le script qu'il reçoit. Whisper transcrit chaque
 * clip du manifeste, ou ceux de --keys pour une seconde écoute ; Cohere, les seuls clips de
 * --keys. Une écoute nommée (--listen) marque ses lignes. Chacun garde ses arguments et le nom
 * de ses variables d'environnement (whisper.json, cohere.json) ; Cohere sort avec le code écrit
 * dans cohere-exit, à côté de lui, s'il existe.
 */
const FAKE_PYTHON = `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const beside = name => path.join(__dirname, name);
const cohere = args[0].endsWith('cohere_transcribe.py');
const name = cohere ? 'cohere' : 'whisper';
fs.writeFileSync(beside(name + '.json'), JSON.stringify({ args, env: Object.keys(process.env) }));
if (cohere && fs.existsSync(beside('cohere-exit'))) process.exit(Number(fs.readFileSync(beside('cohere-exit'), 'utf8')));
const value = flag => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const heard = new Map(${JSON.stringify([...HEARD])});
const { clips } = JSON.parse(fs.readFileSync(value('--manifest'), 'utf8'));
const wanted = value('--keys') ? fs.readFileSync(value('--keys'), 'utf8').split(/\\s+/).filter(Boolean) : Object.keys(clips);
const lines = wanted.map(key => {
  const entry = clips[key];
  const line = { key, sha256: entry.sha256, heard: heard.get(entry.text)[cohere ? 1 : 0] };
  return JSON.stringify(value('--listen') ? { ...line, listen: value('--listen') } : line);
});
fs.appendFileSync(value('--out'), lines.join('\\n') + '\\n');
`;

let work;
let outDir;
let fake;

/** Dépôt des voix d'une langue, avec les clips donnés */
async function store(lang, texts) {
  const voice = loadVoice(lang);
  const paths = storePaths(outDir, lang, voice.version);
  await fsp.mkdir(paths.clipDir, { recursive: true });
  const entries = await Promise.all(
    texts.map(async text => {
      const data = `mp3 ${text}`;
      await fsp.writeFile(path.join(paths.clipDir, `${voiceKey(text)}.mp3`), data);
      const said = voiceSaidText(voice, text, lang);
      const entry = { text, said, duration: 1.2, bytes: data.length, sha256: sha256(data) };
      return [voiceKey(text), entry];
    })
  );
  const manifest = newManifest(lang, voice);
  manifest.clips = Object.fromEntries(entries);
  await writeManifest(paths, manifest);
  return paths;
}

const run = (lang, args) =>
  spawnSync(
    process.execPath,
    [SCRIPT, '--lang', lang, '--out', outDir, '--allow-missing', ...args],
    {
      cwd: work,
      encoding: 'utf8',
    }
  );
const beside = name => path.join(work, name);
const called = name => fs.existsSync(beside(`${name}.json`));
const readJson = name => JSON.parse(fs.readFileSync(beside(name), 'utf8'));
/** Copie triée d'une liste d'empreintes ou de codes, comparateur explicite */
const sorted = list => list.toSorted((a, b) => a.localeCompare(b));

beforeEach(async () => {
  work = await fsp.mkdtemp(path.join(os.tmpdir(), 'voice-cohere-work-'));
  outDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'voice-cohere-store-'));
  fake = beside('fake-python.cjs');
  fs.writeFileSync(fake, FAKE_PYTHON, { mode: 0o755 });
});

afterEach(async () => {
  await fsp.rm(work, { recursive: true, force: true });
  await fsp.rm(outDir, { recursive: true, force: true });
});

describe('ce que vaut une seconde écoute', () => {
  // Une phrase de chiffres seuls : le contrôle la juge de même dans toutes les langues
  const manifest = { clips: { a: { text: '7 8 56', said: '7 8 56', sha256: 's-a' } } };
  const first = { key: 'a', sha256: 's-a', heard: '7 8 54' };
  const again = listen => ({ key: 'a', sha256: 's-a', heard: '7 8 56', listen });
  const verdict = (lang, listen) => {
    const { flagged, confirmed, advised } = transcriptReport(
      [first, again(listen)],
      manifest,
      lang
    );
    return { flagged: flagged.length, confirmed, advised };
  };

  test('une seconde écoute de Whisper confirme dans toute langue', () => {
    for (const lang of ['ko', 'it', 'en']) {
      expect(verdict(lang, 'silence')).toEqual({ flagged: 0, confirmed: 1, advised: 0 });
    }
  });

  test('Cohere confirme là où la lecture littérale est jugée : japonais, allemand, italien', () => {
    for (const lang of ['ja', 'de', 'it']) {
      expect(verdict(lang, COHERE_LISTEN)).toEqual({ flagged: 0, confirmed: 1, advised: 0 });
    }
  });

  test('ailleurs, Cohere donne un avis : le clip reste signalé, et le contrôle le dit', () => {
    // Coréen : lecture littérale en mesure seulement ; anglais, français, arabe : aucune
    for (const lang of ['ko', 'en', 'fr', 'ar']) {
      expect(verdict(lang, COHERE_LISTEN)).toEqual({ flagged: 1, confirmed: 0, advised: 1 });
    }
  });

  test('un clip que Cohere entend faux lui aussi n’a pas d’avis favorable', () => {
    const wrongToo = { ...again(COHERE_LISTEN), heard: '7 8 59' };
    const { flagged, advised } = transcriptReport([first, wrongToo], manifest, 'ko');
    expect(flagged.map(flag => flag.advised)).toEqual([false]);
    expect(advised).toBe(0);
  });
});

describe('voice:review --cohere', () => {
  test('sans l’option, Cohere n’est pas lancé : les deux clips mal entendus restent signalés', async () => {
    await store('it', [RIGHT, LIFTED, BOTH]);
    const result = run('it', ['--python', fake]);
    expect(result.stderr).toBe('');
    expect(called('whisper')).toBe(true);
    expect(called('cohere')).toBe(false);
    expect(result.stdout).not.toContain('Cohere');
    expect(sorted(readKeyList(beside('a-reecouter-it.txt')))).toEqual(
      sorted([LIFTED, BOTH].map(voiceKey))
    );
  });

  test('italien, lecture littérale jugée : un clip que Cohere entend juste est confirmé', async () => {
    await store('it', [RIGHT, LIFTED, BOTH]);
    const result = run('it', ['--python', fake, '--cohere', fake]);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      'Seconde écoute par Cohere : 2 clips signalés, 1 levés, 1 signalés par les deux'
    );
    expect(readKeyList(beside('a-reecouter-it.txt'))).toEqual([voiceKey(BOTH)]);
    expect(result.stdout).toContain('1 confirmés à la seconde écoute');
    // Ses transcriptions s'ajoutent au fichier sous son nom, sans remplacer celles de Whisper
    const lines = fs
      .readFileSync(beside('transcripts-it.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map(line => JSON.parse(line));
    expect(lines.filter(line => !line.listen)).toHaveLength(3);
    const heardByCohere = lines.filter(line => line.listen === 'cohere').map(line => line.key);
    expect(sorted(heardByCohere)).toEqual(sorted([LIFTED, BOTH].map(voiceKey)));
  });

  test('Cohere reçoit le manifeste, les clips, la langue, les clips signalés et son nom d’écoute', async () => {
    const paths = await store('it', [RIGHT, LIFTED, BOTH]);
    run('it', ['--python', fake, '--cohere', fake]);
    const { args, env } = readJson('cohere.json');
    expect(args[0]).toMatch(/scripts\/voice\/cohere_transcribe\.py$/);
    expect(args.slice(1)).toEqual([
      '--manifest',
      paths.manifestFile,
      '--clips',
      paths.clipDir,
      '--lang',
      'it',
      '--out',
      beside('transcripts-it.jsonl'),
      '--keys',
      beside('seconde-ecoute-it.txt'),
      '--listen',
      'cohere',
    ]);
    expect(sorted(readKeyList(beside('seconde-ecoute-it.txt')))).toEqual(
      sorted([LIFTED, BOTH].map(voiceKey))
    );
    // Environnement réduit, comme pour Whisper
    expect(env).toContain('PATH');
    expect(env.filter(name => /KEY|TOKEN|SECRET/.test(name))).toEqual([]);
  });

  test('coréen, sans lecture littérale jugée : Cohere donne un avis, le clip reste à réécouter', async () => {
    await store('ko', [KO_LIFTED, KO_BOTH]);
    const result = run('ko', ['--python', fake, '--cohere', fake]);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(called('cohere')).toBe(true);
    expect(result.stdout).toContain(
      'Seconde écoute par Cohere : 2 clips signalés, 1 clips entendus justes par Cohere, ' +
        "laissés à l'écoute : pas de lecture littérale jugée dans cette langue ; " +
        '1 signalés par les deux'
    );
    // Les deux clips restent dans la liste ; celui qu'aucune écoute n'entend juste vient d'abord
    expect(readKeyList(beside('a-reecouter-ko.txt'))).toEqual([KO_BOTH, KO_LIFTED].map(voiceKey));
    expect(result.stdout).toContain('2 à réécouter');
    expect(result.stdout).not.toContain('confirmés à la seconde écoute');
    expect(result.stdout).not.toContain('levés');
    // La page d'écoute marque le clip que Cohere entend juste, sans le retirer
    const [page] = fs
      .readdirSync(path.join(outDir, 'ecoute'))
      .filter(name => name.endsWith('.html'));
    const html = fs.readFileSync(path.join(outDir, 'ecoute', page), 'utf8');
    expect(html).toContain('(entendu juste par Cohere : avis seulement)');
    expect(html).toContain(voiceKey(KO_LIFTED));
  });

  test('--skip-whisper : Cohere écoute quand même les clips que le fichier signale', async () => {
    await store('it', [RIGHT, LIFTED, BOTH]);
    run('it', ['--python', fake]);
    fs.rmSync(beside('whisper.json'));
    const result = run('it', ['--skip-whisper', '--cohere', fake]);
    expect(called('whisper')).toBe(false);
    expect(result.stdout).toContain('2 clips signalés, 1 levés, 1 signalés par les deux');
    expect(readKeyList(beside('a-reecouter-it.txt'))).toEqual([voiceKey(BOTH)]);
  });

  test('rien n’est signalé : Cohere n’est pas lancé', async () => {
    await store('it', [RIGHT]);
    const result = run('it', ['--python', fake, '--cohere', fake]);
    expect(result.status).toBe(0);
    expect(called('cohere')).toBe(false);
    expect(result.stdout).not.toContain('Seconde écoute par Cohere');
  });

  test('langue que Cohere ne transcrit pas : une ligne le dit, rien n’est lancé', async () => {
    expect(COHERE_LANGS).not.toContain('hi');
    await store('hi', ['7 गुणा 8 कितना होता है?']);
    const result = run('hi', ['--skip-whisper', '--cohere', fake]);
    expect(result.stdout).toContain(
      'Seconde écoute par Cohere : langue « hi » non couverte, rien de lancé'
    );
    expect(called('cohere')).toBe(false);
  });

  test('langues couvertes : celles que le script Python accepte, ni plus ni moins', () => {
    const script = fs.readFileSync('scripts/voice/cohere_transcribe.py', 'utf8');
    const [, list] = /LANGUAGES = frozenset\(\s*\[([^\]]+)\]/.exec(script);
    const inScript = list.match(/[a-z]{2}/g);
    expect(inScript).toHaveLength(14);
    expect(sorted(COHERE_LANGS)).toEqual(sorted(inScript));
  });

  test('interpréteur de Cohere introuvable : arrêt, avec la commande d’installation', async () => {
    await store('it', [RIGHT, LIFTED]);
    const result = run('it', ['--python', fake, '--cohere', beside('absent')]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Interpréteur de Cohere introuvable');
    expect(result.stderr).toContain('pip install -r scripts/voice/requirements-cohere.in');
  });

  test('Cohere en échec : arrêt, avec son code', async () => {
    await store('it', [RIGHT, LIFTED]);
    fs.writeFileSync(beside('cohere-exit'), '3');
    const result = run('it', ['--python', fake, '--cohere', fake]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Cohere a échoué (code 3)');
  });
});
