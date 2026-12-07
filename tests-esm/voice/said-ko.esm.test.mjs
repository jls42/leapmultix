/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Texte dit en coréen (scripts/voice/said/ko.mjs), par la porte de saidText, et sa relecture
// pour la comparaison avec Whisper (scripts/voice/said/ko-read.mjs).
// Les textes dits attendus sont écrits à la main, d'après la langue, jamais produits par la
// fonction. Le corpus est le vrai (buildCorpus('ko') de la copie de travail, lue seule). Les
// attendus vivent dans tests-esm/voice/fixtures/said-ko.json.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { hasAgreement } from '../../scripts/voice/said-text.mjs';
import { NATIVE_COUNTERS, SINO_COUNTERS } from '../../scripts/voice/said/ko.mjs';
import { soundKey } from '../../scripts/voice/said/ko-read.mjs';
import {
  compareTranscript,
  normalizeForComparison,
} from '../../scripts/voice/transcript-compare.mjs';
import {
  assertExamplesCoverCorpus,
  assertIdempotent,
  assertPlainUnchanged,
  assertSaid,
  assertSpeakable,
  saidLanguage,
} from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const { said, corpus } = saidLanguage('ko');
const TABLES = expectedTables('said-ko');

/** Ce qui suit un nombre : « ␣mot » après une espace, « mot » s'il est collé, « ∅ » en fin */
function neighboursAfter(text) {
  return [...text.matchAll(/\d+/g)].map(match => {
    const rest = text.slice(match.index + match[0].length);
    const [, space, word] = /^( ?)([가-힣]+|[^\s\d])?/.exec(rest);
    return `${space ? '␣' : ''}${word ?? '∅'}`;
  });
}

/** Voisins qui laissent la lecture par défaut, sino-coréenne */
const DEFAULT_NEIGHBOURS = [
  '␣빼기',
  '␣더하기',
  '␣나누기',
  '␣곱하기',
  '␣답은',
  '∅',
  ',',
  '?',
  '!',
  '와',
  '과',
  '는',
  '은',
];

/**
 * Décision pour ce qui suit un nombre ; null si rien n'est prévu. Un voisin nouveau (« 10문제 »
 * se dit « 열 문제 ») fait échouer un test : le classer ici avant de générer un son.
 */
function decisionAfter(neighbour) {
  if (NATIVE_COUNTERS.some(counter => neighbour.startsWith(counter))) return 'compteur natif';
  if (SINO_COUNTERS.some(counter => neighbour.startsWith(counter))) return 'table';
  return DEFAULT_NEIGHBOURS.includes(neighbour) ? 'sino-coréen' : null;
}

/**
 * Phrase du corpus → texte dit attendu. Trois règles : (1) compteur de comptage → série native
 * courte et espace ; (2) « 단 » → sino-coréen et espace ; (3) le reste → sino-coréen. Une égalité
 * dite reçoit une virgule avant « 답은 » et un point final.
 */
const EXAMPLES = new Map(TABLES.take('examples'));
/** Hors du corpus, un tableau par test : [phrase, texte dit attendu] */
const BEYOND_CORPUS = TABLES.take('beyondCorpus');
const EQUALITY_PAUSE = TABLES.take('equalityPause');

test('au moins 40 exemples, tous tirés du corpus, toutes les familles', () => {
  assertExamplesCoverCorpus(
    [...EXAMPLES.keys()].map(text => ({ text })),
    corpus
  );
});

test('exemples écrits à la main', () => {
  assertSaid(said, [...EXAMPLES]);
});

test('hors du corpus : compteurs au-delà de 20 et de 99, hors de portée', () => {
  assertSaid(said, BEYOND_CORPUS);
});

test('la pause avant « 답은 » ne touche que l’égalité dite', () => {
  assertSaid(said, EQUALITY_PAUSE);
});

test('corpus : tout voisin d’un nombre a sa décision, aucun compteur au-delà de 99', () => {
  const undecided = new Set();
  for (const { text } of corpus) {
    for (const neighbour of neighboursAfter(text)) {
      if (decisionAfter(neighbour) === null) undecided.add(neighbour);
    }
    // Au-delà de 99, la série native ne se dit plus : le choix serait à refaire avec un locuteur
    const counted = [...text.matchAll(/(\d+)(?=[가-힣])/g)].filter(([, ,], i, all) =>
      NATIVE_COUNTERS.some(counter =>
        text.slice(all[i].index + all[i][0].length).startsWith(counter)
      )
    );
    for (const [digits] of counted) assert.ok(Number(digits) <= 99, text);
  }
  assert.deepEqual([...undecided], []);
});

test('corpus : aucun accord à écouter, plus aucun chiffre dans le texte dit', () => {
  const left = corpus.map(({ text }) => said(text)).filter(spoken => /\d/.test(spoken));
  assert.deepEqual(left.slice(0, 5), []);
  assert.equal(
    corpus.some(({ text }) => hasAgreement(text, 'ko')),
    false
  );
});

test('corpus : idempotence, et une phrase sans chiffre revient identique', () => {
  assertIdempotent(said, corpus);
  assertPlainUnchanged(said, corpus);
});

test('corpus : ni vide, ni « undefined », « NaN », « null »', () => {
  assertSpeakable(said, corpus);
});

