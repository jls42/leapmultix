/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Texte dit en coréen (scripts/voice/said/ko.mjs), par la porte de saidText, et sa relecture
// pour la comparaison avec Whisper (scripts/voice/said/ko-read.mjs).
// Les textes dits attendus sont écrits à la main, d'après la langue, jamais produits par la
// fonction. Le corpus est le vrai (buildCorpus('ko') de la copie de travail, lue seule).
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { buildCorpus } from '../../scripts/voice/corpus.mjs';
import { hasAgreement, saidText } from '../../scripts/voice/said-text.mjs';
import { NATIVE_COUNTERS, SINO_COUNTERS } from '../../scripts/voice/said/ko.mjs';
import { soundKey } from '../../scripts/voice/said/ko-read.mjs';
import {
  compareTranscript,
  normalizeForComparison,
} from '../../scripts/voice/transcript-compare.mjs';

/** Le texte dit passe par la porte commune : c'est elle que generate.mjs appelle */
const said = text => saidText(text, 'ko');
const corpus = buildCorpus('ko');
const FAMILIES = new Map(corpus.map(phrase => [phrase.text, phrase.family]));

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
const EXAMPLES = new Map([
  // Règle 3, vrai ou faux : calcul et résultat en sino-coréen ; 0 = 영, 10 = 십 sans 일
  ['1 곱하기 1 답은 0', '일 곱하기 일, 답은 영.'],
  ['20 빼기 9 답은 10', '이십 빼기 구, 답은 십.'],
  ['6 곱하기 7 답은 44', '육 곱하기 칠, 답은 사십사.'],
  ['90 나누기 9 답은 12', '구십 나누기 구, 답은 십이.'],
  // Règle 3, question
  ['1 곱하기 1, 얼마일까요?', '일 곱하기 일, 얼마일까요?'],
  ['7 곱하기 8, 얼마일까요?', '칠 곱하기 팔, 얼마일까요?'],
  ['35 빼기 22, 얼마일까요?', '삼십오 빼기 이십이, 얼마일까요?'],
  ['96 나누기 8, 얼마일까요?', '구십육 나누기 팔, 얼마일까요?'],
  // Règle 3, question courte : la particule de thème (는 après une voyelle, 은 après une
  // consonne) vient du gabarit, résolue par le jeu
  ['1 곱하기 10은?', '일 곱하기 십은?'],
  ['6 곱하기 6은?', '육 곱하기 육은?'],
  ['20 빼기 12는?', '이십 빼기 십이는?'],
  ['36 나누기 9는?', '삼십육 나누기 구는?'],
  // Règle 3, question à trou : la particule (와 après une voyelle, 과 après une consonne) vient
  // de la phrase et ne change pas ; 30, 31 et 32 ne se confondent pas à l'oreille
  ['1 곱하기 얼마가 10과 같을까요?', '일 곱하기 얼마가 십과 같을까요?'],
  ['15 빼기 얼마가 7과 같을까요?', '십오 빼기 얼마가 칠과 같을까요?'],
  ['6 곱하기 얼마가 60과 같을까요?', '육 곱하기 얼마가 육십과 같을까요?'],
  ['5 곱하기 얼마가 30과 같을까요?', '오 곱하기 얼마가 삼십과 같을까요?'],
  ['8 곱하기 얼마가 32와 같을까요?', '팔 곱하기 얼마가 삼십이와 같을까요?'],
  ['19 빼기 얼마가 11과 같을까요?', '십구 빼기 얼마가 십일과 같을까요?'],
  // Règle 3, divisibilité : centaines et milliers, 천 et 백 sans 일
  ['1000 나누기 10, 나누어떨어져요', '천 나누기 십, 나누어떨어져요'],
  ['2015 나누기 10, 나누어떨어져요', '이천십오 나누기 십, 나누어떨어져요'],
  ['345 나누기 5, 나누어떨어져요', '삼백사십오 나누기 오, 나누어떨어져요'],
  // Règle 3, découverte : égalité montrée
  ['108 나누기 12 답은 9', '백팔 나누기 십이, 답은 구.'],
  ['27 더하기 7 답은 34', '이십칠 더하기 칠, 답은 삼십사.'],
  ['36 빼기 23 답은 13', '삼십육 빼기 이십삼, 답은 십삼.'],
  // Règle 2, découverte : la table, sino-coréen et espace (« 일곱 단 » serait faux)
  ['7단', '칠 단'],
  ['1단', '일 단'],
  ['10단', '십 단'],
  // Sans chiffre : inchangé
  ['뺄셈, 어려움', '뺄셈, 어려움'],
  // Règle 1, énoncés : série native courte devant le compteur, espace ajoutée
  [
    '10모둠에 어린이가 10명씩 있어요. 어린이는 모두 몇 명일까요?',
    '열 모둠에 어린이가 열 명씩 있어요. 어린이는 모두 몇 명일까요?',
  ],
  [
    '상자 1개에 사과가 1개씩 들어 있어요. 사과는 모두 몇 개일까요?',
    '상자 한 개에 사과가 한 개씩 들어 있어요. 사과는 모두 몇 개일까요?',
  ],
  [
    '2모둠에 어린이가 3명씩 있어요. 어린이는 모두 몇 명일까요?',
    '두 모둠에 어린이가 세 명씩 있어요. 어린이는 모두 몇 명일까요?',
  ],
  [
    '로켓이 4번 뛰어요. 한 번에 2칸씩 가요. 모두 몇 칸을 갔을까요?',
    '로켓이 네 번 뛰어요. 한 번에 두 칸씩 가요. 모두 몇 칸을 갔을까요?',
  ],
  [
    '바구니에 초콜릿이 10개 있어요. 여기에 7개를 더 넣었어요. 초콜릿은 모두 몇 개일까요?',
    '바구니에 초콜릿이 열 개 있어요. 여기에 일곱 개를 더 넣었어요. 초콜릿은 모두 몇 개일까요?',
  ],
  [
    '나뭇가지에 새가 3마리 있어요. 조금 뒤에 10마리가 더 날아왔어요. 새는 모두 몇 마리일까요?',
    '나뭇가지에 새가 세 마리 있어요. 조금 뒤에 열 마리가 더 날아왔어요. 새는 모두 몇 마리일까요?',
  ],
  [
    '빨간 구슬이 5개, 파란 구슬이 6개 있어요. 구슬은 모두 몇 개일까요?',
    '빨간 구슬이 다섯 개, 파란 구슬이 여섯 개 있어요. 구슬은 모두 몇 개일까요?',
  ],
  [
    '사탕이 20개 있어요. 그중에서 14개를 먹었어요. 사탕은 몇 개 남았을까요?',
    '사탕이 스무 개 있어요. 그중에서 열네 개를 먹었어요. 사탕은 몇 개 남았을까요?',
  ],
  [
    '풍선이 11개 있어요. 그중에서 9개가 터졌어요. 풍선은 몇 개 남았을까요?',
    '풍선이 열한 개 있어요. 그중에서 아홉 개가 터졌어요. 풍선은 몇 개 남았을까요?',
  ],
  [
    '연필이 17자루 있어요. 친구에게 2자루를 줬어요. 연필은 몇 자루 남았을까요?',
    '연필이 열일곱 자루 있어요. 친구에게 두 자루를 줬어요. 연필은 몇 자루 남았을까요?',
  ],
  [
    '연필이 18자루 있어요. 친구에게 13자루를 줬어요. 연필은 몇 자루 남았을까요?',
    '연필이 열여덟 자루 있어요. 친구에게 열세 자루를 줬어요. 연필은 몇 자루 남았을까요?',
  ],
  // Phrases fixes, bravos, annonces, accueil : aucun chiffre, rien ne change
  ['앗! 정답은 쏘면 안 돼요.', '앗! 정답은 쏘면 안 돼요.'],
  ['목소리를 껐어요', '목소리를 껐어요'],
  ['대단해요!', '대단해요!'],
  ['타임어택 모드', '타임어택 모드'],
  [
    '안녕하세요! 저를 골라 줘서 고마워요. 우리 같이 신나게 놀아요!',
    '안녕하세요! 저를 골라 줘서 고마워요. 우리 같이 신나게 놀아요!',
  ],
  // Règle 3, bonne réponse : un nombre seul reste sino-coréen (jamais 하나 ni 한 pour 1)
  ['맞아요, 0!', '맞아요, 영!'],
  ['맞아요, 1!', '맞아요, 일!'],
  ['맞아요, 36!', '맞아요, 삼십육!'],
  // Règle 3, erreur
  ['아쉬워요! 정답은 35!', '아쉬워요! 정답은 삼십오!'],
  ['아쉬워요! 정답은 90!', '아쉬워요! 정답은 구십!'],
  ['아쉬워요! 이건 맞는 말이에요.', '아쉬워요! 이건 맞는 말이에요.'],
]);

