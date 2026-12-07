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

describe('Nombres en lettres ramenés en chiffres', () => {
  test.each([
    ['fr', 'Combien font sept fois huit ?', 'combien font 7 fois 8'],
    ['fr', 'une fois sept égale sept', '1 fois 7 égale 7'],
    ['fr', 'vingt et une pommes', '21 pommes'],
    ['fr', 'soixante et onze', '71'],
    ['fr', 'soixante-dix-sept', '77'],
    ['fr', 'quatre-vingts', '80'],
    ['fr', 'quatre-vingt-dix-neuf', '99'],
    ['fr', 'cent vingt et un', '121'],
    ['fr', 'deux cent un', '201'],
    ['fr', 'Raté ! La bonne réponse est 56.', 'raté la bonne réponse est 56'],
    ['en', 'What is seven times eight?', 'what is 7 times 8'],
    ['en', 'one hundred and twenty-one', '121'],
    ['es', '¿Cuánto es siete por ocho?', 'cuánto es 7 por 8'],
    ['es', 'treinta y una canicas', '31 canicas'],
    ['es', 'ciento veintiuno', '121'],
    // Milliers : « cent » ne multiplie que la partie sous mille
    ['fr', 'mille', '1000'],
    ['fr', 'mille un', '1001'],
    ['fr', 'deux mille deux cent treize', '2213'],
    ['fr', 'trois mille quatre cent cinq', '3405'],
    ['fr', 'sept mille quarante et un', '7041'],
    ['fr', 'mille deux cent cinquante', '1250'],
    ['en', 'one thousand', '1000'],
    ['en', 'two thousand two hundred and thirteen', '2213'],
    ['es', 'mil', '1000'],
    ['es', 'mil uno', '1001'],
    ['es', 'dos mil ciento veintiuno', '2121'],
    ['pt', 'Quanto é sete vezes oito?', 'quanto é 7 vezes 8'],
    ['pt', 'vinte e duas bolinhas', '22 bolinhas'],
    ['pt', 'cento e oito dividido por doze', '108 dividido por 12'],
    ['pt', 'mil e cinco', '1005'],
    ['pt', 'dois mil duzentos e treze', '2213'],
    ['pt', 'sete mil e quarenta e um', '7041'],
    // Arabe : unités avant les dizaines, « و » collé, genre et cas confondus, mots sans voyelles
    ['ar', 'كم يساوي سبعة ضَرْب ثمانية؟', 'كم يساوي 7 ضرب 8'],
    ['ar', 'اثنا عشر ناقص اثني عشر يساوي صفر', '12 ناقص 12 يساوي 0'],
    ['ar', 'ثلاثون ناقص خمسة وعشرين', '30 ناقص 25'],
    ['ar', 'إحدى وعشرون كرات', '21 كرات'],
    ['ar', 'ألفان ومئتان وثلاثة عشر', '2213'],
    ['ar', 'سبعة آلاف وواحد وأربعون', '7041'],
    ['ar', 'ألف وخمسة', '1005'],
    ['ar', 'ثمانمئة واثنان وسبعون', '872'],
    // Écritures de Whisper : graphie ancienne, centaine détachée, chiffres orientaux
    ['ar', 'مائة وثمانية', '108'],
    ['ar', 'ثلاث مائة وخمسة وأربعون', '345'],
    ['ar', '٧ ضرب ٨', '7 ضرب 8'],
    ['ar', 'واحد زائد واحد', '1 زايد 1'],
    // Hindi : un mot par nombre de 0 à 99, « सौ » et « हज़ार » sans liaison, graphies voisines
    ['hi', 'सात गुणा आठ बराबर छप्पन', '7 गुणा 8 बराबर 56'],
    ['hi', 'एक सौ आठ भाग बारह बराबर नौ', '108 भाग 12 बराबर 9'],
    ['hi', 'दस गुणा दस बराबर सौ', '10 गुणा 10 बराबर 100'],
    ['hi', 'दो हज़ार दो सौ तेरह', '2213'],
    ['hi', 'सात हजार इकतालीस', '7041'],
    ['hi', 'पांच जमा छः', '5 जमा 6'],
    ['hi', '७ गुणा ८', '7 गुणा 8'],
    ['hi', 'एक हज़ार, दस से विभाज्य है', '1000 10 से विभाज्य है'],
    // Nombres écrits par Whisper comme il les entend : la clé sonore les retrouve
    ['hi', 'सही जवाब सोला है', 'सही जवाब 16 है'],
    ['hi', 'सही जवाब उन्चास है', 'सही जवाब 49 है'],
    ['hi', 'सही जवाब अरतालीस है', 'सही जवाब 48 है'],
    ['hi', 'सही जवाब असी है', 'सही जवाब 80 है'],
  ])('%s : %s', (lang, text, expected) => {
    expect(normalizeForComparison(text, lang).join(' ')).toBe(expected);
  });
});