test('corpus : seuls les nombres changent, et la pause de l’égalité', () => {
  // Les mots qui ne sont pas des nombres se retrouvent tous, dans l'ordre : on retire du texte
  // dit les mots du texte d'origine un à un, il ne doit rester que du hangeul de nombres, plus
  // la virgule et le point d'une égalité
  const NUMBER_SYLLABLES =
    /^[영일이삼사오육칠팔구십백천하나둘셋넷다섯여섯일곱여덟아홉한두세네열스물무서른마흔쉰예순흔든아 ]*$/;
  for (const { text } of corpus) {
    const kept = text.split(/\d+/);
    let rest = said(text);
    for (const part of kept) {
      const at = rest.indexOf(part.trim());
      assert.ok(at >= 0, `${text} → ${said(text)}`);
      rest = rest.slice(0, at) + rest.slice(at + part.trim().length);
    }
    const equality = / 답은 \d+$/.test(text);
    assert.match(
      equality ? rest.replace(',', '').replace(/\.$/, '') : rest,
      NUMBER_SYLLABLES,
      text
    );
  }
});

test('corpus : le texte dit, relu pour la comparaison, redonne les nombres de la phrase', () => {
  const numbers = text =>
    normalizeForComparison(text, 'ko')
      .filter(word => /^\d+$/.test(word))
      .join(' ');
  for (const { text } of corpus) assert.equal(numbers(said(text)), numbers(text), text);
});

test('corpus : le texte dit, entendu tel quel, n’est jamais signalé', () => {
  for (const { text } of corpus) {
    assert.equal(compareTranscript(text, said(text), 'ko').flagged, false, text);
  }
});

test('relecture : nombres collés, deux séries, espaces de Whisper', () => {
  const read = text => normalizeForComparison(text, 'ko').join(' ');
  assert.equal(read('7 곱하기 8 답은 56'), '7 곱 하 기 8 답 은 56');
  assert.equal(read('칠 곱하기 팔, 답은 오십육.'), '7 곱 하 기 8 답 은 56');
  assert.equal(
    read('사탕이 스무 개 있어요. 그중에서 열네 개를 먹었어요.'),
    read('사탕이 20개 있어요. 그중에서 14개를 먹었어요.')
  );
  assert.equal(read('칠단'), '7 단');
  assert.equal(read('삼십이와 같을까요'), '32 와 같 을 까 요');
  assert.equal(read('삼십과 같을까요'), '30 과 같 을 까 요');
  assert.equal(read('십사 더하기 십구는?'), '14 더 하 기 19 는');
  assert.equal(read('육 곱하기 칠은?'), '6 곱 하 기 7 은');
  assert.equal(
    read('칠천사십일 나누기 삼, 나누어 떨어져요'),
    read('7041 나누기 3, 나누어떨어져요')
  );
  // « 사과 » (la pomme) n'est pas « 4 » suivi de sa particule
  assert.equal(read('사과는 모두 몇 개일까요?'), '사 과 는 모 두 몇 개 일 까 요');
});

/** Phrase, transcription, signalée ou non : les pannes sont vues, les écritures de Whisper passent */
const HEARD = TABLES.take('heard');

test('clé sonore : mêmes sons, même clé ; un son de plus ou de moins, une autre clé', () => {
  // « 빼기 » écrit « 백이 » ou « 배기 », collé ou non, chiffres ou lettres : les mêmes sons
  const subtraction = soundKey('46 빼기 4, 얼마일까요?');
  for (const heard of [
    '46배기사 얼마일까요?',
    '사십육백이 사, 얼마일까요.',
    '46 빼기 4 얼마일까요',
  ]) {
    assert.equal(soundKey(heard), subtraction, heard);
  }
  // Le nombre devant un compteur se lit dans sa série : « 6개 » et « 여섯 개 »
  assert.equal(soundKey('6개가 터졌어요'), soundKey('여섯 개가 터졌어요'));
  // Un autre nombre, un nombre en moins, une autre voyelle : pas la même clé
  for (const other of [
    '46 빼기 5, 얼마일까요?',
    '46 빼기, 얼마일까요?',
    '46 빼기 4, 얼마일까오?',
  ]) {
    assert.notEqual(soundKey(other), subtraction, other);
  }
  assert.notEqual(soundKey('20 빼기 14'), soundKey('20 빼기 24'));
  assert.notEqual(soundKey('정답은 29'), soundKey('정답은 20고'));
  // Ce qui n'est pas du hangeul ne compte pas ; un texte sans hangeul n'a pas de clé
  assert.equal(soundKey('맞아요, 1!'), soundKey('맞아요 일'));
  assert.equal(soundKey('7 x 8 ?'), soundKey('칠팔'));
});

test('comparaison : une transcription de même clé sonore dit la phrase', () => {
  for (const [text, heard] of [
    ['46 빼기 4, 얼마일까요?', '46배기사 얼마일까요?'],
    ['6 빼기 5 답은 1', '육백이 오, 답은, 일.'],
    ['46 빼기 14, 얼마일까요?', '사십육백이 십사, 얼마일까요.'],
  ]) {
    const result = compareTranscript(text, heard, 'ko');
    assert.equal(result.sameSounds, true, heard);
    assert.equal(result.flagged, false, heard);
  }
  // Presque les mêmes sons ne suffit pas : « 21-29 » pour « 21 빼기 19 » reste signalé
  for (const [text, heard] of [
    ['21 빼기 19 답은 2', '21-29 답은 2'],
    ['16 빼기 2 답은 13', '16배기, 답은 13.'],
    ['아쉬워요! 정답은 29!', '아쉬워요. 정답은 20고.'],
  ]) {
    const result = compareTranscript(text, heard, 'ko');
    assert.equal(result.sameSounds, false, heard);
    assert.equal(result.flagged, true, heard);
  }
  // Une langue sans clé sonore n'en tient aucun compte
  assert.equal(compareTranscript('Mode Quiz', 'Mode Quiz', 'fr').sameSounds, false);
});

test('comparaison : pannes signalées, écritures de Whisper acceptées', () => {
  for (const [text, heard, flagged] of HEARD) {
    assert.equal(compareTranscript(text, heard, 'ko').flagged, flagged, `${text} | ${heard}`);
  }
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