test('au moins 40 exemples, tous tirés du corpus, toutes les familles', () => {
  assert.ok(EXAMPLES.size >= 40, `${EXAMPLES.size} exemples`);
  for (const text of EXAMPLES.keys()) assert.ok(FAMILIES.has(text), `hors corpus : ${text}`);
  const covered = new Set([...EXAMPLES.keys()].map(text => FAMILIES.get(text)));
  const all = new Set(FAMILIES.values());
  assert.deepEqual(
    [...all].filter(family => !covered.has(family)),
    []
  );
});

test('exemples écrits à la main', () => {
  for (const [text, expected] of EXAMPLES) assert.equal(said(text), expected, text);
});

test('hors du corpus : compteurs au-delà de 20 et de 99, hors de portée', () => {
  assert.equal(said('사탕이 21개 있어요.'), '사탕이 스물한 개 있어요.');
  // Au-delà de 99, la lecture sino-coréenne domine, même devant un compteur
  assert.equal(said('어린이가 101명 있어요.'), '어린이가 백일 명 있어요.');
  assert.equal(said('사탕이 144개'), '사탕이 백사십사 개');
  assert.equal(said('12단'), '십이 단');
  // Au-delà de 9 999 : numberWords ne sait pas, le nombre reste en chiffres, compteur compris
  assert.equal(said('10000 나누기 10'), '10000 나누기 십');
  assert.equal(said('사탕이 12345개'), '사탕이 12345개');
});

