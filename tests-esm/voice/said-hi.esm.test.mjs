/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Texte dit en hindi (scripts/voice/said/hi.mjs), par la porte de saidText.
// Les textes dits attendus sont écrits à la main, de la connaissance de la langue, pas copiés
// de la fonction. Le corpus est le vrai (buildCorpus('hi') de la copie de travail, lue seule).
// Les attendus vivent dans tests-esm/voice/fixtures/said-hi.json.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { hasAgreement } from '../../scripts/voice/said-text.mjs';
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

const { said, corpus } = saidLanguage('hi');
const TABLES = expectedTables('said-hi');

/**
 * Décision pour chaque mot (ou signe) qui touche un nombre dans le corpus. En hindi le
 * cardinal est invariable : la décision est partout « lecture par défaut », et la colonne dit
 * pourquoi ce voisin-là n'y change rien. Un voisin absent de cette table fait échouer
 * ce test : le classer dans le tableau « neighbours » des attendus avant de générer un son.
 */
const NEIGHBOURS = new Map(
  TABLES.take('neighbours').map(([word, why]) => [word.normalize('NFC'), why])
);

/** Lettres et signes devanagari d'un jeton, ou sa ponctuation s'il n'a pas de lettre */
function bareWord(token) {
  const letters = token.replaceAll(/[^\p{L}\p{M}]/gu, '');
  if (letters) return letters;
  return token.replaceAll(/[\d।]/g, '').at(0) ?? '';
}

/** Voisin d'un nombre de l'un des deux côtés : signe collé, sinon mot d'à côté, sinon bord */
function sideNeighbour(glued, token, edge) {
  if (glued) return glued;
  if (token === undefined) return edge;
  return /^\d/.test(token) ? ',' : bareWord(token);
}

/**
 * Voisins directs de chaque nombre d'une phrase : le mot (ou le signe collé) d'avant et celui
 * d'après. Un nombre suivi d'une virgule puis d'un autre nombre a « , » pour voisin.
 * @param {string} text
 * @returns {Array<{before: string, after: string}>}
 */
function numberNeighbours(text) {
  const tokens = String(text).split(/\s+/);
  return tokens.flatMap((token, i) => {
    const match = /^(\D*)(\d+)(\D*)$/.exec(token);
    if (!match) return [];
    const [, gluedBefore, , gluedAfter] = match;
    const previous = i === 0 ? undefined : tokens.at(i - 1);
    const before = sideNeighbour(gluedBefore.at(-1), previous, 'DÉBUT');
    const after = sideNeighbour(gluedAfter.at(0), tokens.at(i + 1), 'FIN');
    return [{ before, after }];
  });
}

/** Phrase du corpus → texte dit attendu ; « = » : la phrase revient telle quelle */
const SAME = '=';
const EXAMPLES = TABLES.take('examples').map(([phrase, expected]) => [
  phrase.normalize('NFC'),
  expected.normalize('NFC'),
]);

test('au moins 40 exemples écrits à la main, tous tirés du corpus, toutes familles', () => {
  assertExamplesCoverCorpus(
    EXAMPLES.map(([text]) => ({ text })),
    corpus
  );
  assertSaid(
    said,
    EXAMPLES.map(([phrase, expected]) => [phrase, expected === SAME ? phrase : expected])
  );
});

test('le nombre ne s’accorde pas : même mot devant un masculin, un féminin, une postposition', () => {
  const one = 'एक'.normalize('NFC');
  const contexts = [
    '1 डिब्बा',
    '1 टोली',
    '1 गुणा 7',
    '1 का पहाड़ा',
    '1 से विभाज्य',
    'बराबर 1',
    '1 और',
    '1!',
  ];
  for (const context of contexts) {
    const text = said(context.normalize('NFC'));
    assert.equal(text.split(/[\s!]/).filter(word => word === one).length, 1, context);
    assert.doesNotMatch(text, /\d/, context);
  }
});

