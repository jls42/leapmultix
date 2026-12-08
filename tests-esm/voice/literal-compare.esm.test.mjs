/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Juge de la lecture littérale (scripts/voice/literal-compare.mjs) : le texte dit d'un clip
// comparé lettre à lettre à ce qu'un modèle sans dictionnaire a écrit. Les chaînes sont celles
// relevées sur les voix les 7 et 8/12/2026 ; elles vivent, avec leurs attendus écrits à la main,
// dans tests-esm/voice/fixtures/literal-compare.json. Le corpus est le vrai.
import { describe, test } from '@jest/globals';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  LITERAL_LANGS,
  closerNeighbour,
  compareLiteral,
  gapDistribution,
  judgeClip,
  judgeReadings,
  literalThreshold,
  neighbourMargin,
  neighbourTexts,
} from '../../scripts/voice/literal-compare.mjs';
import { loadVoice } from '../../scripts/voice/generate.mjs';
import { judgeAll } from '../../scripts/voice/literal.mjs';
import { voiceSaidText } from '../../scripts/voice/said-text.mjs';
import { saidLanguage } from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const TABLES = expectedTables('literal-compare');
const OFF_BY_ONE = TABLES.take('offByOne');
/** Langues du juge : la porte de leur texte dit et leur vrai corpus, construits une fois */
const ON_MAIN = new Map(LITERAL_LANGS.map(lang => [lang, saidLanguage(lang)]));

/** Ce que le juge reçoit pour chaque langue : la porte du texte dit */
const GATES = new Map([...ON_MAIN].map(([lang, { said }]) => [lang, { saidOf: said }]));

/** Lettres attendues d'un texte dit : ce qu'écrirait un modèle qui entend juste */
const lettersOf = (said, lang) => compareLiteral(said, '', lang, GATES.get(lang)).expected;

describe.each([
  ['de', 'germanFlagged', 'germanPassing'],
  ['it', 'italianFlagged', 'italianPassing'],
  ['ja', 'japaneseFlagged', 'japanesePassing'],
  ['ko', 'koreanFlagged', 'koreanPassing'],
])('chaînes relevées sur la voix (%s)', (lang, flaggedTable, passingTable) => {
  const flagged = TABLES.take(flaggedTable);
  const passing = TABLES.take(passingTable);

  test('un défaut de la voix sort, avec sa raison', () => {
    for (const [said, heard, reason] of flagged) {
      const result = compareLiteral(said, heard, lang);
      assert.equal(result.flagged, true, `${said} → ${heard}`);
      assert.ok(
        result.reasons.some(given => given.includes(reason)),
        `${said} → ${heard} : ${result.reasons.join(' ; ')} (attendu : ${reason})`
      );
    }
  });

  test('un bruit connu du modèle ne sort pas', () => {
    for (const [said, heard] of passing) {
      const result = compareLiteral(said, heard, lang);
      assert.deepEqual(result.reasons, [], `${said} → ${heard} (écart ${result.gap})`);
      assert.equal(result.flagged, false);
    }
  });
});

describe('mot confondu', () => {
  test('il signale quel que soit l’écart : une lettre sur treize, sous le seuil', () => {
    const result = compareLiteral('Neun minus neun?', 'neun minus nein', 'de');
    assert.ok(result.gap < literalThreshold('de'), `écart ${result.gap}`);
    assert.deepEqual(result.reasons, ['« nein » entendu pour « neun »']);
  });

  test('un mot que le texte dit porte lui-même n’est pas confondu', () => {
    // « nein » est dit ici : l'entendre une fois est juste, deux fois ne l'est pas
    assert.equal(compareLiteral('Nein, neun!', 'nein neun', 'de').flagged, false);
    assert.equal(compareLiteral('Nein, neun!', 'nein nein', 'de').flagged, true);
    // « bis » écrit pour « ist », relevé le 8/12/2026 : le texte ne dit pas « plus », ce n'est
    // pas le mot confondu, et l'écart (2 lettres sur 20) reste sous le seuil
    const outsideSum = compareLiteral('Fünf minus zwei ist drei', 'fünf minus zwei bis drei', 'de');
    assert.deepEqual(outsideSum.reasons, []);
    assert.equal(outsideSum.distance, 2);
  });
});

