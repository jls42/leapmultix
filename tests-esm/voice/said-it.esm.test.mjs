/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Texte dit en italien (scripts/voice/said/it.mjs), par la porte de saidText.
// Les attendus des exemples sont écrits à la main, d'après l'usage italien, pas d'après la
// fonction. Le corpus est le vrai (buildCorpus('it') de la copie de travail, lue seule). Les
// attendus vivent dans tests-esm/voice/fixtures/said-it.json.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { hasAgreement } from '../../scripts/voice/said-text.mjs';
import {
  compareTranscript,
  normalizeForComparison,
} from '../../scripts/voice/transcript-compare.mjs';
import {
  AFTER_COUNT,
  BEFORE_FEMININE,
  BEFORE_MASCULINE,
  PLURALS,
} from '../../scripts/voice/said/it.mjs';
import { numberWords } from '../../scripts/voice/said/it-numbers.mjs';
import {
  assertExamplesCoverCorpus,
  assertIdempotent,
  assertReadsBackNumbers,
  assertSaid,
  assertSaidNeverFlagged,
  assertSpeakable,
  saidLanguage,
} from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const { said, corpus } = saidLanguage('it');
const TABLES = expectedTables('said-it');

/** Un nombre en chiffres, tel que said() le voit : ni collé à une lettre, ni à un autre chiffre */
const NUMBER = /(?<![\p{L}\p{N}])\d+(?![\p{N}])/gu;

/** Mots devant lesquels 1 devient un article */
const COUNTED = new Set([...BEFORE_FEMININE, ...BEFORE_MASCULINE]);

/** Le mot qui suit un nombre après une espace, en minuscules ; sinon undefined */
function wordAfter(text, end) {
  return /^\s+(\p{L}+)/u.exec(text.slice(end))?.at(1).toLowerCase();
}

/** Ce qui suit un nombre : le mot (après une espace), ou ce qui lui est collé (« ? ») */
function neighbourAfter(text, end) {
  const word = wordAfter(text, end);
  if (word) return `mot « ${word} »`;
  const glued = /^[^\s\d]+/u.exec(text.slice(end));
  return glued ? `collé « ${glued.at(0)} »` : 'fin de phrase';
}

/** Chaque nombre du corpus : sa valeur, le mot qui le suit, ce qui le suit et ce qui le précède */
function numbersOf(text) {
  return [...text.matchAll(NUMBER)].map(match => {
    const end = match.index + match.at(0).length;
    return {
      value: Number(match.at(0)),
      next: wordAfter(text, end),
      after: neighbourAfter(text, end),
      before: text.slice(0, match.index),
    };
  });
}
const allNumbers = corpus.flatMap(({ text }) => numbersOf(text).map(found => ({ ...found, text })));

/** Phrase du corpus → texte dit attendu */
const EXAMPLES = new Map(TABLES.take('examples'));
const EXAMPLE_PHRASES = [...EXAMPLES.keys()].map(text => ({ text }));
/** Hors du corpus, un tableau par test : [phrase, texte dit attendu] */
const ARTICLE_BEFORE_NOUN = TABLES.take('articleBeforeNoun');
const ISOLATED_ONE = TABLES.take('isolatedOne');
const AFTER_ELISION = TABLES.take('afterElision');

test('exemples écrits à la main : phrase du corpus → texte dit', () => {
  assertExamplesCoverCorpus(EXAMPLE_PHRASES, corpus);
  assertSaid(said, [...EXAMPLES]);
});

test('les exemples couvrent chaque famille du corpus', () => {
  assertExamplesCoverCorpus(EXAMPLE_PHRASES, corpus);
});

test('les exemples montrent chaque mot devant lequel 1 devient un article', () => {
  const shown = new Set(
    [...EXAMPLES.keys()].flatMap(text =>
      numbersOf(text)
        .filter(({ value }) => value === 1)
        .map(({ next }) => next)
    )
  );
  for (const word of COUNTED) assert.ok(shown.has(word), `sans exemple : 1 ${word}`);
});

test('hors corpus : 1 devant un nom prend l’article, avec une majuscule en tête de phrase', () => {
  assertSaid(said, ARTICLE_BEFORE_NOUN);
});

