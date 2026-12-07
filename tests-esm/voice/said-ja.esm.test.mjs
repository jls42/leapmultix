/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Texte dit en japonais (scripts/voice/said/ja.mjs), par la porte de saidText.
// Les attendus des exemples sont écrits à la main, d'après la langue, pas d'après la fonction.
// Le corpus est le vrai (buildCorpus('ja') de la copie de travail, lue seule). Les attendus
// vivent dans tests-esm/voice/fixtures/said-ja.json.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import {
  assertExamplesCoverCorpus,
  assertIdempotent,
  assertPlainUnchanged,
  assertSaid,
  assertSpeakable,
  saidLanguage,
} from '../helpers/said-checks.mjs';
import { expectedTables } from '../helpers/voice-expected.mjs';

const { said, corpus } = saidLanguage('ja');
const TABLES = expectedTables('said-ja');

/**
 * Ce qui suit un nombre, classé : chaque entrée dit la décision prise dans said.mjs.
 * Un voisin qui ne correspond à aucune entrée ressort « SANS DÉCISION ».
 */
const AFTER_RULES = [
  [/^こ/u, 'こ : compteur 個 (いっこ, ろっこ, はっこ, じゅっこ)'],
  [/^回/u, '回 : compteur (いっかい, じゅっかい)'],
  [/^人/u, '人 : compteur (ひとり, ふたり, よにん)'],
  [/^本/u, '本 : compteur (いっぽん, さんぼん, ろっぽん)'],
  [/^羽/u, '羽 : compteur (さんわ, ろくわ)'],
  [/^ は(?=[ ？]|$)/u, '␠は : le nombre reste en chiffres'],
  [/^のだん/u, 'のだん : le nombre reste en chiffres (7のだん)'],
  [/^グループ/u, 'グループ : ひと, ふた, puis en chiffres (3グループ)'],
  [/^マス/u, 'マス : ひと, ふた, puis en chiffres (8マス)'],
  [/^ (かける|たす|ひく|わる)/u, '␠かける ␠たす ␠ひく ␠わる : en chiffres'],
  [/^ になる/u, '␠になる : en chiffres'],
  [/^は/u, 'は collé (divisibilité) : en chiffres'],
  [/^でわりきれる/u, 'でわりきれる : en chiffres'],
  [/^だよ/u, 'だよ : en chiffres'],
  [/^！/u, '！ : en chiffres'],
  [/^$/u, 'fin de phrase : en chiffres'],
];

/** Ce qui précède un nombre, classé de même */
const BEFORE_RULES = [
  [/^$/u, 'début de phrase : rien'],
  [/ $/u, 'espace : rien'],
  [/[、。]$/u, '、 ou 。 : rien'],
  [/\p{L}$/u, 'lettre collée : une espace devant le nombre s’il est dit avec son compteur'],
];

/** Décision pour un voisin, ou « SANS DÉCISION » */
function decisionFor(context, rules) {
  const rule = rules.find(([pattern]) => pattern.test(context));
  return rule ? rule.at(1) : `SANS DÉCISION : « ${context.slice(0, 6)} »`;
}

/** Compte, pour tout le corpus, les décisions prises après et avant chaque nombre */
function neighbours(corpus) {
  const after = new Map();
  const before = new Map();
  const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const { text } of corpus) {
    for (const match of text.matchAll(/\d+/gu)) {
      count(after, decisionFor(text.slice(match.index + match.at(0).length), AFTER_RULES));
      count(before, decisionFor(text.slice(0, match.index), BEFORE_RULES));
    }
  }
  return { after, before };
}

/** [famille, phrase du corpus, texte dit attendu] */
const EXAMPLES = TABLES.take('examples');
/** Hors du corpus, un tableau par test : [phrase, texte dit attendu] */
const COUNTERS = TABLES.take('counters');
const EIGHTEEN = TABLES.take('eighteen');
const LEADING_ELEVEN = TABLES.take('leadingEleven');
const GAP_BEFORE = TABLES.take('gapBefore');
const GAP_AFTER = TABLES.take('gapAfter');
const HOW_MANY = TABLES.take('howMany');
const OUT_OF_RANGE = TABLES.take('outOfRange');

test('exemples écrits à la main : au moins 40, tous du corpus, chaque famille présente', () => {
  assertExamplesCoverCorpus(
    EXAMPLES.map(([family, text]) => ({ family, text })),
    corpus
  );
});

test('exemples écrits à la main : le texte dit est celui attendu', () => {
  assertSaid(
    said,
    EXAMPLES.map(([, text, expected]) => [text, expected])
  );
});

test('compteur : la fin du nombre change, le compteur se dit avec lui', () => {
  assertSaid(said, COUNTERS);
});