describe('coréen : les sons, pas l’orthographe', () => {
  test('« 백이 » vaut « 빼기 », « 다븐 » vaut « 답은 » : le modèle écrit ce qui se prononce', () => {
    assert.equal(compareLiteral('십팔 빼기 사는?', '십 팔 백이 사는', 'ko').distance, 0);
    assert.equal(compareLiteral('답은 구.', '다븐 구', 'ko').distance, 0);
    // Relevé le 8/12/2026 : un seul son d'écart (« 얼마나 » pour « 얼마가 »)
    const real = compareLiteral(
      '십팔 빼기 얼마가 사와 같을까요?',
      '십 팔 백이 얼마나 사와 같을까요',
      'ko'
    );
    assert.equal(real.distance, 1);
  });

  test('un son faux compte pour un symbole, pas pour la syllabe', () => {
    // « 칠 » entendu « 친 » : la consonne finale seule
    assert.equal(compareLiteral('답은 칠.', '답은 친', 'ko').distance, 1);
  });
});

describe('texte dit imposé à une voix', () => {
  // voices.json impose à la voix italienne un texte plus long que la phrase : « 27 meno 23? »
  // se dit « Quanto fa 27 meno 23? ». Le juge compare au texte DIT, celui du manifeste.
  const voice = loadVoice('it');
  const text = '27 meno 23?';
  const said = voiceSaidText(voice, text, 'it');
  const heard = 'quanto fa ventisette meno ventitré';

  test('le clip se compare à son texte dit, pas à sa phrase', () => {
    assert.equal(said, 'Quanto fa 27 meno 23?');
    assert.equal(compareLiteral(said, heard, 'it').distance, 0);
    // Jugé contre la phrase, le même clip sortirait : « quanto fa » serait en trop
    assert.equal(compareLiteral(text, heard, 'it').flagged, true);
  });

  test('la commande juge avec le texte dit du manifeste et la porte de la voix', () => {
    const key = 'abc';
    const clips = new Map([[key, { text, said }]]);
    const saidOf = phrase => voiceSaidText(voice, phrase, 'it');
    const { judged } = judgeAll([key], clips, new Map([[key, [heard, heard]]]), {
      lang: 'it',
      saidOf,
    });
    assert.equal(judged.length, 1);
    assert.equal(judged.at(0).distance, 0);
    assert.deepEqual(judged.at(0).reasons, []);
    // Le même clip, s'il disait la phrase nue, serait à huit lettres du texte dit
    const bare = judgeAll(
      [key],
      clips,
      new Map([[key, ['ventisette meno ventitré', 'ventisette meno ventitré']]]),
      { lang: 'it', saidOf }
    );
    assert.equal(bare.judged.at(0).flagged, true);
  });
});

describe('nombres en lettres', () => {
  test('le texte dit italien garde ses chiffres : le module de nombres de la langue les écrit', () => {
    assert.equal(compareLiteral('23 meno 22?', 'ventitré meno ventidue', 'it').distance, 0);
    assert.equal(
      compareLiteral('11 ひく 1 は 10', 'じゅういち ひく いち は じゅう', 'ja').distance,
      0
    );
  });

  test('une langue sans module reçoit ses nombres par l’option numberWords', () => {
    const words = new Map([
      [7, 'sieben'],
      [2, 'zwei'],
    ]);
    const options = { numberWords: n => words.get(n) };
    assert.equal(compareLiteral('7 plus 2', 'sieben plus zwei', 'de', options).distance, 0);
    assert.match(compareLiteral('7 plus 2', 'sieben plus zwei', 'de').reasons.join(), /illisible/);
  });
});

describe('fin en lettre répétée', () => {
  test('elle ne compte pas : trois lettres ou plus, quelle que soit la lettre', () => {
    assert.equal(compareLiteral('Vierzig minus eins?', 'vierzig minus eins eeeee', 'de').gap, 0);
    assert.equal(compareLiteral('6 ひく 2 は 4', 'ろく ひく に は よんひひひひひ', 'ja').gap, 0);
  });

  test('deux lettres seulement, ou une répétition ailleurs qu’à la fin, comptent', () => {
    assert.ok(compareLiteral('Vierzig minus eins?', 'vierzig minus eins ee', 'de').gap > 0);
    assert.ok(compareLiteral('Vierzig minus eins?', 'vierzig eeeee minus eins', 'de').gap > 0);
  });

  test('la fin du texte attendu n’est pas avalée avec elle', () => {
    // « なな » (7) en fin de phrase : « ななななな » garde ses deux « な »
    assert.equal(compareLiteral('7 わる 1 は 7', 'なな わる いち は ななななな', 'ja').gap, 0);
    // « See » finit par deux « e » : ils restent, l'écart ne vient pas d'eux
    assert.equal(compareLiteral('Der See', 'der seeeee', 'de').gap, 0);
  });
});

