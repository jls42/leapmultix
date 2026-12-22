/**
 * @jest-environment node
 */
/* eslint-env jest, node */
/**
 * Contrôles des clips avant envoi : comparaison des transcriptions Whisper
 * (scripts/voice/transcript-compare.mjs) et contrôle du rangement (scripts/voice/check.mjs).
 */
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { voiceKey } from '../../js/core/spoken-text.js';
import { saidText } from '../../scripts/voice/said-text.mjs';
import {
  compareTranscript,
  normalizeForComparison,
} from '../../scripts/voice/transcript-compare.mjs';
import { checkClips, durationOutliers, isConsistent } from '../../scripts/voice/check.mjs';
import { loadVoice } from '../../scripts/voice/generate.mjs';
import { newManifest, sha256, storePaths, writeManifest } from '../../scripts/voice/clip-store.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

// Attendus écrits à la main, dans tests-esm/voice/fixtures/transcripts.json
const TABLES = expectedTables('transcripts');
/** [langue, phrase dont les nombres sont en lettres, la même en chiffres] */
const NUMBERS_IN_DIGITS = TABLES.take('numbersInDigits');
/** [langue, phrase, transcription de Whisper, à réécouter ou non] */
const HEARD = TABLES.take('thousandsAndSpellings');
/** Même forme : le signe du calcul, avec les bons nombres */
const SIGNS = TABLES.take('calculationSigns');

describe('Nombres en lettres ramenés en chiffres', () => {
  test.each(NUMBERS_IN_DIGITS)('%s : %s', (lang, text, expected) => {
    expect(normalizeForComparison(text, lang).join(' ')).toBe(expected);
  });
});

describe('Séparateur des milliers écrit par Whisper', () => {
  test.each(HEARD)(
    '%s : « %s » entendu « %s » : à réécouter %s',
    (lang, expected, heard, flagged) => {
      expect(compareTranscript(expected, heard, lang).flagged).toBe(flagged);
    }
  );
});

describe('Signe du calcul, les nombres étant justes', () => {
  test.each(SIGNS)('%s : « %s » entendu « %s » : à réécouter %s', (lang, text, heard, flagged) => {
    const result = compareTranscript(text, heard, lang);
    expect(result).toMatchObject({ numbersMatch: true, operatorsMatch: !flagged, flagged });
  });

  test('chaque langue de la voix voit un signe changé', () => {
    const voices = JSON.parse(fs.readFileSync('scripts/voice/voices.json', 'utf8'));
    const seen = new Set(SIGNS.filter(([, , , flagged]) => flagged).map(([lang]) => lang));
    expect(Object.keys(voices).filter(lang => !seen.has(lang))).toEqual([]);
  });
});

describe('Transcription comparée à la phrase', () => {
  test('allemand : le rang « 10. Reihe » se relit mot pour mot comme la table « 10er-Reihe »', () => {
    // Les nombres suffisent à ne pas signaler le clip : c'est la ressemblance qui voit la règle
    expect(compareTranscript('10er-Reihe', '10. Reihe', 'de')).toMatchObject({
      similarity: 1,
      flagged: false,
    });
    expect(compareTranscript('10er-Reihe', '10 Reihe', 'de').similarity).toBeLessThan(1);
  });

  test('mêmes nombres, écrits autrement : pas à réécouter', () => {
    const result = compareTranscript(
      'Combien font 1 fois 7 ?',
      'Combien font une fois sept ?',
      'fr'
    );
    expect(result).toMatchObject({ numbersMatch: true, flagged: false, similarity: 1 });
  });

  test('un nombre entendu différent : à réécouter', () => {
    const result = compareTranscript('7 fois 8 égale 54', '7 fois 8 égale 56', 'fr');
    expect(result.numbersMatch).toBe(false);
    expect(result.flagged).toBe(true);
    expect(result.heardNumbers).toEqual([7, 8, 56]);
  });

  test('un nombre en trop ou en moins : à réécouter', () => {
    expect(
      compareTranscript('Combien font 7 fois 8 ?', 'Combien font 7 fois ?', 'fr').flagged
    ).toBe(true);
    expect(compareTranscript('Mode Quiz', 'Mode Quiz 2', 'fr').flagged).toBe(true);
  });

  test('phrase trop différente, mêmes nombres : à réécouter', () => {
    const result = compareTranscript(
      'Raté ! La bonne réponse est 8.',
      'Merci d’avoir regardé 8',
      'fr'
    );
    expect(result.numbersMatch).toBe(true);
    expect(result.similarity).toBeLessThan(0.5);
    expect(result.flagged).toBe(true);
  });

  test('homophone de Whisper avec les bons nombres : pas à réécouter', () => {
    const result = compareTranscript(
      'Tu as 18 crayons et tu en donnes 5 à ton ami. Combien de crayons te reste-t-il ?',
      'Tu as 18 crayons et tu en donnes 5 à ton ami. Combien de crayons te restent-ils ?',
      'fr'
    );
    expect(result.numbersMatch).toBe(true);
    expect(result.flagged).toBe(false);
  });

  test('ponctuation et majuscules ne comptent pas', () => {
    expect(compareTranscript('Bravo, c’est correct !', 'bravo c’est correct', 'fr').flagged).toBe(
      false
    );
  });
});

