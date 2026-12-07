/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Texte dit en japonais (scripts/voice/said/ja.mjs), par la porte de saidText.
// Les attendus des exemples sont écrits à la main, d'après la langue, pas d'après la fonction.
// Le corpus est le vrai (buildCorpus('ja') de la copie de travail, lue seule).
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { buildCorpus } from '../../scripts/voice/corpus.mjs';
import { saidText } from '../../scripts/voice/said-text.mjs';

/** Le texte dit passe par la porte commune : c'est elle que generate.mjs appelle */
const said = text => saidText(text, 'ja');
const corpus = buildCorpus('ja');
const phrases = new Set(corpus.map(({ text }) => text));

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

/** Phrases par famille, dans l'ordre du corpus */
function byFamily(corpus) {
  const families = new Map();
  for (const { family, text } of corpus) {
    if (!families.has(family)) families.set(family, []);
    families.get(family).push(text);
  }
  return families;
}

/** [famille, phrase du corpus, texte dit attendu] */
const EXAMPLES = [
  // Égalités : nombre seul, « は » recollé au nombre qui le précède
  ['vrai ou faux', '1 かける 1 は 0', '1 かける 1 は 0'],
  ['vrai ou faux', '4 かける 2 は 8', '4 かける 2 は 8'],
  ['vrai ou faux', '64 わる 8 は 6', '64 わる 8 は 6'],
  ['vrai ou faux', '8 たす 6 は 15', '8 たす 6 は 15'],
  ['vrai ou faux', '17 ひく 12 は 7', '17 ひく 12 は 7'],
  ['question', '7 かける 8 は いくつ？', '7 かける 8 は いくつ？'],
  ['question', '14 たす 13 は いくつ？', '14 たす 13 は いくつ？'],
  ['question', '43 ひく 43 は いくつ？', '43 ひく 43 は いくつ？'],
  ['question', '50 わる 10 は いくつ？', '50 わる 10 は いくつ？'],
  ['question courte', '9 わる 9 は？', '9 わる 9 は？'],
  ['question courte', '3 たす 6 は？', '3 たす 6 は？'],
  ['question courte', '9 かける 9 は？', '9 かける 9 は？'],
  // À trou : pas de « は », rien ne se recolle
  ['question à trou', '4 かける いくつで 20 になる？', '4 かける いくつで 20 になる？'],
  ['question à trou', '10 ひく いくつで 9 になる？', '10 ひく いくつで 9 になる？'],
  ['question à trou', '64 わる いくつで 8 になる？', '64 わる いくつで 8 になる？'],
  // Divisibilité : « は » déjà collé reste collé ; le second nombre est séparé par une espace
  ['divisibilité', '2213は3でわりきれる', '2213は3でわりきれる'],
  ['divisibilité', '1000は10でわりきれる', '1000は10でわりきれる'],
  ['divisibilité', '345は2でわりきれる', '345は2でわりきれる'],
  ['divisibilité', '1632は3でわりきれる', '1632は3でわりきれる'],
  // Découverte : égalité, nom d'une table (lecture du calcul : よん, なな, きゅう), niveau
  ['découverte', '108 わる 12 は 9', '108 わる 12 は 9'],
  ['découverte', '48 ひく 47 は 1', '48 ひく 47 は 1'],
  ['découverte', '7のだん', '7のだん'],
  ['découverte', '4のだん', '4のだん'],
  ['découverte', '9のだん', '9のだん'],
  ['découverte', '10のだん', '10のだん'],
  ['découverte', 'たし算, かんたん', 'たし算, かんたん'],
  // Énoncés : compteurs こ, 人, 回, 本, 羽 ; グループ et マス sans compteur ; « 何 » + compteur
  [
    'énoncé',
    'りんごが5こずつ入ったはこが、4こあるよ。りんごはぜんぶで何こ？',
    'りんごが ごこずつ入ったはこが、よんこ あるよ。りんごはぜんぶで なんこ？',
  ],
  [
    'énoncé',
    'りんごが6こずつ入ったはこが、8こあるよ。りんごはぜんぶで何こ？',
    'りんごが ろっこずつ入ったはこが、はっこ あるよ。りんごはぜんぶで なんこ？',
  ],
  [
    'énoncé',
    '10人ずつのグループを、10グループつくったよ。子どもはぜんぶで何人？',
    'じゅうにんずつのグループを、10グループつくったよ。子どもはぜんぶで なんにん？',
  ],
  [
    'énoncé',
    '1人ずつのグループを、2グループつくったよ。子どもはぜんぶで何人？',
    'ひとりずつのグループを、ふたグループつくったよ。子どもはぜんぶで なんにん？',
  ],
  [
    'énoncé',
    '2人のグループを、1グループつくったよ。子どもはぜんぶで何人？',
    'ふたりのグループを、ひとグループつくったよ。子どもはぜんぶで なんにん？',
  ],
  [
    'énoncé',
    '4人ずつのグループを、3グループつくったよ。子どもはぜんぶで何人？',
    'よにんずつのグループを、3グループつくったよ。子どもはぜんぶで なんにん？',
  ],
  [
    'énoncé',
    'ロケットが、7マスずつ7回ジャンプするよ。ぜんぶで何マスすすむ？',
    'ロケットが、7マスずつ ななかい ジャンプするよ。ぜんぶで なんマス すすむ？',
  ],
  [
    'énoncé',
    'ロケットが、8マスずつ10回ジャンプするよ。ぜんぶで何マスすすむ？',
    'ロケットが、8マスずつ じゅっかい ジャンプするよ。ぜんぶで なんマス すすむ？',
  ],
  [
    'énoncé',
    'えだに鳥が5羽とまっているよ。そこへ9羽とんできたよ。鳥はぜんぶで何羽？',
    'えだに鳥が ごわ とまっているよ。そこへ きゅうわ とんできたよ。鳥はぜんぶで なんわ？',
  ],
  [
    'énoncé',
    'えんぴつが16本あるよ。友だちに1本あげると、のこりは何本？',
    'えんぴつが じゅうろっぽん あるよ。友だちに いっぽん あげると、のこりは なんぼん？',
  ],
  [
    'énoncé',
    'えんぴつが9本あるよ。友だちに5本あげると、のこりは何本？',
    'えんぴつが きゅうほん あるよ。友だちに ごほん あげると、のこりは なんぼん？',
  ],
  [
    'énoncé',
    'ふうせんが11こあるよ。7こわれると、のこりは何こ？',
    'ふうせんが じゅういっこ あるよ。ななこ われると、のこりは なんこ？',
  ],
  [
    'énoncé',
    'キャンディが20こあるよ。10こ食べると、のこりは何こ？',
    'キャンディが にじゅっこ あるよ。じゅっこ 食べると、のこりは なんこ？',
  ],
  [
    'énoncé',
    '赤いビー玉が8こ、青いビー玉が3こあるよ。ビー玉はぜんぶで何こ？',
    '赤いビー玉が はっこ、青いビー玉が さんこ あるよ。ビー玉はぜんぶで なんこ？',
  ],
  [
    'énoncé',
    'かごにチョコレートが3こあるよ。そこへ1こ入れると、チョコレートはぜんぶで何こ？',
    'かごにチョコレートが さんこ あるよ。そこへ いっこ 入れると、チョコレートはぜんぶで なんこ？',
  ],
  // Corrections et bonnes réponses : le nombre collé à « は » ou à « 、 »
  ['erreur', 'ざんねん！ せいかいは8だよ。', 'ざんねん！ せいかいは8だよ。'],
  ['erreur', 'ざんねん！ せいかいは0だよ。', 'ざんねん！ せいかいは0だよ。'],
  ['erreur', 'ざんねん！ せいかいは「まちがい」だよ。', 'ざんねん！ せいかいは「まちがい」だよ。'],
  ['bonne réponse', 'そう、42！', 'そう、42！'],
  ['bonne réponse', 'そう、0！', 'そう、0！'],
  // Phrases sans chiffre : inchangées (« 一回 », « 一番 » en kanji ne sont pas touchés)
  ['phrase fixe', 'もう一回やってみよう！', 'もう一回やってみよう！'],
  ['phrase fixe', 'ライフがへったよ', 'ライフがへったよ'],
  ['bravo', 'やったね、せいかい！', 'やったね、せいかい！'],
  [
    'bienvenue',
    'やっほー！いっしょに、今までで一番楽しく学ぼう！',
    'やっほー！いっしょに、今までで一番楽しく学ぼう！',
  ],
  ['annonce', 'タイムアタック', 'タイムアタック'],
  ['annonce', 'クイズモード', 'クイズモード'],
];