test('hors corpus : tout autre 1 isolé se dit « uno », et lui seul', () => {
  assertSaid(said, ISOLATED_ONE);
  // Ni 10, ni 11, ni 21, ni 1001 ; ni le 1 d'un nombre à virgule ou d'un millier à point
  const kept = '10 più 21 fa 31, 1001 meno 11 fa 990, 100 e 111';
  assert.equal(said(kept), kept);
});

test('hors corpus : après un article élidé, le nombre s’écrit en lettres', () => {
  assertSaid(said, AFTER_ELISION);
});

test('un nom nouveau, une fois classé : « uno zaino », « un’amica » collé au nom', () => {
  // Les listes sont celles du corpus : le nom est classé le temps du test, puis retiré
  BEFORE_MASCULINE.add('zaino');
  BEFORE_FEMININE.add('amica');
  try {
    assert.equal(said('Ho 1 zaino e 1 amica.'), "Ho uno zaino e un'amica.");
    assert.equal(said('1 amica e 1 zaino.'), "Un'amica e uno zaino.");
    assert.equal(said(said('Ho 1 zaino e 1 amica.')), "Ho uno zaino e un'amica.");
    assert.equal(hasAgreement('Ho 1 amica.', 'it'), true);
  } finally {
    BEFORE_MASCULINE.delete('zaino');
    BEFORE_FEMININE.delete('amica');
  }
  // Sans classement, le nom reçoit « uno », faux ici : d'où le test des voisins, plus bas
  assert.equal(said('Ho 1 amica.'), 'Ho uno amica.');
  assert.equal(hasAgreement('Ho 1 amica.', 'it'), false);
});

