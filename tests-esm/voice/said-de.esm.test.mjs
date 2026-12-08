/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Texte dit en allemand (scripts/voice/said/de.mjs), par la porte de saidText.
// Les attendus des exemples sont écrits à la main, d'après l'usage allemand, pas d'après la
// fonction. Le corpus est le vrai (buildCorpus('de') de la copie de travail, lue seule). Les
// attendus vivent dans tests-esm/voice/fixtures/said-de.json.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { hasAgreement } from '../../scripts/voice/said-text.mjs';
import {
  AFTER_COUNT,
  BEFORE_EIN,
  BEFORE_FEMININE,
  TIMES_WORD,
} from '../../scripts/voice/said/de.mjs';
import {
  assertExamplesCoverCorpus,
  assertIdempotent,
  assertPlainUnchanged,
  assertReadsBackNumbers,
  assertSaid,
  assertSaidNeverFlagged,
  assertSpeakable,
  saidLanguage,
} from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const { said, corpus } = saidLanguage('de');
const TABLES = expectedTables('said-de');

/** Un nombre en chiffres, tel que said() le voit : ni collé à une lettre, ni à un autre chiffre */
const NUMBER = /(?<![\p{L}\p{N}])\d+(?![\p{N}])/gu;

/** Ce qui suit un nombre : le mot (après une espace), ou ce qui lui est collé (« er-Reihe », « ? ») */
function neighbourAfter(text, end) {
  const rest = text.slice(end);
  const word = /^\s+(\p{L}+)/u.exec(rest);
  if (word) return `mot « ${word.at(1)} »`;
  const glued = /^[^\s\d]+/u.exec(rest);
  return glued ? `collé « ${glued.at(0)} »` : 'fin de phrase';
}

/** Ce qui précède un nombre : le mot d'avant, ou « début de phrase » */
function neighbourBefore(text, start) {
  const word = /(\p{L}+)[^\p{L}\d]*$/u.exec(text.slice(0, start));
  return word ? `mot « ${word.at(1)} »` : 'début de phrase';
}

/** Compte, pour tout le corpus, ce qui suit et ce qui précède chaque nombre */
function numberNeighbours(corpus) {
  const after = new Map();
  const before = new Map();
  const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const { text } of corpus) {
    for (const match of text.matchAll(NUMBER)) {
      count(after, neighbourAfter(text, match.index + match.at(0).length));
      count(before, neighbourBefore(text, match.index));
    }
  }
  return { after, before };
}

/** Phrase du corpus → texte dit attendu */
const EXAMPLES = new Map(TABLES.take('examples'));
const EXAMPLE_PHRASES = [...EXAMPLES.keys()].map(text => ({ text }));
/** Hors du corpus : [phrase, texte dit attendu] */
const BEYOND_CORPUS = TABLES.take('beyondCorpus');

test('exemples écrits à la main : phrase du corpus → texte dit', () => {
  assertExamplesCoverCorpus(EXAMPLE_PHRASES, corpus);
  assertSaid(said, [...EXAMPLES]);
});

test('les exemples couvrent chaque famille du corpus', () => {
  assertExamplesCoverCorpus(EXAMPLE_PHRASES, corpus);
});

test('hors corpus : seul 1 change, et un nombre trop grand reste en chiffres', () => {
  assertSaid(said, BEYOND_CORPUS);
});

test('tout le corpus : plus aucun chiffre dans le texte dit', () => {
  // Aucune exception voulue : le plus grand nombre du corpus (7 041) est à la portée de numberWords
  const left = corpus.map(({ text }) => said(text)).filter(spoken => /\d/.test(spoken));
  assert.deepEqual(left, []);
});

test('tout le corpus : idempotence', () => {
  assertIdempotent(said, corpus);
});

test('tout le corpus : une phrase sans chiffre revient identique', () => {
  const plain = assertPlainUnchanged(said, corpus);
  assert.ok(plain > 20, `${plain} phrases sans chiffre`);
});

test('tout le corpus : aucun texte dit vide, ni « undefined », ni « NaN »', () => {
  // « null » n'est pas cherché : c'est le mot allemand pour zéro (« Ja, null! »)
  assertSpeakable(said, corpus, /undefined|NaN/);
});

test('tout le corpus : seuls les nombres changent', () => {
  // Le texte dit est la phrase où chaque nombre a laissé la place à un mot fait de lettres :
  // ni mot, ni ponctuation, ni espace n'a bougé (sauf « 7er-Reihe », écrit en un mot)
  const literal = piece => piece.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  for (const { text } of corpus.filter(phrase => !/er-Reihe/.test(phrase.text))) {
    const skeleton = text
      .split(/\d+/)
      .map(literal)
      .join(String.raw`\p{L}+`);
    assert.match(said(text), new RegExp(`^${skeleton}$`, 'u'), text);
  }
});

test('tout voisin d’un nombre a sa décision', () => {
  const { after } = numberNeighbours(corpus);
  const decided = new Set([...BEFORE_FEMININE, ...BEFORE_EIN, ...AFTER_COUNT, TIMES_WORD]);
  // Collé au nombre : la ponctuation de fin, et le nom d'une table (« 7er-Reihe »)
  const glued = new Set(['?', '!', '.', 'er-Reihe']);
  for (const key of after.keys()) {
    const word = /^mot « (.+) »$/u.exec(key);
    const stuck = /^collé « (.+) »$/u.exec(key);
    if (word) assert.ok(decided.has(word.at(1).toLowerCase()), `mot sans décision : ${word.at(1)}`);
    else if (stuck) assert.ok(glued.has(stuck.at(1)), `collé sans décision : ${stuck.at(1)}`);
    else assert.equal(key, 'fin de phrase');
  }
});

test('les trois listes ne se recoupent pas', () => {
  const all = [...BEFORE_FEMININE, ...BEFORE_EIN, ...AFTER_COUNT, TIMES_WORD];
  assert.equal(new Set(all).size, all.length);
});

test('accord du 1 : les phrases où il se dit « eine » ou « ein » sont à écouter', () => {
  assert.equal(hasAgreement('Ich habe 1 Kiste mit 4 Äpfeln.', 'de'), true);
  assert.equal(hasAgreement('Wie viel ist 1 mal 10?', 'de'), true);
  assert.equal(hasAgreement('Wie viel ist 10 mal 1?', 'de'), false);
  assert.equal(hasAgreement('Ich habe 2 Kisten.', 'de'), false);
  assert.equal(hasAgreement('21 geteilt durch 3 ist 7', 'de'), false);
});

test('tout le corpus : le texte dit, relu pour la comparaison, redonne les nombres de la phrase', () => {
  assertReadsBackNumbers(said, corpus, 'de');
});

test('tout le corpus : le texte dit, entendu tel quel, n’est jamais signalé', () => {
  assertSaidNeverFlagged(said, corpus, 'de');
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