test('exemples écrits à la main : au moins 40, tous du corpus, chaque famille présente', () => {
  assert.ok(EXAMPLES.length >= 40, `${EXAMPLES.length} exemples`);
  const families = new Set(EXAMPLES.map(([family]) => family));
  for (const family of byFamily(corpus).keys())
    assert.ok(families.has(family), `famille ${family}`);
  for (const [family, text] of EXAMPLES) {
    assert.ok(phrases.has(text), `absente du corpus : ${text}`);
    assert.ok(
      byFamily(corpus).get(family).includes(text),
      `${text} n'est pas de la famille ${family}`
    );
  }
});

test('exemples écrits à la main : le texte dit est celui attendu', () => {
  for (const [, text, expected] of EXAMPLES) assert.equal(said(text), expected, text);
});

test('compteur : la fin du nombre change, le compteur se dit avec lui', () => {
  assert.equal(said('1こ 6こ 8こ 10こ 100こ'), 'いっこ ろっこ はっこ じゅっこ ひゃっこ');
  assert.equal(said('1回 6回 10回'), 'いっかい ろっかい じゅっかい');
  assert.equal(said('1人 2人 4人 14人'), 'ひとり ふたり よにん じゅうよにん');
  assert.equal(said('1本 3本 6本 8本 10本'), 'いっぽん さんぼん ろっぽん はっぽん じゅっぽん');
  assert.equal(said('1羽 3羽 6羽'), 'いちわ さんわ ろくわ');
  // Pas de compteur : le nombre reste en chiffres
  assert.equal(said('1マス 6グループ 8のだん'), 'ひとマス 6グループ 8のだん');
  // Un et deux se comptent à la japonaise devant マス et グループ, pas au-delà ni devant のだん
  assert.equal(said('2マス 3マス 11マス 12マス'), 'ふたマス 3マス 11マス 12マス');
  assert.equal(said('1グループ 2グループ 21グループ'), 'ひとグループ ふたグループ 21グループ');
  assert.equal(said('1のだん 2のだん'), '1のだん 2のだん');
});