/** Le nombre est-il collé à l'apostrophe d'un article élidé (« dell'8 ») ? */
const afterElision = before => /\p{L}['’]$/u.test(before);

test('tout le corpus : plus aucun « 1 » isolé ni chiffre après une apostrophe ; les autres nombres restent, dans l’ordre', () => {
  const digits = text => (text.match(/\d+/g) ?? []).join(' ');
  for (const { text } of corpus) {
    const spoken = said(text);
    assert.deepEqual(
      numbersOf(spoken).filter(({ value }) => value === 1),
      [],
      spoken
    );
    assert.doesNotMatch(spoken, /['’]\d/u, spoken);
    const kept = numbersOf(text).filter(
      ({ value, before }) => value !== 1 && !afterElision(before)
    );
    assert.equal(digits(spoken), kept.map(({ value }) => value).join(' '), text);
  }
});

test('tout le corpus : une phrase est réécrite si elle a un 1 isolé ou un nombre après une apostrophe, et alors seulement', () => {
  const counts = { article: 0, uno: 0, elided: 0, rewritten: 0 };
  for (const { text, family } of corpus) {
    const numbers = numbersOf(text);
    const article = numbers.some(({ value, next }) => value === 1 && COUNTED.has(next));
    const elided = numbers.some(({ before }) => afterElision(before));
    const uno = numbers.some(
      ({ value, next, before }) => value === 1 && !COUNTED.has(next) && !afterElision(before)
    );
    assert.equal(said(text) !== text, article || uno || elided, text);
    // À écouter : l'article seulement, « uno » n'a ni genre ni élision à vérifier
    assert.equal(hasAgreement(text, 'it'), article, text);
    if (article) assert.equal(family, 'énoncé', text);
    counts.article += Number(article);
    counts.uno += Number(uno);
    counts.elided += Number(elided);
    counts.rewritten += Number(said(text) !== text);
  }
  // Le 7/12/2026 : 117 phrases avec un article, 781 avec « uno », 897 en tout ; trois tables ont
  // un article élidé : dell'1, dell'8 et dell'11
  assert.ok(counts.article >= 100, `${counts.article} phrases avec un article`);
  assert.ok(counts.uno >= 700, `${counts.uno} phrases avec « uno »`);
  assert.equal(counts.elided, 3);
  assert.ok(counts.rewritten >= 800, `${counts.rewritten} phrases réécrites`);
});

test('tout le corpus : « un » ou « una » devant un mot classé, « uno » partout ailleurs', () => {
  const words = text => text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const count = (text, word) => words(text).filter(found => found === word).length;
  const classed = [...COUNTED].join('|');
  for (const { text } of corpus) {
    const spoken = said(text);
    const ones = numbersOf(text).filter(({ value }) => value === 1);
    const articles = ones.filter(({ next }) => COUNTED.has(next));
    const feminine = articles.filter(({ next }) => BEFORE_FEMININE.has(next));
    // Aucune phrase du jeu n'écrit « uno » : chaque « uno » du texte dit vient d'un 1
    assert.equal(count(text, 'uno'), 0, text);
    assert.equal(count(spoken, 'uno'), ones.length - articles.length, spoken);
    assert.equal(count(spoken, 'una') - count(text, 'una'), feminine.length, spoken);
    assert.equal(
      count(spoken, 'un') - count(text, 'un'),
      articles.length - feminine.length,
      spoken
    );
    assert.doesNotMatch(
      spoken,
      new RegExp(`(?<!\\p{L})uno\\s+(?:${classed})(?!\\p{L})`, 'iu'),
      spoken
    );
  }
});

test('tout le corpus : idempotence', () => {
  assertIdempotent(said, corpus);
});

test('tout le corpus : aucun texte dit vide, ni « undefined », ni « NaN », ni « null »', () => {
  assertSpeakable(said, corpus);
});

test('tout le corpus : rien d’autre ne bouge qu’un « 1 » ou le nombre d’un article élidé, écrits en lettres', () => {
  // Le texte dit est la phrase où ces nombres ont laissé la place à un mot : ni autre mot, ni
  // ponctuation, ni espace, ni autre nombre n'a bougé
  const literal = piece => piece.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  for (const { text } of corpus) {
    const skeleton = text
      .split(/(?<=\p{L}['’])\d+|(?<![\p{L}\p{N}])1(?![\p{L}\p{N}])/u)
      .map(literal)
      .join('(?:[Uu]n[oa]?|otto|undici)');
    assert.match(said(text), new RegExp(`^${skeleton}$`, 'u'), text);
  }
});

test('tout voisin d’un nombre a sa décision', () => {
  const decided = new Set([...COUNTED, ...PLURALS, ...AFTER_COUNT]);
  // Collé au nombre : la ponctuation de fin
  const glued = new Set(['?', '!', '.']);
  for (const key of new Set(allNumbers.map(({ after }) => after))) {
    const word = /^mot « (.+) »$/u.exec(key);
    const stuck = /^collé « (.+) »$/u.exec(key);
    if (word) assert.ok(decided.has(word.at(1)), `mot sans décision : ${word.at(1)}`);
    else if (stuck) assert.ok(glued.has(stuck.at(1)), `collé sans décision : ${stuck.at(1)}`);
    else assert.equal(key, 'fin de phrase');
  }
});

test('avant un nombre : le début, une espace, ou l’article élidé « dell’ », dont le nombre s’écrit en lettres', () => {
  const glued = allNumbers.filter(({ before }) => before !== '' && !/\s$/u.test(before));
  assert.deepEqual(glued.map(({ text }) => text).sort(), [
    "Tabellina dell'1",
    "Tabellina dell'11",
    "Tabellina dell'8",
  ]);
  for (const { text, before } of glued) {
    assert.match(before, /dell'$/u, text);
    assert.doesNotMatch(said(text), /\d/, text);
  }
  // Après « del », le nombre reste en chiffres : les neuf autres tables
  const tables = corpus.filter(({ text }) => /^Tabellina del \d+$/.test(text));
  assert.equal(tables.length, 9);
  for (const { text } of tables) assert.equal(said(text), text);
});

test('les listes ne se recoupent pas', () => {
  const all = [...BEFORE_FEMININE, ...BEFORE_MASCULINE, ...PLURALS, ...AFTER_COUNT];
  assert.equal(new Set(all).size, all.length);
});

test('un nom au singulier ne suit que 1, un nom au pluriel jamais', () => {
  const singular = new Set([...COUNTED].filter(word => word !== 'altro'));
  const counted = allNumbers.filter(({ next }) => singular.has(next) || PLURALS.has(next));
  assert.ok(counted.length > 1000, `${counted.length} nombres devant un nom`);
  for (const { value, next, text } of counted) {
    assert.equal(value === 1, singular.has(next), `${value} ${next} : ${text}`);
  }
});

test('aucun nombre qui finit par 1, autre que 1 et 11, devant un nom', () => {
  // « 21 caselle » resterait en chiffres, lu « ventuno caselle » : juste, mais jamais écouté.
  // Le jour où un énoncé y arrive, ce test échoue : écouter le clip, puis décider ici.
  const nouns = new Set([...COUNTED, ...PLURALS]);
  const beforeNoun = allNumbers.filter(({ next }) => nouns.has(next));
  const endingInOne = beforeNoun.filter(
    ({ value }) => value !== 1 && value % 10 === 1 && value % 100 !== 11
  );
  assert.deepEqual(
    endingInOne.map(({ text }) => text),
    []
  );
});

test('accord du 1 : les phrases où il se dit « un » ou « una » sont à écouter', () => {
  assert.equal(hasAgreement('Se ho 1 scatola da 4 mele, quante mele ho in tutto?', 'it'), true);
  assert.equal(hasAgreement('Ci sono 10 uccellini su un ramo, poi ne arriva 1 altro.', 'it'), true);
  assert.equal(
    hasAgreement('Ho 16 biscotti e ne mangio 1. Quanti biscotti mi restano?', 'it'),
    false
  );
  assert.equal(hasAgreement('Hai 10 pastelli e ne dai 1 al tuo amico.', 'it'), false);
  assert.equal(hasAgreement('Quanto fa 1 per 10?', 'it'), false);
  assert.equal(hasAgreement('Ho 21 scatole.', 'it'), false);
});

test('tout le corpus : le texte dit, relu pour la comparaison, redonne les nombres de la phrase', () => {
  assertReadsBackNumbers(said, corpus, 'it');
});

test('tout le corpus : le texte dit, entendu tel quel, n’est jamais signalé', () => {
  assertSaidNeverFlagged(said, corpus, 'it');
});

test('chaque nombre de 0 à 9 999, écrit en lettres avec ses accents, se relit en chiffres', () => {
  for (let n = 0; n <= 9999; n += 1) {
    assert.deepEqual(normalizeForComparison(numberWords(n), 'it'), [String(n)], numberWords(n));
  }
});

test('tout le corpus, chaque nombre écrit en lettres comme Whisper peut le faire : mêmes nombres, jamais signalé', () => {
  for (const { text } of corpus) {
    const heard = text.replaceAll(NUMBER, digits => numberWords(Number(digits)));
    const result = compareTranscript(text, heard, 'it');
    assert.deepEqual(result.heardNumbers, result.expectedNumbers, heard);
    assert.equal(result.flagged, false, heard);
  }
});

test('signes écrits par Whisper : relus en mots, la phrase se retrouve entière', () => {
  const HEARD = new Map([
    ['7 per 8 fa 56', ['7 x 8 = 56', '7×8=56', '7 * 8 fa 56', '7 X 8 fa 56']],
    ['8 più 3 fa 11', ['8 + 3 = 11', '8+3 fa 11']],
    ['18 meno 4 fa 14', ['18 - 4 = 14', '18−4 fa 14']],
    ['48 diviso 8 fa 6', ['48 : 8 = 6', '48÷8=6', '48/8 fa 6']],
    ['7 per quanto fa 21?', ['7 x quanto fa 21?', '7 × Quanto fa 21?']],
    ['8 più quanto fa 11?', ['8 + quanto fa 11?']],
    ['18 meno quanto fa 14?', ['18 - quanto fa 14?']],
    ['48 diviso quanto fa 6?', ['48 : quanto fa 6?']],
    ['2213 è divisibile per 3', ['2.213 è divisibile per 3']],
  ]);
  for (const [expected, spellings] of HEARD) {
    for (const heard of spellings) {
      const result = compareTranscript(expected, heard, 'it');
      assert.equal(result.similarity, 1, heard);
      assert.equal(result.flagged, false, heard);
    }
  }
  // Un point entre deux nombres qui n'est pas un séparateur des milliers reste deux nombres
  assert.deepEqual(compareTranscript('345', '3.45', 'it').heardNumbers, [3, 45]);
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