test('nombre seul : il reste en chiffres, avec ce qui l’entoure', () => {
  for (const text of ['8 は 56', '8 は？', '8 は', '8 はこ', '8は3で', '0', 'そう、0！', '7のだん'])
    assert.equal(said(text), text);
  // Un hiragana qui n'est pas un compteur ne change rien non plus
  assert.equal(said('4 かける 7 は いくつ？'), '4 かける 7 は いくつ？');
});

test('« 18こ » s’écrit « 18個 » : en hiragana, la voix lisait son « は » en particule', () => {
  assertSaid(said, EIGHTEEN);
  assert.equal(said(said('ふうせんが18こあるよ。')), said('ふうせんが18こあるよ。'));
});

test('« 11 » en tête de phrase s’écrit « 十一 » : en chiffres, la voix le disait parfois à l’anglaise', () => {
  assertSaid(said, LEADING_ELEVEN);
});

test('espace devant un nombre collé à une lettre, pas après la ponctuation ni une espace', () => {
  assertSaid(said, GAP_BEFORE);
});

test('espace après un compteur suivi d’un mot, sauf « ずつ » et « の »', () => {
  assertSaid(said, GAP_AFTER);
});

test('« 何 » + compteur s’écrit comme il se dit ; « 何 » seul ne change pas', () => {
  assertSaid(said, HOW_MANY);
});

test('hors de portée : le nombre reste en chiffres', () => {
  assertSaid(said, OUT_OF_RANGE);
});

test('tout le corpus : plus aucun nombre en chiffres devant un compteur', () => {
  const COUNTED_IN_DIGITS = /[0-9０-９][こ回人本羽]|(?<![0-9])[12](?:マス|グループ)/u;
  const left = corpus
    .map(({ text }) => said(text))
    .filter(spoken => COUNTED_IN_DIGITS.test(spoken));
  assert.deepEqual(left, []);
  // Et les nombres seuls sont bien restés : la plupart des phrases gardent leurs chiffres
  const kept = corpus.filter(({ text }) => /\d/u.test(text) && said(text) === text);
  assert.ok(kept.length >= 7000, `${kept.length} phrases à nombres seuls inchangées`);
});

test('tout le corpus : idempotence', () => {
  assertIdempotent(said, corpus);
});

test('tout le corpus : une phrase sans chiffre revient identique', () => {
  const plain = assertPlainUnchanged(said, corpus);
  assert.ok(plain >= 30, `${plain} phrases sans chiffre`);
});

test('tout le corpus : ni texte vide, ni « undefined », « NaN », « null »', () => {
  assertSpeakable(said, corpus);
});

test('tout le corpus : hors des nombres à compteur et de « 何 », rien ne change', () => {
  // Ce que said() réécrit : un nombre avec son compteur, un ou deux devant マス et グループ,
  // et « 何 » + compteur.
  // Tout le reste de la phrase doit se retrouver tel quel, dans l'ordre, dans le texte dit.
  const REWRITTEN =
    /^11(?= )|\d+[こ回人本羽]|(?<!\d)[12](?=マス|グループ)|何(?:こ|人|羽|本|マス)/gu;
  for (const { text } of corpus) {
    const spoken = said(text);
    let from = 0;
    for (const kept of text
      .split(REWRITTEN)
      .map(part => part.trim())
      .filter(Boolean)) {
      const at = spoken.indexOf(kept, from);
      assert.ok(at >= from, `« ${kept} » perdu ou déplacé dans « ${spoken} »`);
      from = at + kept.length;
    }
    // Rien n'est ajouté non plus, sinon des hiragana (les nombres dits) et des espaces
    const added = spoken.length - text.replaceAll(REWRITTEN, '').length;
    assert.ok(added >= 0, text);
    const letters = t => [...t.replaceAll(/[\p{Script=Hiragana}\s\d]/gu, '')].sort().join('');
    assert.equal(
      // « 18個 » et « 十一 » : les deux seuls kanji que said() ajoute
      letters(spoken.replaceAll(/(?<=\d)個/gu, '').replace(/^十一 /u, '')),
      letters(
        text.replaceAll(/(?<=\d)[回人本羽]|何(?=人|羽|本)|(?<=何)[人羽本]|何(?=こ|マス)/gu, '')
      ),
      text
    );
  }
});

test('aucun voisin de nombre sans décision', () => {
  const { after, before } = neighbours(corpus);
  const undecided = [...after.keys(), ...before.keys()].filter(rule =>
    rule.startsWith('SANS DÉCISION')
  );
  assert.deepEqual(undecided, []);
});

test('chaque tableau du fichier d’attendus sert à un test', () => {
  assert.deepEqual(TABLES.unused(), []);
});