describe('nombre décalé de un', () => {
  test.each(OFF_BY_ONE)('%s : « %s » entendu « %s » sort', (lang, text, heardText) => {
    const gate = GATES.get(lang);
    const clip = { text, said: gate.saidOf(text) };
    const heard = lettersOf(gate.saidOf(heardText), lang);
    // L'écart seul ne le voit pas : la phrase est trop longue pour qu'un nombre pèse assez
    const alone = compareLiteral(clip.said, heard, lang, gate);
    assert.equal(alone.flagged, false, `écart ${alone.gap} : la phrase ne prouve plus rien`);
    assert.ok(alone.distance > 0);
    const result = judgeClip(clip, heard, lang, gate);
    assert.equal(result.flagged, true);
    const [wrong] = heardText.match(/\d+(?=\D*$)/u);
    assert.match(result.reasons.join(' ; '), new RegExp(`« ${wrong} » plus proche`, 'u'));
  });

  test('entendu juste, aucun voisin n’est plus proche', () => {
    for (const [lang, text] of OFF_BY_ONE) {
      const gate = GATES.get(lang);
      const clip = { text, said: gate.saidOf(text) };
      assert.equal(closerNeighbour(clip, lettersOf(clip.said, lang), lang, gate), null, text);
      assert.equal(judgeClip(clip, lettersOf(clip.said, lang), lang, gate).flagged, false, text);
    }
  });

  test('à égalité avec un voisin, le texte attendu garde le bénéfice du doute', () => {
    // « に » entendu « い » : à une lettre de « に » (2) comme de « いち » (1)
    const clip = { text: '4 ひく 2 は 2', said: '4 ひく 2 は 2' };
    const heard = 'よん ひく に は い';
    assert.equal(compareLiteral(clip.said, heard, 'ja').distance, 1);
    assert.equal(compareLiteral('4 ひく 2 は 1', heard, 'ja').distance, 1);
    assert.equal(closerNeighbour(clip, heard, 'ja', GATES.get('ja')), null);
  });

  test('coréen : un voisin plus proche d’un ou deux sons ne signale pas, sauf marge donnée', () => {
    // Relevé le 8/12/2026 : « 사십사 빼기 » écrit « 사십 삼배 기 », que Whisper entend juste
    const clip = { text: '44 빼기 4는?', said: '사십사 빼기 사는?' };
    const heard = '사십 삼배 기사는';
    const gate = GATES.get('ko');
    assert.equal(closerNeighbour(clip, heard, 'ko', gate), null);
    assert.equal(judgeClip(clip, heard, 'ko', gate).flagged, false);
    const strict = closerNeighbour(clip, heard, 'ko', { ...gate, neighbourMargin: 1 });
    assert.deepEqual(strict, { number: 44, other: 43, distance: 0 });
  });

  test('sans la porte du texte dit, le juge s’en tient à l’écart et aux mots confondus', () => {
    const [lang, text, heardText] = OFF_BY_ONE.at(0);
    const { saidOf } = GATES.get(lang);
    const result = judgeClip(
      { text, said: saidOf(text) },
      lettersOf(saidOf(heardText), lang),
      lang
    );
    assert.equal(result.flagged, false);
  });

  test('phrases voisines : chaque nombre, un de moins et un de plus, dans sa portée', () => {
    assert.deepEqual(
      neighbourTexts('7 × 10 = 70').map(({ text }) => text),
      ['6 × 10 = 70', '8 × 10 = 70', '7 × 9 = 70', '7 × 11 = 70', '7 × 10 = 69', '7 × 10 = 71']
    );
    // Rien sous zéro ni au-delà de la portée des modules de nombres
    assert.deepEqual(
      neighbourTexts('0 et 9999').map(({ other }) => other),
      [1, 9998]
    );
    assert.deepEqual(neighbourTexts('Bravo !'), []);
  });
});