describe('Contrôle strict en anglais et en espagnol (voix Mistral)', () => {
  test.each([
    ['Try again!', 'Cry again.', true],
    ['Quiz Mode', 'Viva havn. Quiz Mode.', true],
    ['20 minus 3 equals 18', 'At 20 minus 3 equals 18.', true],
    ['What is 8 times 10?', 'What is 8 x 10?', false],
    ['1 plus what equals 2?', '1 plus watt equals 2.', false],
    ['What is 18 minus 4?', 'What is 18-4?', false],
    ['Well done!', 'Well done.', false],
    // Phrase longue : deux mots inventés gardent 0,875 de ressemblance, seuls les mots en trop les trahissent
    [
      'The quick brown fox jumps over the lazy dog near the river bank today',
      'Viva havn. The quick brown fox jumps over the lazy dog near the river bank today.',
      true,
    ],
  ])('en : « %s » entendu « %s » → à réécouter : %s', (expected, heard, flagged) => {
    expect(compareTranscript(expected, heard, 'en').flagged).toBe(flagged);
  });

  test.each([
    ['7 por 8 es igual a 54', '7x8 es igual a 54.', false],
    ['¡Fallaste! La respuesta correcta es 56.', 'Fallaste. La respuesta correcta es 56.', false],
    ['¿Cuánto es 7 por 8?', 'Conto, Sivan, Inés, Bonad, Juan Osor.', true],
    ['Modo Quiz', 'Viva havn. Modo Quiz.', true],
    // Écritures de Whisper : « 30 y 1 » pour 31, accents oubliés
    ['31 menos 4 es igual a 27', '30 y 1 menos 4 es igual a 27.', false],
    ['Resta, Fácil', 'Resta, Facil.', false],
    // Un nombre mal dit reste signalé (« quince » entendu « Prince »)
    ['15 más 12 es igual a 27', 'Prince más doce es igual a 27.', true],
  ])('es : « %s » entendu « %s » → à réécouter : %s', (expected, heard, flagged) => {
    expect(compareTranscript(expected, heard, 'es').flagged).toBe(flagged);
  });

  test('le français garde la règle de base : un mot de plus ne suffit pas', () => {
    expect(compareTranscript('Mode Quiz', 'Mode Quiz lancé', 'fr').flagged).toBe(false);
    expect(compareTranscript('Quiz Mode', 'Quiz Mode started', 'en').flagged).toBe(true);
  });
});

describe('Durées rapportées au débit de la voix', () => {
  const clip = (key, perChar) => [key, { text: key, said: 'x'.repeat(20), duration: 20 * perChar }];

  test('une voix lente n’est pas signalée ; au double de son débit ou coupé, un clip l’est', () => {
    // Débit de Jane (0,15 s par caractère) : l'ancienne borne fixe (0,2) était calée sur Lucie
    const entries = [0.14, 0.15, 0.15, 0.16, 0.19].map((rate, i) => clip(`normal${i}`, rate));
    entries.push(clip('lent', 0.33), clip('coupe', 0.04));
    expect(durationOutliers(entries).map(o => o.key)).toEqual(['lent', 'coupe']);
  });

  test('aucun clip : rien à signaler', () => {
    expect(durationOutliers([])).toEqual([]);
  });
});

describe('Cohérence du rangement', () => {
  const clean = {
    stale: [],
    entriesWithoutFile: [],
    filesWithoutEntry: [],
    invalid: [],
    changed: [],
  };

  test('rien à redire : cohérent', () => {
    expect(isConsistent(clean)).toBe(true);
  });

  test.each(Object.keys(clean))('%s seul suffit à rendre incohérent', field => {
    expect(isConsistent({ ...clean, [field]: ['x'] })).toBe(false);
  });
});