describe('Séparateur des milliers écrit par Whisper', () => {
  test.each([
    ['en', '2213 is divisible by 3', '2,213 is divisible by 3.', false],
    ['en', '2213 is divisible by 3', '2,231 is divisible by 3.', true],
    ['es', '2709 es divisible entre 9', '2.709 es divisible entre 9.', false],
    ['es', '2709 es divisible entre 9', '2.790 es divisible entre 9.', true],
    ['pt', '2709 é divisível por 9', '2.709 é divisível por 9.', false],
    ['pt', '2709 é divisível por 9', '2.790 é divisível por 9.', true],
    // Écritures de Whisper sans défaut de voix : « Quanto a » devant un nombre, « taboada »
    ['pt', 'Quanto é 4 mais 17?', 'Quanto a 4 mais 17?', false],
    ['pt', 'Quanto é 4 mais 17?', 'Quanto a 4 mais 70?', true],
    ['pt', 'Tabuada do 9', 'Taboada do 9', false],
    // Arabe : écritures de Whisper relevées sur les clips de Sulafat (unité puis dizaine, « عشر »
    // en chiffres, article, signes) ; deux unités ou un nombre de trop restent signalés
    ['ar', 'كم يساوي 33 ناقص 1؟', 'كم يساوي 3 و 30 ناقص 1؟', false],
    ['ar', 'كم يساوي 96 قسمة 12؟', 'كم يساوي 6.90 قسمة 12؟', false],
    ['ar', '64 قسمة 8 يساوي 6', '4 وستون قسمة 8 يساوي 6', false],
    ['ar', '63 قسمة 7 يساوي 11', '3- وستون قسمة 7 يساوي 11', false],
    ['ar', '14 ناقص 11 يساوي 2', '4 10 ناقص 11 يساوي 2', false],
    ['ar', '19 ناقص 14 يساوي 4', '19 ناقص أربعة 10 يساوي أربعة', false],
    ['ar', 'كم يساوي 18 زائد 20؟', 'كم يساوي 8 حشر زائد 20؟', false],
    ['ar', 'كم يساوي 32 ناقص 28؟', 'كم يساوي 32 و 30 ناقص 28؟', false],
    ['ar', 'كم يساوي 48 قسمة 8؟', 'كم يساوي 48 قسم الثمانية؟', false],
    ['ar', 'كم يساوي 49 ناقص 26؟', 'كميساوي 49-26', false],
    ['ar', 'كم يساوي 8 زائد 2؟', 'كم يساوي ثمنية زائد اثنين', false],
    ['ar', 'كم يساوي 110 قسمة 10؟', 'كم يساوي 110 قسم 10؟', false],
    ['ar', '567 يقبل القسمة على 2', '507 و60 يقبل القسم على 2', false],
    ['ar', 'نعم، 100!', 'نعم ميا', false],
    ['ar', '760 يقبل القسمة على 10', '700 وستون يقبل القسمة على 10', false],
    ['ar', '3501 يقبل القسمة على 5', '3500 واحد يقبل القسمة على خمسة', false],
    ['ar', '2213 يقبل القسمة على 5', '2113 يقبل القسمة على خمسة', true],
    ['ar', 'هناك 10 بالونات، ثم ينفجر 3 بالونات.', 'هناك عشرة بلونت ثم ينفجر سلاسة بلونت', false],
    ['ar', 'كم يساوي 120 قسمة 10؟', 'كم يساوي 120 قسمة 10؟', false],
    ['ar', 'إجابة خاطئة! الإجابة الصحيحة هي 63.', 'إجابة خاطئة الإجابة الصحيحة هي 3 و 6', true],
    ['ar', 'كم يساوي 30 قسمة 3؟', 'كم يساوي 3 قسمة 3؟', true],
    ['ar', '54 قسمة 6 يساوي 8', '45 قسم 6 يساوي 8', true],
    ['ar', '6 زائد كم يساوي 13؟', 'زايد كم يساوي 13؟', true],
    // Arabe : un autre mot de calcul, ou un mot que Whisper n'a pas su écrire, est signalé ;
    // ses autres écritures du même mot passent
    ['ar', '7 ضرب 8 يساوي 56', '7 زائد 8 يساوي 56', true],
    ['ar', '10 ضرب 9 يساوي 90', '10 برب 9 يساوي 90', true],
    ['ar', 'كم يساوي 8 زائد 9؟', 'كم يساوي 8 زايد 9؟', false],
    ['ar', 'كم يساوي 47 ناقص 36؟', 'كم يساوي 47 ناكص 36؟', false],
    ['ar', '20 ناقص كم يساوي 9؟', '20-كم يساوي 9؟', false],
    ['ar', '1000 يقبل القسمة على 3', 'ألف يقبل القسمة على ثلاثة', false],
    ['ar', '504 يقبل القسمة على 9', '504 يقبل الكسمة على 9', false],
    // Hindi : « सात » et « साठ » se confondent à l'oreille de Whisper, les mots anglais sortent
    // en lettres latines ; un autre nombre reste signalé
    ['hi', 'ओह, नहीं! सही जवाब 60 है।', 'ओ, नहीं, सही जवाब साथ है.', false],
    ['hi', 'ओह, नहीं! सही जवाब 7 है।', 'ओ, नहीं, सही जवाब साथ है.', false],
    ['hi', 'ओह, नहीं! सही जवाब 17 है।', 'ओ, नहीं, सही जवाब सत्रा है.', false],
    ['hi', 'ओह, नहीं! सही जवाब 39 है।', 'ओ नहीं, सही जवाब 49 है.', false],
    ['hi', '6 गुणा 10 बराबर 59', '6 गुणा 10 बराबर 69', false],
    ['hi', '6 गुणा 10 बराबर 59', '6 गुणा 10 बराबर 68', true],
    ['hi', 'ओह, नहीं! सही जवाब 35 है।', 'ओ, नहीं, सही जवाब 30 है.', true],
    ['hi', 'क्विज़ मोड', 'quiz mode', false],
    ['hi', '2 जमा 4 कितना होता है?', 'दो जमाचार कितना होता है?', false],
    ['hi', '40 भाग 4 कितना होता है?', '40 भागचार कितना होता है?', false],
    ['hi', '49 भाग 7 कितना होता है?', '49 भाकसात कितना होता है?', false],
    ['hi', '18 घटा 2 कितना होता है?', '18 खटादो कितना होता है?', false],
    // Hindi : un autre mot de calcul est signalé, même avec les bons nombres
    ['hi', '7 गुणा 8 कितना होता है?', '7 जमा 8 कितना होता है?', true],
    ['hi', '18 घटा 2 कितना होता है?', '18 भाग 2 कितना होता है?', true],
    ['hi', '2 जमा 4 कितना होता है?', '2 चमा 4 कितना होता है?', false],
    ['hi', '3 जमा 6 कितना होता है?', 'तीन जमा छे कितना होता है?', false],
    ['hi', '19 जमा 1 कितना होता है?', '19 जमाए कितना होता है?', false],
    ['hi', '39 घटा 26 कितना होता है?', '49 खटा 26 कितना होता है?', false],
    ['hi', '23 घटा 4 कितना होता है?', 'तीज घटा चार कितना होता है?', true],
    ['hi', '35 भाग 5 कितना होता है?', '32 भाग 5 कितना होता है?', true],
    ['hi', '10 गुणा 3 कितना होता है?', '10 x 3 कितना होता है?', false],
    ['fr', '2213 est divisible par 3', '2 213 est divisible par 3.', false],
    ['fr', '2213 est divisible par 3', '2\u202f213 est divisible par 3.', false],
    // Un séparateur ne vaut que devant trois chiffres : deux nombres restent deux nombres
    ['en', '1011 is divisible by 3', '10 11 is divisible by 3.', true],
    ['fr', '345 est divisible par 9', '3,45 et divisible par 9.', true],
    ['fr', '5372 est divisible par 2', '10 372 est divisible par 2.', true],
    ['en', '345 is divisible by 2', '3, 4, 5 is divisible by 2.', true],
  ])('%s : « %s » entendu « %s » : à réécouter %s', (lang, expected, heard, flagged) => {
    expect(compareTranscript(expected, heard, lang).flagged).toBe(flagged);
  });
});

describe('Transcription comparée à la phrase', () => {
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