describe('deux lectures d’un clip', () => {
  const READ_TWICE = TABLES.take('twoReadings');
  const gate = GATES.get('ja');
  const judged = READ_TWICE.map(([text, plain, padded, flagged]) => {
    const clip = { text, said: gate.saidOf(text) };
    const each = [plain, padded].map(written => judgeClip(clip, written, 'ja', gate));
    return {
      text,
      plain,
      padded,
      flagged,
      each,
      both: judgeReadings(clip, [plain, padded], 'ja', gate),
    };
  });

  test('un clip ne sort que si chaque lecture le fait sortir', () => {
    for (const { text, flagged, each, both } of judged) {
      assert.equal(both.flagged, flagged, text);
      assert.equal(
        each.every(result => result.flagged),
        flagged,
        text
      );
      assert.equal(both.reasons.length > 0, flagged, text);
    }
    // Les cas confirmés le sont bien par une seule des deux lectures : l'autre sortait
    const confirmed = judged.filter(({ flagged }) => !flagged);
    assert.ok(confirmed.length >= 4);
    for (const { text, each } of confirmed) {
      assert.equal(each.filter(result => result.flagged).length, 1, text);
    }
  });

  test('il compte pour sa lecture la plus proche du texte attendu, l’autre est gardée à part', () => {
    for (const { text, plain, padded, each, both } of judged) {
      assert.equal(both.distance, Math.min(...each.map(result => result.distance)), text);
      const [closest, other] =
        each.at(1).distance < each.at(0).distance ? [padded, plain] : [plain, padded];
      assert.equal(both.written, closest, text);
      assert.deepEqual(both.others, [other], text);
    }
  });

  test('un clip confirmé ne garde aucune raison, même si sa lecture la plus proche en portait une', () => {
    // Construit : la lecture la plus proche (une lettre) porte un mot confondu, l'autre (deux
    // lettres, sous le seuil) ne signale rien : le clip est confirmé, sans raison affichée
    const clip = { text: 'Wie viel ist 9 minus 9?', said: 'Wie viel ist neun minus neun?' };
    const confused = 'wie viel ist neun minus nein';
    const plain = 'wie fiel ist neun minus neuhn';
    assert.deepEqual(judgeClip(clip, confused, 'de').reasons, ['« nein » entendu pour « neun »']);
    assert.equal(judgeClip(clip, plain, 'de').flagged, false);
    const both = judgeReadings(clip, [confused, plain], 'de');
    assert.equal(both.flagged, false);
    assert.deepEqual(both.reasons, []);
    assert.equal(both.written, confused);
  });

  test('aucune lecture : refusé, un clip ne se juge pas sans écriture', () => {
    const clip = { text: '2 たす 4 は 5', said: '2 たす 4 は 5' };
    assert.throws(() => judgeReadings(clip, [], 'ja', gate), RangeError);
  });

  test('une seule lecture se juge comme un clip lu une fois', () => {
    const [text, plain] = READ_TWICE.at(0);
    const clip = { text, said: gate.saidOf(text) };
    const alone = judgeReadings(clip, [plain], 'ja', gate);
    assert.equal(alone.flagged, true);
    assert.deepEqual(alone.reasons, judgeClip(clip, plain, 'ja', gate).reasons);
    assert.deepEqual(alone.others, []);
  });
});

describe.each([...ON_MAIN.keys()])('tout le corpus (%s)', lang => {
  const { said, corpus } = ON_MAIN.get(lang);
  const gate = { saidOf: said };
  /** Chaque phrase, son texte dit et ce que le juge en lit (écriture vide : rien à comparer) */
  const readings = corpus.map(({ text }) => {
    const clip = { text, said: said(text) };
    return { clip, ...compareLiteral(clip.said, '', lang) };
  });
  /** Une phrase sur quarante, pour les contrôles qui comparent : toutes les familles y passent */
  const sample = readings.filter((_, index) => index % 40 === 0);

  test('le juge sait lire chaque texte dit : ni kanji hors table, ni chiffre resté', () => {
    const unread = readings.flatMap(({ reasons }) =>
      reasons.filter(reason => reason.startsWith('illisible'))
    );
    assert.deepEqual(unread, []);
    for (const { clip, expected } of readings) assert.ok(expected.length > 0, clip.text);
  });

  test('un clip entendu comme il est écrit a un écart nul', () => {
    for (const { clip, expected } of sample) {
      assert.equal(compareLiteral(clip.said, expected, lang).distance, 0, clip.text);
    }
  });

  test('un nombre décalé de un sort, dès que les deux lectures diffèrent d’assez de sons', () => {
    // La marge de la langue (neighbourMargin) : en dessous, le modèle ne distingue pas les deux
    // nombres de son propre bruit, et le critère se tait plutôt que de signaler à tort
    const margin = neighbourMargin(lang);
    let flagged = 0;
    let tooClose = 0;
    for (const { clip } of sample) {
      for (const neighbour of neighbourTexts(clip.text)) {
        const heard = lettersOf(said(neighbour.text), lang);
        const between = compareLiteral(clip.said, heard, lang).distance;
        const result = judgeClip(clip, heard, lang, gate);
        if (between >= margin) {
          assert.equal(result.flagged, true, `${clip.text} entendu ${neighbour.text}`);
          flagged += 1;
        } else {
          assert.equal(closerNeighbour(clip, heard, lang, gate), null, clip.text);
          tooClose += 1;
        }
      }
    }
    assert.ok(flagged >= 400, `${flagged} phrases voisines sorties`);
    // Japonais : aucun nombre voisin n'échappe. Coréen : plus de la moitié (« 일 » et « 이 »,
    // « 삼 » et « 사 », « 사 » et « 오 »… à un ou deux sons l'un de l'autre) : là, c'est à
    // Whisper, qui écrit les nombres en chiffres, de voir un nombre faux
    const share = tooClose / (flagged + tooClose);
    if (margin === 1) assert.equal(tooClose, 0);
    else assert.ok(share > 0.5 && share < 0.65, `part hors de portée : ${share}`);
  });
});