test('la pause avant « 답은 » ne touche que l’égalité dite', () => {
  assert.equal(said('7 곱하기 8 답은 56'), '칠 곱하기 팔, 답은 오십육.');
  // « 정답은 » n'est pas « 답은 » ; une phrase qui ne finit pas par le résultat reste telle quelle
  assert.equal(said('아쉬워요! 정답은 35!'), '아쉬워요! 정답은 삼십오!');
  assert.equal(said('앗! 정답은 쏘면 안 돼요.'), '앗! 정답은 쏘면 안 돼요.');
  assert.equal(
    said('1을 곱할 때: 답은 언제나 그 수 그대로예요.'),
    '일을 곱할 때: 답은 언제나 그 수 그대로예요.'
  );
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
  for (const { text } of corpus) {
    const spoken = said(text);
    assert.equal(said(spoken), spoken, text);
    if (!/\d/.test(text)) assert.equal(spoken, text);
  }
});

test('corpus : ni vide, ni « undefined », « NaN », « null »', () => {
  for (const { text } of corpus) {
    const spoken = said(text);
    assert.ok(spoken.trim().length > 0, text);
    assert.ok(!/undefined|NaN|null/.test(spoken), `${text} → ${spoken}`);
  }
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
const HEARD = [
  // Pannes : un autre nombre, un nombre avalé, un autre mot de calcul
  ['1 곱하기 얼마가 10과 같을까요?', '1 곱하기 얼마가 11과 같을까요?', true],
  ['8 곱하기 얼마가 32와 같을까요?', '8 곱하기 얼마가 30과 같을까요?', true],
  [
    '사탕이 20개 있어요. 그중에서 14개를 먹었어요.',
    '사탕이 스무 개 있어요. 그중에서 열세 개를 먹었어요.',
    true,
  ],
  ['7 곱하기 8 답은 56', '7 더하기 8 답은 56', true],
  ['맞아요, 2!', '맞아요.', true],
  ['맞아요, 0!', '맞아요, 형.', true],
  // Une syllabe fausse dans une annonce courte, un mot de trop : contrôle strict
  ['모험 모드', '모험 모델', true],
  ['덧셈, 쉬움', '받셈 쉬움', true],
  ['7 곱하기 8, 얼마일까요?', '7 곱하기 8 얼마일까요 여러분', true],
  // Écritures de Whisper relevées sur les clips de Sulafat, sans défaut de voix
  // « 일 곱하기 » et « 일곱 하기 » sont les mêmes sons : seule la coupe des mots change
  ['1 곱하기 7?', '일곱 하기 칠', false],
  ['7 곱하기 8 답은 56', '7 곱하기 8. 답은 56.', false],
  ['7 곱하기 8, 얼마일까요?', '7x8 얼마일까요?', false],
  ['7041 나누기 3, 나누어떨어져요', '7,041 나누기 3 나누어 떨어져요.', false],
  ['19 빼기 얼마가 11과 같을까요?', '19 빼기 얼마가 10일과 같을까요?', false],
  ['20 빼기 얼마가 12와 같을까요?', '20 빼기 얼마가 10이와 같을까요?', false],
  ['7 곱하기 얼마가 21과 같을까요?', '7 곱하기 얼마가 20일과 같을까요?', false],
  ['18 빼기 얼마가 2와 같을까요?', '18백이 얼마가 이와 같을까요?', false],
  ['16 빼기 6?', '16배기 6', false],
  ['44 나누기 11, 얼마일까요?', '44 나누기 10일 얼마일까요?', false],
  ['7 더하기 12, 얼마일까요?', '7 더하기 10이 얼마일까요?', false],
  ['21 나누기 7 답은 1', '20일 나누기 7 답은 1', false],
  ['7 더하기 12, 얼마일까요?', '7 더하기 10 얼마일까요?', true],
  ['3모둠에 어린이가 3명씩 있어요.', '새 모둠에 어린이가 3명씩 있어요.', false],
  ['나뭇가지에 새가 3마리 있어요.', '나뭇가지에 새가 세 마리 있어요.', false],
  ['4 곱하기 얼마가 32와 같을까요?', '4x 얼마가 32와 같을까요?', false],
  ['아쉬워요! 정답은 5!', '아쉬워요. 정답은 O.', false],
  ['아쉬워요! 정답은 2!', '아쉬워요. 정답은 E', false],
];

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