test('tout le corpus : plus aucun chiffre, aucune exception', () => {
  assert.ok(corpus.length > 9000, `${corpus.length} phrases`);
  const left = corpus.filter(({ text }) => /[0-9०-९]/.test(said(text))).map(({ text }) => text);
  assert.deepEqual(left, []);
});

test('tout le corpus : idempotence, et une phrase sans chiffre revient identique', () => {
  assertIdempotent(said, corpus);
  assertPlainUnchanged(said, corpus);
  // Et une phrase à chiffres change toujours : en hindi, aucun nombre ne reste en chiffres
  for (const { text } of corpus) {
    if (/\d/.test(text)) assert.notEqual(said(text), text);
  }
});

test('tout le corpus : texte dit non vide, en NFC, sans « undefined », « NaN » ni « null »', () => {
  // « null » n'est pas un mot hindi : sa présence serait une panne
  assertSpeakable(said, corpus);
  for (const { text } of corpus) {
    const spoken = said(text);
    assert.equal(spoken, spoken.normalize('NFC'), text);
  }
});

test('tout le corpus : hors des nombres, rien ne change (mots, ponctuation, espaces)', () => {
  const shape = text => text.replaceAll(/\d+/g, 'N');
  for (const { text } of corpus) {
    const pieces = shape(text).split('N');
    let rest = said(text);
    for (const piece of pieces) {
      const at = rest.indexOf(piece);
      assert.ok(at >= 0, `morceau perdu « ${piece} » dans : ${text}`);
      rest = rest.slice(at + piece.length);
    }
  }
});

test('chaque voisin d’un nombre dans le corpus a sa décision (corpus.mjs, NEIGHBOURS)', () => {
  const unknown = new Set();
  for (const { text } of corpus) {
    for (const { before: previous, after } of numberNeighbours(text)) {
      if (!NEIGHBOURS.has(previous)) unknown.add(previous);
      if (!NEIGHBOURS.has(after)) unknown.add(after);
    }
  }
  assert.deepEqual([...unknown], []);
});

test('hors de portée : le nombre reste en chiffres, et la fonction reste idempotente', () => {
  const cases = [
    ['10000 से', '10000 से'],
    ['9999 से', 'नौ हज़ार नौ सौ निन्यानवे से'],
    ['007', '007'],
    ['3,5 और 1.000', '3,5 और 1.000'],
    ['7वाँ सवाल', '7वाँ सवाल'],
    ['', ''],
  ];
  for (const [text, expected] of cases) {
    assert.equal(said(text.normalize('NFC')), expected.normalize('NFC'), text);
    assert.equal(said(said(text)), said(text), text);
  }
});

test('aucun accord à écouter : le cardinal hindi est invariable', () => {
  assert.equal(
    corpus.some(({ text }) => hasAgreement(text, 'hi')),
    false
  );
});

test('corpus : le texte dit, relu en chiffres, redonne les nombres de la phrase', () => {
  // Ce que Whisper écrit au mieux est le texte dit : la comparaison doit y retrouver la phrase
  for (const { text } of corpus) {
    const result = compareTranscript(text, said(text), 'hi');
    assert.equal(result.flagged, false, `${text} → ${said(text)} : ${JSON.stringify(result)}`);
    // « साठ » et « सत्तर » se relisent 7 et 17 : leur clé sonore est celle de « सात » et « सत्रह »
    const sameSound = words =>
      words
        .map(word => (/^\d+$/.test(word) ? word.replace(/60$/, '07').replace(/70$/, '17') : word))
        .map(word => (/^\d+$/.test(word) ? String(Number(word)) : word));
    assert.deepEqual(
      sameSound(normalizeForComparison(said(text), 'hi')),
      sameSound(normalizeForComparison(text, 'hi')),
      text
    );
  }
});

test('un nombre hindi entendu différent est signalé', () => {
  assert.equal(
    compareTranscript('7 गुणा 8 बराबर 56', 'सात गुणा आठ बराबर छप्पन', 'hi').flagged,
    false
  );
  assert.equal(
    compareTranscript('7 गुणा 8 बराबर 56', 'सात गुणा आठ बराबर पचपन', 'hi').flagged,
    true
  );
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