describe('règles et table des modèles', () => {
  const models = new Map(
    Object.entries(JSON.parse(fs.readFileSync('scripts/voice/literal-models.json', 'utf8')))
  );

  test('chaque langue du juge a son modèle, chaque modèle sa règle', () => {
    const sorted = list => list.toSorted((a, b) => a.localeCompare(b));
    assert.deepEqual(sorted([...models.keys()]), sorted(LITERAL_LANGS));
  });

  test('une seule langue en mesure seulement : le coréen', () => {
    const measured = [...models].filter(([, model]) => model.measureOnly).map(([lang]) => lang);
    assert.deepEqual(measured, ['ko']);
  });

  test('chaque modèle est fixé à un commit complet, jamais à une branche', () => {
    for (const [lang, model] of models) {
      assert.match(model.revision, /^[0-9a-f]{40}$/, lang);
      assert.match(model.repo, /^[\w.-]+\/[\w.-]+$/, lang);
      assert.ok(['safetensors', 'pickle'].includes(model.weights), lang);
    }
  });

  test('seuils de chaque langue ; une langue sans règle est refusée', () => {
    assert.deepEqual(
      LITERAL_LANGS.map(lang => [lang, literalThreshold(lang)]),
      [
        ['ja', 0.2],
        ['ko', 0.5],
        ['de', 0.12],
        ['it', 0.1],
      ]
    );
    assert.deepEqual(
      LITERAL_LANGS.map(lang => [lang, neighbourMargin(lang)]),
      [
        ['ja', 1],
        ['ko', 3],
        ['de', 1],
        ['it', 1],
      ]
    );
    assert.throws(() => compareLiteral('Bonjour', 'bonjour', 'fr'), /aucune règle pour « fr »/);
  });

  test('un seuil donné remplace celui de la langue', () => {
    const strict = compareLiteral('Einerreihe', 'eine reihe', 'de', { threshold: 0.05 });
    assert.deepEqual(strict.reasons, ['écart 0,10 au-delà de 0,05']);
  });

  test('ce que le juge ne sait pas lire sort toujours, jamais en silence', () => {
    // Kanji hors de la table des lectures, et nombre resté en chiffres (hors de portée)
    const kanji = compareLiteral('漢字だよ', 'かんじだよ', 'ja');
    assert.match(kanji.reasons.join(' ; '), /illisible par le juge : « 漢字 »/u);
    const digits = compareLiteral('12345 だよ', 'だよ', 'ja');
    assert.match(digits.reasons.join(' ; '), /illisible par le juge : « 12345 »/u);
    // Allemand : le texte dit est en lettres, un chiffre resté n'a pas de lecture
    assert.equal(compareLiteral('9 plus 9', 'neun plus neun', 'de').flagged, true);
  });

  test('répartition des écarts : borne haute comprise, comme le seuil ; la dernière sans borne', () => {
    const tranches = gapDistribution([0, 0.05, 0.051, 0.2, 0.201, 0.5, 0.75, 2]);
    assert.deepEqual(
      tranches.map(({ upTo }) => upTo),
      [0.05, 0.1, 0.15, 0.2, 0.3, 0.5, Infinity]
    );
    // Un écart égal au seuil ne sort pas : il est compté dans la tranche qui finit au seuil
    assert.deepEqual(
      tranches.map(({ count }) => count),
      [2, 1, 0, 1, 1, 1, 2]
    );
  });
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
