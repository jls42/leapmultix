/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Relecture d'une phrase japonaise (scripts/voice/said/ja-read.mjs) et comparaison d'un clip
// japonais à sa transcription (scripts/voice/transcript-compare.mjs). Les transcriptions sont
// celles que Whisper a écrites pour les clips de Sulafat, le 7/12/2026.
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { foldJapanese, kanjiValue, splitJapanese } from '../../scripts/voice/said/ja-read.mjs';
import {
  compareTranscript,
  normalizeForComparison,
  secondListenings,
  STRICT_LANGS,
} from '../../scripts/voice/transcript-compare.mjs';

const flagged = (expected, heard) => compareTranscript(expected, heard, 'ja').flagged;

test('nombre en kanji : sa valeur', () => {
  assert.equal(kanjiValue('一'), 1);
  assert.equal(kanjiValue('十'), 10);
  assert.equal(kanjiValue('二十一'), 21);
  assert.equal(kanjiValue('百八'), 108);
  assert.equal(kanjiValue('千二百三十四'), 1234);
});

test('écriture commune : pleine largeur ramenée, kanji en chiffres devant un compteur seulement', () => {
  assert.equal(foldJapanese('１０羽'), '10羽');
  assert.equal(foldJapanese('そこへ二羽とんできた'), 'そこへ2羽とんできた');
  assert.equal(foldJapanese('一の段'), '1の段');
  assert.equal(foldJapanese('もう一回やってみよう'), 'もう1回やってみよう');
  assert.equal(foldJapanese('十グループ'), '10グループ');
  // « 一番 » et « 一緒 » sont des mots, pas des nombres
  assert.equal(foldJapanese('今までで一番楽しく'), '今までで一番楽しく');
  assert.equal(foldJapanese('一緒に'), '一緒に');
});

test('découpage : un nombre d’un seul tenant, chaque autre caractère à part', () => {
  assert.deepEqual(splitJapanese('えだに鳥が10羽'), ['え', 'だ', 'に', '鳥', 'が', '10', '羽']);
  assert.deepEqual(splitJapanese('2015は10で'), ['2015', 'は', '10', 'で']);
  assert.deepEqual(splitJapanese(''), []);
});

test('la phrase et sa transcription donnent les mêmes mots', () => {
  const same = (expected, heard) =>
    assert.deepEqual(
      compareTranscript(expected, heard, 'ja').similarity,
      1,
      `${expected} / ${heard}`
    );
  same('7 かける 4 は 29', '7×4は29。');
  same('20 ひく 16 は 3', '20-16は3');
  same('36 わる 9 は いくつ？', '36÷9はいくつ?');
  same('12 わる 2 は いくつ？', '12割2はいくつ?');
  same('81 わる いくつで 9 になる？', '81割、いくつで9になる?');
  same('2 たす 5 は 5', '2足す5は5');
  same('345は3でわりきれる', '345は3で割り切れる。');
  same('2015は10でわりきれる', '2,015は10で割り切れる。');
  same('1000は10でわりきれる', '線は10で割り切れる。');
  same('8のだん', '八の段。');
  same('そう、0！', 'そう、ゼロ');
  same('ざんねん！ せいかいは38だよ。', '残念。正解は38だよ。');
  same('はっけんモード', '発見モード');
  same('もう一回やってみよう！', 'もう1回やってみよう。');
  same(
    'ふうせんが17こあるよ。6こわれると、のこりは何こ？',
    '風船が17個あるよ。6個割れると残りは何個?'
  );
  assert.deepEqual(normalizeForComparison('１０ ひく ８ は ２', 'ja'), [
    '10',
    'ひ',
    'く',
    '8',
    'は',
    '2',
  ]);
});

/** Phrase, transcription, signalée ou non */
const CASES = [
  ['7 かける 4 は 29', '7×4は29。', false],
  [
    'えだに鳥が10羽とまっているよ。そこへ2羽とんできたよ。鳥はぜんぶで何羽？',
    '枝に鳥が10羽止まっているよ そこへ二羽飛んできたよ 鳥は全部で何羽?',
    false,
  ],
  [
    'こんにちは！算数のうちゅうへ、すごいぼうけんにしゅっぱつだ！',
    'こんにちは 算数の宇宙へすごい冒険に出発だ',
    false,
  ],
  // Un nombre décalé, en moins, en trop
  ['7 かける 4 は 29', '7×4は28。', true],
  ['20 ひく 16 は 3', '20-16破産。', true],
  ['30 ひく 26 は いくつ？', '30-20億はいくつ?', true],
  ['そう、4！', 'そう、4、4', true],
  // Un mot de calcul pour un autre : les nombres sont justes, la ressemblance reste haute
  ['15 たす 10 は いくつ？', '15-10はいくつ?', true],
  ['7 かける 8 は 56', '7わる8は56', true],
  ['11 たす 10 は 21', '11です。10は21。', true],
  // Un compteur que Whisper n'a pas entendu comme un nombre
  [
    'えんぴつが12本あるよ。友だちに10本あげると、のこりは何本？',
    '鉛筆が10に本あるよ 友達に10本あげると残りは何本?',
    true,
  ],
  // Une phrase sans nombre trop éloignée
  ['おみごと！', 'おにごっこ', true],
];

test.each(CASES)('« %s » entendu « %s » : signalé %s', (expected, heard, wanted) => {
  assert.equal(flagged(expected, heard), wanted);
});

test('les mots de calcul se comparent à part, quelle que soit leur écriture', () => {
  const operators = (expected, heard) => compareTranscript(expected, heard, 'ja').operatorsMatch;
  assert.equal(operators('7 かける 4 は 29', '7×4は29。'), true);
  assert.equal(operators('2 たす 5 は 5', '2足す5は5'), true);
  assert.equal(operators('12 わる 2 は いくつ？', '12割2はいくつ?'), true);
  assert.equal(operators('15 たす 10 は いくつ？', '15-10はいくつ?'), false);
  assert.equal(operators('7 かける 8 は 56', '7わる8は56'), false);
  assert.equal(operators('7 かける 8 は 56', '7、8は56'), false);
});

test('le japonais est au contrôle strict et a ses deux secondes écoutes', () => {
  assert.ok(STRICT_LANGS.ja);
  const listenings = secondListenings('ja');
  assert.deepEqual(
    listenings.map(({ name }) => name),
    ['silence', 'vocabulaire']
  );
  // Le vocabulaire donné à Whisper ne contient aucune phrase du jeu : des mots et des nombres
  assert.doesNotMatch(listenings.at(1).prompt, /いくつ？|だよ|よ。/u);
});