test('nombre seul : il reste en chiffres, avec ce qui l’entoure', () => {
  for (const text of ['8 は 56', '8 は？', '8 は', '8 はこ', '8は3で', '0', 'そう、0！', '7のだん'])
    assert.equal(said(text), text);
  // Un hiragana qui n'est pas un compteur ne change rien non plus
  assert.equal(said('4 かける 7 は いくつ？'), '4 かける 7 は いくつ？');
});

test('« 18こ » s’écrit « 18個 » : en hiragana, la voix lisait son « は » en particule', () => {
  assert.equal(said('ふうせんが18こあるよ。'), 'ふうせんが18個 あるよ。');
  assert.equal(said('18こ、28こ'), '18個、28個');
  // 8 seul garde « はっこ », et les autres compteurs de 18 leur hiragana
  assert.equal(said('8こ 18本'), 'はっこ じゅうはっぽん');
  assert.equal(said(said('ふうせんが18こあるよ。')), said('ふうせんが18こあるよ。'));
});

test('« 11 » en tête de phrase s’écrit « 十一 » : en chiffres, la voix le disait parfois à l’anglaise', () => {
  assert.equal(said('11 ひく 4 は 5'), '十一 ひく 4 は 5');
  assert.equal(said('11 たす 13 は いくつ？'), '十一 たす 13 は いくつ？');
  // Ailleurs qu'en tête, collé à la suite, ou un autre nombre : en chiffres
  assert.equal(said('21 ひく 11 は 10'), '21 ひく 11 は 10');
  assert.equal(said('11のだん'), '11のだん');
  assert.equal(said('110 ひく 4 は 106'), '110 ひく 4 は 106');
  assert.equal(said('十一 ひく 4 は 5'), '十一 ひく 4 は 5');
});

test('espace devant un nombre collé à une lettre, pas après la ponctuation ni une espace', () => {
  assert.equal(said('せいかいは8こだよ。'), 'せいかいは はっこ だよ。');
  assert.equal(said('せいかいは8だよ。'), 'せいかいは8だよ。');
  assert.equal(said('ずつ7回'), 'ずつ ななかい');
  assert.equal(said('、4こ'), '、よんこ');
  assert.equal(said('。12こ'), '。じゅうにこ');
  assert.equal(said('そう、42こ！'), 'そう、よんじゅうにこ！');
  assert.equal(said('ひく 12本'), 'ひく じゅうにほん');
});

test('espace après un compteur suivi d’un mot, sauf « ずつ » et « の »', () => {
  assert.equal(said('鳥が2羽とまっている'), '鳥が にわ とまっている');
  assert.equal(said('7こわれると'), 'ななこ われると');
  assert.equal(said('5こずつ入った'), 'ごこずつ入った');
  assert.equal(said('3人の友だち'), 'さんにんの友だち');
  assert.equal(said('8こ、'), 'はっこ、');
  // Sans compteur, le nombre reste collé à ce qui suit
  assert.equal(said('8だよ 3でわりきれる 7マス'), '8だよ 3でわりきれる 7マス');
  assert.equal(said('一人何こもらえる？'), '一人 なんこ もらえる？');
});

test('« 何 » + compteur s’écrit comme il se dit ; « 何 » seul ne change pas', () => {
  assert.equal(said('ぜんぶで何こ？'), 'ぜんぶで なんこ？');
  assert.equal(said('ぜんぶで何人？'), 'ぜんぶで なんにん？');
  assert.equal(said('何羽 何本 何マス'), 'なんわ なんぼん なんマス');
  assert.equal(said('今日は何であそぶ？'), '今日は何であそぶ？');
});

test('hors de portée : le nombre reste en chiffres', () => {
  assert.equal(said('10000こ'), '10000こ');
  assert.equal(said('9999こ'), 'きゅうせんきゅうひゃくきゅうじゅうきゅうこ');
  assert.equal(said('12345 は 5'), '12345 は 5');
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
  for (const { text } of corpus) {
    const once = said(text);
    assert.equal(said(once), once, text);
  }
});

test('tout le corpus : une phrase sans chiffre revient identique', () => {
  const plain = corpus.filter(({ text }) => !/\d/u.test(text));
  assert.ok(plain.length >= 30, `${plain.length} phrases sans chiffre`);
  for (const { text } of plain) assert.equal(said(text), text);
});

test('tout le corpus : ni texte vide, ni « undefined », « NaN », « null »', () => {
  for (const { text } of corpus) {
    const spoken = said(text);
    assert.ok(spoken.trim().length > 0, text);
    assert.doesNotMatch(spoken, /undefined|NaN|null/u, text);
  }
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
