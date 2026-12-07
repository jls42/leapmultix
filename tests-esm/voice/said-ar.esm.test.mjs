/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Texte dit en arabe (scripts/voice/said/ar.mjs), par la porte de saidText.
// Les attendus de EXAMPLES et de BUILT sont écrits à la main, d'après la grammaire de l'arabe
// standard, PAS d'après la fonction. Le reste porte sur tout le corpus du jeu. Les attendus
// vivent dans tests-esm/voice/fixtures/said-ar.json.
import assert from 'node:assert/strict';
import { test } from '@jest/globals';
import { hasAgreement } from '../../scripts/voice/said-text.mjs';
import {
  compareTranscript,
  normalizeForComparison,
} from '../../scripts/voice/transcript-compare.mjs';
import {
  followerDecision,
  hasCountedNumber,
  numberNeighbours,
  precederDecision,
} from '../../scripts/voice/said/ar.mjs';
import {
  assertExamplesCoverCorpus,
  assertIdempotent,
  assertSaid,
  assertSpeakable,
  saidLanguage,
} from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const { said, corpus } = saidLanguage('ar');
const TABLES = expectedTables('said-ar');

/** Mots voisins des nombres dans tout le corpus */
function neighbours() {
  const all = corpus.flatMap(phrase => numberNeighbours(phrase.text));
  return { before: new Set(all.map(n => n.before)), after: new Set(all.map(n => n.after)) };
}

/** [famille, phrase du corpus, texte dit attendu] */
const EXAMPLES = TABLES.take('examples');

/**
 * Phrases bâties sur les gabarits de la traduction que le corpus d'aujourd'hui ne contient
 * pas (énoncés de division, grands nombres) : [phrase, texte dit attendu]
 */
const BUILT = TABLES.take('built');

test('au moins 40 exemples, tous du corpus, toutes les familles', () => {
  assertExamplesCoverCorpus(
    EXAMPLES.map(([family, text]) => ({ family, text })),
    corpus
  );
});

test('exemples du corpus : le texte dit est celui attendu', () => {
  assertSaid(
    said,
    EXAMPLES.map(([, text, expected]) => [text, expected])
  );
});

test('phrases bâties sur les gabarits : division, 200 devant un nom, hors portée', () => {
  assertSaid(said, BUILT);
});

test('corpus : plus aucun chiffre dans le texte dit (aucune exception)', () => {
  const withDigits = corpus.map(phrase => said(phrase.text)).filter(text => /\d/.test(text));
  assert.deepEqual(withDigits, []);
});

test('corpus : said est idempotente', () => {
  assertIdempotent(said, corpus);
});

test('corpus : une phrase sans chiffre revient identique, sauf les mots voyellés', () => {
  const changed = corpus
    .filter(phrase => !/\d/.test(phrase.text) && said(phrase.text) !== phrase.text)
    .map(phrase => phrase.text);
  // Les deux seules phrases sans chiffre qui portent un mot de RESPELLED (« المؤقت », « صح »)
  assert.deepEqual(changed.sort(), ['إجابة خاطئة! الإجابة الصحيحة هي «صح».', 'وضع المؤقت'].sort());
});

test('corpus : ni texte vide, ni « undefined », « NaN », « null »', () => {
  assertSpeakable(said, corpus);
});

test('corpus : hors des nombres et des mots voyellés, rien ne change', () => {
  // Voyelles retirées, chaque mot et chaque signe de la phrase (hors chiffres) doit se
  // retrouver dans le texte dit, dans le même ordre : said n'ajoute que des mots de nombres
  const pieces = text =>
    text.replaceAll(/[\u064B-\u0652]/gu, '').match(/[\u0621-\u064A]+|[^\s\d\u0621-\u064A]/gu) ?? [];
  for (const { text } of corpus) {
    const spoken = pieces(said(text));
    let at = 0;
    for (const piece of pieces(text)) {
      at = spoken.indexOf(piece, at) + 1;
      assert.ok(at > 0, `« ${piece} » perdu ou déplacé : ${text}`);
    }
  }
});

test('corpus : chaque mot voisin d’un nombre a sa décision', () => {
  const { before, after } = neighbours();
  for (const word of before) assert.ok(precederDecision(word), `avant : « ${word} »`);
  for (const word of after) assert.ok(followerDecision(word), `après : « ${word} »`);
});

test('said accepte autre chose qu’une chaîne sans planter', () => {
  assert.equal(said(7), 'سبعة');
  assert.equal(said(''), '');
});

test('accord avec un nom compté : signalé pour l’écoute, pas dans un calcul', () => {
  assert.equal(hasCountedNumber('عندي 3 صناديق'), true);
  assert.equal(hasAgreement('عندي 3 صناديق', 'ar'), true);
  assert.equal(hasAgreement('كم يساوي 7 ضرب 8؟', 'ar'), false);
  assert.equal(hasAgreement('وضع المؤقت', 'ar'), false);
  const counted = corpus.filter(phrase => hasAgreement(phrase.text, 'ar'));
  assert.ok(counted.length > 0, 'aucun énoncé à nom compté dans le corpus');
  assert.ok(
    counted.every(phrase => phrase.family === 'énoncé'),
    'un nom compté hors des énoncés'
  );
});

test('corpus : le texte dit, relu en chiffres, redonne les nombres de la phrase', () => {
  // Ce que Whisper écrit au mieux est le texte dit : la comparaison doit y retrouver la phrase
  for (const { text } of corpus) {
    const result = compareTranscript(text, said(text), 'ar');
    assert.equal(result.flagged, false, `${text} → ${said(text)} : ${JSON.stringify(result)}`);
    assert.equal(result.similarity, 1, text);
    assert.deepEqual(
      normalizeForComparison(said(text), 'ar'),
      normalizeForComparison(text, 'ar'),
      text
    );
  }
});

test('un nombre arabe entendu différent est signalé', () => {
  assert.equal(compareTranscript('كم يساوي 7 ضرب 8؟', 'كم يساوي سبعة ضرب ستة', 'ar').flagged, true);
  assert.equal(
    compareTranscript('20 ناقص 9 يساوي 11', 'عشرون ناقص تسعة يساوي أحد عشر', 'ar').flagged,
    false
  );
  assert.equal(
    compareTranscript('20 ناقص 9 يساوي 11', 'عشرون ناقص تسعة يساوي عشر', 'ar').flagged,
    true
  );
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