describe('Contrôle du rangement des clips', () => {
  const voice = { ...loadVoice('fr'), version: 'test-1' };
  const phrase = (text, family = 'question') => ({ text, key: voiceKey(text), family });
  const phrases = [
    phrase('Mode Quiz', 'annonce'),
    phrase('Combien font 1 fois 7 ?'),
    phrase('Bravo !', 'bravo'),
  ];
  let outDir;
  let paths;

  // Durée d'une vraie voix : proportionnelle au texte dit (0,1 s par caractère)
  async function addClip(
    p,
    {
      said = saidText(p.text, 'fr'),
      duration = [...said].length * 0.1,
      data = `mp3 ${p.text}`,
    } = {}
  ) {
    await fsp.mkdir(paths.clipDir, { recursive: true });
    await fsp.writeFile(path.join(paths.clipDir, `${p.key}.mp3`), data);
    return [p.key, { text: p.text, said, duration, bytes: data.length, sha256: sha256(data) }];
  }

  async function saveManifest(entries) {
    const manifest = newManifest('fr', voice);
    manifest.clips = Object.fromEntries(entries);
    await writeManifest(paths, manifest);
  }

  const check = options => checkClips({ lang: 'fr', phrases, voice, outDir, ...options });

  beforeEach(async () => {
    outDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'voices-check-'));
    paths = storePaths(outDir, 'fr', voice.version);
  });
  afterEach(() => fsp.rm(outDir, { recursive: true, force: true }));

  test('tout est là et concorde', async () => {
    await saveManifest(await Promise.all(phrases.map(p => addClip(p))));
    const report = await check();
    expect(report.clips).toBe(3);
    expect(report.missing.count).toBe(0);
    expect(isConsistent(report)).toBe(true);
  });

  test('phrases manquantes comptées par famille, avec leurs caractères dits', async () => {
    await saveManifest([await addClip(phrases[0])]);
    const report = await check();
    expect(report.missing).toEqual({
      count: 2,
      chars: [...'Combien font une fois 7 ?'].length + [...'Bravo !'].length,
      byFamily: { question: 1, bravo: 1 },
    });
    expect(isConsistent(report)).toBe(true);
  });

  test('entrée sans fichier, fichier sans entrée, texte dit périmé : incohérent', async () => {
    const [a, b, c] = await Promise.all(phrases.map(p => addClip(p)));
    await fsp.rm(path.join(paths.clipDir, `${phrases[0].key}.mp3`));
    b[1].said = 'Combien font un fois 7 ?';
    await saveManifest([a, b]);
    const report = await check();
    expect(report.entriesWithoutFile).toEqual([phrases[0].key]);
    expect(report.stale.map(s => s.key)).toEqual([phrases[1].key]);
    expect(report.filesWithoutEntry).toEqual([c[0]]);
    expect(isConsistent(report)).toBe(false);
  });

  test('texte dit propre à la voix : pas périmé pour elle, périmé pour une voix sans lui', async () => {
    const own = 'Combien font une fois sept ?';
    const entries = await Promise.all(phrases.map(p => addClip(p)));
    entries[1][1].said = own;
    await saveManifest(entries);
    const withOwn = { ...voice, saidOverrides: { [phrases[1].text]: own } };
    expect((await check({ voice: withOwn })).stale).toEqual([]);
    expect((await check()).stale.map(s => s.key)).toEqual([phrases[1].key]);
  });

  test('--probe : clip invalide et clip modifié depuis sa génération', async () => {
    const entries = await Promise.all(phrases.map(p => addClip(p)));
    await saveManifest(entries);
    fs.writeFileSync(path.join(paths.clipDir, `${phrases[2].key}.mp3`), 'retouché');
    const probe = async file =>
      file.includes(phrases[0].key)
        ? { codec: 'mp3', channels: 2, duration: 1.2 }
        : { codec: 'mp3', channels: 1, duration: 1.2 };
    const report = await check({ probe });
    expect(report.invalid.map(i => i.key)).toEqual([phrases[0].key]);
    expect(report.changed.map(c => c.key)).toEqual([phrases[2].key]);
    expect(isConsistent(report)).toBe(false);
  });

  test('transcriptions : la dernière d’un clip fait foi, une transcription d’un ancien contenu est ignorée', async () => {
    const entries = await Promise.all(phrases.map(p => addClip(p)));
    await saveManifest(entries);
    const [first, second] = entries;
    const report = await check({
      transcripts: [
        { key: first[0], sha256: first[1].sha256, heard: 'Mode Quiz 2' },
        { key: first[0], sha256: first[1].sha256, heard: 'Mode Quiz' },
        { key: second[0], sha256: 'ancien-contenu', heard: 'Combien font une fois huit ?' },
      ],
    });
    expect(report.transcripts.checked).toBe(1);
    expect(report.transcripts.stale).toBe(1);
    expect(report.transcripts.flagged).toEqual([]);
  });

  test('clip revenu à un contenu déjà transcrit : cette transcription fait foi, rien de périmé', async () => {
    // Google redonne parfois le même son à l'octet près : Whisper ne retranscrit pas ce contenu
    const entries = await Promise.all(phrases.map(p => addClip(p)));
    await saveManifest(entries);
    const [, second] = entries;
    const report = await check({
      transcripts: [
        { key: second[0], sha256: second[1].sha256, heard: 'Combien font une fois six ?' },
        { key: second[0], sha256: 'prise-intermediaire', heard: second[1].text },
      ],
    });
    expect(report.transcripts.stale).toBe(0);
    expect(report.transcripts.checked).toBe(1);
    expect(report.transcripts.flagged.map(f => [f.key, f.heard])).toEqual([
      [second[0], 'Combien font une fois six ?'],
    ]);
  });

  test('seconde écoute : un clip signalé est confirmé quand une écoute de son contenu actuel entend la phrase', async () => {
    const entries = await Promise.all(phrases.map(p => addClip(p)));
    await saveManifest(entries);
    const [first, second] = entries;
    const wrong = 'Combien font une fois six ?';
    const report = await check({
      transcripts: [
        { key: first[0], sha256: first[1].sha256, heard: 'Mode Quiz 2' },
        { key: first[0], sha256: first[1].sha256, heard: 'Mode Quiz', listen: 'silence' },
        { key: second[0], sha256: second[1].sha256, heard: wrong },
        // Réécouté et toujours faux : il reste signalé, avec ce que la seconde écoute a entendu
        { key: second[0], sha256: second[1].sha256, heard: wrong, listen: 'silence' },
        // La seconde écoute d'un autre contenu (clip refait depuis) ne confirme rien
        { key: second[0], sha256: 'ancien-contenu', heard: second[1].text, listen: 'vocabulaire' },
      ],
    });
    expect(report.transcripts.checked).toBe(2);
    expect(report.transcripts.stale).toBe(0);
    expect(report.transcripts.confirmed).toBe(1);
    expect(report.transcripts.flagged.map(f => [f.key, f.heard, f.heardAgain])).toEqual([
      [second[0], wrong, [wrong]],
    ]);
  });

  test('seconde écoute : elle ne remplace pas la première, même écrite après elle', async () => {
    const entries = await Promise.all(phrases.map(p => addClip(p)));
    await saveManifest(entries);
    const [first, second] = entries;
    const report = await check({
      transcripts: [
        // Juste à la première écoute, faux à la seconde (jamais lancée en pratique) : juste
        { key: first[0], sha256: first[1].sha256, heard: 'Mode Quiz' },
        { key: first[0], sha256: first[1].sha256, heard: 'Mode Quiz 2', listen: 'silence' },
        // Une seconde écoute seule ne vaut pas transcription du clip
        { key: second[0], sha256: second[1].sha256, heard: second[1].text, listen: 'silence' },
      ],
    });
    expect(report.transcripts.checked).toBe(1);
    expect(report.transcripts.flagged).toEqual([]);
    expect(report.transcripts.confirmed).toBe(0);
  });

  test('durées anormales et transcriptions douteuses : signalées, sans rendre incohérent', async () => {
    await saveManifest([
      await addClip(phrases[0], { duration: 6 }),
      await addClip(phrases[1]),
      await addClip(phrases[2]),
    ]);
    const report = await check({
      transcripts: [
        { key: phrases[1].key, heard: 'Combien font une fois huit ?' },
        { key: phrases[2].key, heard: 'Bravo !' },
      ],
    });
    expect(report.durationOutliers.map(o => o.key)).toEqual([phrases[0].key]);
    expect(report.transcripts.checked).toBe(2);
    expect(report.transcripts.flagged.map(f => f.key)).toEqual([phrases[1].key]);
    expect(isConsistent(report)).toBe(true);
  });
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  expect(TABLES.unused()).toEqual([]);
});
