/**
 * @jest-environment node
 */
/* eslint-env jest, node */
// Texte dit en arabe (scripts/voice/said/ar.mjs), par la porte de saidText.
// Les attendus de EXAMPLES et de BUILT sont écrits à la main, d'après la grammaire de l'arabe
// standard, PAS d'après la fonction. Le reste porte sur tout le corpus du jeu.
import assert from 'node:assert/strict';
import { test } from '@jest/globals';
import { buildCorpus } from '../../scripts/voice/corpus.mjs';
import { hasAgreement, saidText } from '../../scripts/voice/said-text.mjs';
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

/** Le texte dit passe par la porte commune : c'est elle que generate.mjs appelle */
const said = text => saidText(text, 'ar');
const corpus = buildCorpus('ar');

/** Mots voisins des nombres dans tout le corpus */
function neighbours() {
  const all = corpus.flatMap(phrase => numberNeighbours(phrase.text));
  return { before: new Set(all.map(n => n.before)), after: new Set(all.map(n => n.after)) };
}

/** [famille, phrase du corpus, texte dit attendu] */
const EXAMPLES = [
  // Règle 3 : « كم يساوي » en tête, le premier nombre est au nominatif ; règle 2 après l'opération
  ['question', 'كم يساوي 2 ضرب 2؟', 'كم يساوي اثنان ضَرْب اثنين؟'],
  ['question', 'كم يساوي 10 ضرب 8؟', 'كم يساوي عشرة ضَرْب ثمانية؟'],
  ['question', 'كم يساوي 26 ناقص 24؟', 'كم يساوي ستة وعشرون ناقص أربعة وعشرين؟'],
  ['question', 'كم يساوي 42 ناقص 29؟', 'كم يساوي اثنان وأربعون ناقص تسعة وعشرين؟'],
  ['question courte', '12 زائد 12؟', 'اثنا عشر زائد اثني عشر؟'],
  ['question courte', '2 زائد 2؟', 'اثنان زائد اثنين؟'],
  ['question courte', '12 قسمة 2؟', 'اثنا عشر قسمة اثنين؟'],
  ['question courte', '1 زائد 10؟', 'واحد زائد عشرة؟'],
  // Question à trou : « كم » précède « يساوي », mais le résultat reste l'objet : oblique
  ['question à trou', '2 ضرب كم يساوي 20؟', 'اثنان ضَرْب كم يساوي عشرين؟'],
  ['question à trou', '12 ناقص كم يساوي 2؟', 'اثنا عشر ناقص كم يساوي اثنين؟'],
  ['question à trou', '2 زائد كم يساوي 12؟', 'اثنان زائد كم يساوي اثني عشر؟'],
  ['vrai ou faux', '1 زائد 1 يساوي 0', 'واحد زائد واحد يساوي صفر'],
  ['vrai ou faux', '12 قسمة 2 يساوي 6', 'اثنا عشر قسمة اثنين يساوي ستة'],
  ['vrai ou faux', '12 ناقص 12 يساوي 0', 'اثنا عشر ناقص اثني عشر يساوي صفر'],
  ['vrai ou faux', '20 ناقص 9 يساوي 11', 'عشرون ناقص تسعة يساوي أحد عشر'],
  // La table : nombre à l'oblique après « ضرب »
  ['découverte', 'جدول ضرب 2', 'جدول ضَرْب اثنين'],
  ['découverte', 'جدول ضرب 8', 'جدول ضَرْب ثمانية'],
  ['découverte', '12 زائد 10 يساوي 22', 'اثنا عشر زائد عشرة يساوي اثنين وعشرين'],
  ['découverte', '108 قسمة 12 يساوي 9', 'مئة وثمانية قسمة اثني عشر يساوي تسعة'],
  ['découverte', '30 زائد 5 يساوي 35', 'ثلاثون زائد خمسة يساوي خمسة وثلاثين'],
  ['découverte', 'الجمع, سهل', 'الجمع, سهل'],
  // Sujet en tête au nominatif (ألفان ومئتان), diviseur à l'oblique après « على »
  ['divisibilité', '2213 يقبل القسمة على 2', 'ألفان ومئتان وثلاثة عشر يقبل القسمة على اثنين'],
  ['divisibilité', '1000 يقبل القسمة على 10', 'ألف يقبل القسمة على عشرة'],
  ['divisibilité', '345 يقبل القسمة على 2', 'ثلاثمئة وخمسة وأربعون يقبل القسمة على اثنين'],
  // Nombre cité seul, attribut : nominatif
  ['erreur', 'إجابة خاطئة! الإجابة الصحيحة هي 12.', 'إجابة خاطئة! الإجابة الصحيحة هي اثنا عشر.'],
  ['erreur', 'إجابة خاطئة! الإجابة الصحيحة هي 20.', 'إجابة خاطئة! الإجابة الصحيحة هي عشرون.'],
  ['erreur', 'إجابة خاطئة! الإجابة الصحيحة هي 2.', 'إجابة خاطئة! الإجابة الصحيحة هي اثنان.'],
  ['erreur', 'إجابة خاطئة! الإجابة الصحيحة هي «صح».', 'إجابة خاطئة! الإجابة الصحيحة هي «صَحّ».'],
  ['bonne réponse', 'نعم، 20!', 'نعم، عشرون!'],
  ['bonne réponse', 'نعم، 12!', 'نعم، اثنا عشر!'],
  ['bonne réponse', 'نعم، 100!', 'نعم، مئة!'],
  // Règle 1 : genre du nom compté (صندوق masculin, تفاحة féminin)
  [
    'énoncé',
    'عندي 3 صناديق، وفي كل صندوق 3 تفاحات. كم تفاحة عندي؟',
    'عندي ثلاثة صناديق، وفي كل صندوق ثلاث تفاحات. كم تفاحة عندي؟',
  ],
  [
    'énoncé',
    'عندي 10 صناديق، وفي كل صندوق 8 تفاحات. كم تفاحة عندي؟',
    'عندي عشرة صناديق، وفي كل صندوق ثماني تفاحات. كم تفاحة عندي؟',
  ],
  [
    'énoncé',
    'يقفز صاروخ 10 قفزات، وفي كل قفزة يقطع 3 خانات. كم خانة يقطع في المجموع؟',
    'يقفز صاروخ عشر قفزات، وفي كل قفزة يقطع ثلاث خانات. كم خانة يقطع في المجموع؟',
  ],
  [
    'énoncé',
    'في سلتي 3 قطع شوكولاتة، وأضيف إليها 10 قطع أخرى. كم قطعة شوكولاتة عندي الآن؟',
    'في سلتي ثلاث قِطَع شوكولاتة، وأضيف إليها عشر قِطَع أخرى. كم قطعة شوكولاتة عندي الآن؟',
  ],
  [
    'énoncé',
    'على الغصن 3 عصافير، ثم يأتي 10 عصافير أخرى. كم عصفورًا في المجموع؟',
    'على الغصن ثلاثة عصافير، ثم يأتي عشرة عصافير أخرى. كم عصفورًا في المجموع؟',
  ],
  [
    'énoncé',
    'عندك 3 كرات حمراء، وعندك أيضًا 10 كرات زرقاء. كم كرة عندك في المجموع؟',
    'عندك ثلاث كرات حمراء، وعندك أيضًا عشر كرات زرقاء. كم كرة عندك في المجموع؟',
  ],
  // Règles 1 et 2 ensemble : sujet au nominatif (اثنتا عشرة), objet à l'oblique (اثنتي عشرة)
  [
    'énoncé',
    'عندي 12 قطعة حلوى، ثم آكل 12 قطعة. كم قطعة حلوى تبقى معي؟',
    'عندي اثنتا عشرة قطعة حلوى، ثم آكل اثنتي عشرة قطعة. كم قطعة حلوى تبقى معي؟',
  ],
  [
    'énoncé',
    'عندي 12 قطعة حلوى، ثم آكل 3 قطع. كم قطعة حلوى تبقى معي؟',
    'عندي اثنتا عشرة قطعة حلوى، ثم آكل ثلاث قِطَع. كم قطعة حلوى تبقى معي؟',
  ],
  // « ينفجر » : le nombre est sujet, nominatif ; « بالونات » vient de « بالون », masculin
  [
    'énoncé',
    'هناك 12 بالونًا، ثم ينفجر 11 بالونًا. كم بالونًا يبقى؟',
    'هناك اثنا عشر بالونًا، ثم ينفجر أحد عشر بالونًا. كم بالونًا يبقى؟',
  ],
  [
    'énoncé',
    'هناك 12 بالونًا، ثم ينفجر 3 بالونات. كم بالونًا يبقى؟',
    'هناك اثنا عشر بالونًا، ثم ينفجر ثلاثة بالونات. كم بالونًا يبقى؟',
  ],
  [
    'énoncé',
    'عندك 12 قلمًا، وتعطي صديقك 12 قلمًا. كم قلمًا يبقى معك؟',
    'عندك اثنا عشر قلمًا، وتعطي صديقك اثني عشر قلمًا. كم قلمًا يبقى معك؟',
  ],
  [
    'énoncé',
    'عندك 20 قلمًا، وتعطي صديقك 3 أقلام. كم قلمًا يبقى معك؟',
    'عندك عشرون قلمًا، وتعطي صديقك ثلاثة أقلام. كم قلمًا يبقى معك؟',
  ],
  ['phrase fixe', 'أحسنت!', 'أحسنت!'],
  ['phrase fixe', 'خسرت محاولة', 'خسرت محاولة'],
  // « المؤقت » voyellé pour la voix : al-mu'aqqit, pas al-mu'aqqat
  ['annonce', 'وضع المؤقت', 'وضع المُؤَقِّت'],
  ['annonce', 'وضع المغامرة', 'وضع المغامرة'],
  ['bravo', 'رائع!', 'رائع!'],
  ['bravo', 'أحسنت، إجابة صحيحة!', 'أحسنت، إجابة صحيحة!'],
  [
    'bienvenue',
    'مرحبًا! هل ننطلق لاستكشاف عالم الحساب العجيب؟',
    'مرحبًا! هل ننطلق لاستكشاف عالم الحساب العجيب؟',
  ],
];

/**
 * Phrases bâties sur les gabarits de la traduction que le corpus d'aujourd'hui ne contient
 * pas (énoncés de division, grands nombres) : [phrase, texte dit attendu]
 */
const BUILT = [
  // Objet du verbe puis complément de « على » : deux obliques, deux genres
  [
    'أوزع 12 قطعة حلوى بالتساوي على 3 أصدقاء. كم قطعة حلوى يأخذ كل صديق؟',
    'أوزع اثنتي عشرة قطعة حلوى بالتساوي على ثلاثة أصدقاء. كم قطعة حلوى يأخذ كل صديق؟',
  ],
  [
    'نضع 20 تفاحة بالتساوي في 5 سلال. كم تفاحة في كل سلة؟',
    'نضع عشرين تفاحة بالتساوي في خمس سلال. كم تفاحة في كل سلة؟',
  ],
  [
    'توزع 12 كرة على 4 صناديق. كم كرة في كل صندوق؟',
    'توزع اثنتي عشرة كرة على أربعة صناديق. كم كرة في كل صندوق؟',
  ],
  // Règle 4 : devant le nom compté, le ن de 200 tombe ; pas dans un calcul
  [
    'عندي 200 صندوق، وفي كل صندوق 3 تفاحات. كم تفاحة عندي؟',
    'عندي مئتا صندوق، وفي كل صندوق ثلاث تفاحات. كم تفاحة عندي؟',
  ],
  ['نضع 200 تفاحة بالتساوي في 2000 سلة.', 'نضع مئتي تفاحة بالتساوي في ألفي سلة.'],
  ['200 يقبل القسمة على 2', 'مئتان يقبل القسمة على اثنين'],
  ['كم يساوي 200 زائد 200؟', 'كم يساوي مئتان زائد مئتين؟'],
  // Hors de la portée de numberWords : le nombre reste en chiffres, le reste est dit
  ['10000 يقبل القسمة على 10', '10000 يقبل القسمة على عشرة'],
  // Un nombre collé à une lettre n'est pas un nombre isolé : il n'est pas touché
  ['عندك 3 كرات حمراء و4 كرات زرقاء.', 'عندك ثلاث كرات حمراء و4 كرات زرقاء.'],
  // Un mot déjà voyellé n'est pas repris ; « يقطع » n'est pas « قطع »
  ['سبعة ضَرْب ثمانية', 'سبعة ضَرْب ثمانية'],
  ['يقطع 3 خانات', 'يقطع ثلاث خانات'],
];

const texts = new Set(corpus.map(phrase => phrase.text));
const familyOf = new Map(corpus.map(phrase => [phrase.text, phrase.family]));

test('au moins 40 exemples, tous du corpus, toutes les familles', () => {
  assert.ok(EXAMPLES.length >= 40, `${EXAMPLES.length} exemples`);
  for (const [family, text] of EXAMPLES) {
    assert.ok(texts.has(text), `absente du corpus : ${text}`);
    assert.equal(familyOf.get(text), family, text);
  }
  const families = new Set(corpus.map(phrase => phrase.family));
  assert.deepEqual([...new Set(EXAMPLES.map(([family]) => family))].sort(), [...families].sort());
});

test('exemples du corpus : le texte dit est celui attendu', () => {
  for (const [, text, expected] of EXAMPLES) assert.equal(said(text), expected, text);
});

test('phrases bâties sur les gabarits : division, 200 devant un nom, hors portée', () => {
  for (const [text, expected] of BUILT) assert.equal(said(text), expected, text);
});

test('corpus : plus aucun chiffre dans le texte dit (aucune exception)', () => {
  const withDigits = corpus.map(phrase => said(phrase.text)).filter(text => /\d/.test(text));
  assert.deepEqual(withDigits, []);
});

test('corpus : said est idempotente', () => {
  for (const { text } of corpus) assert.equal(said(said(text)), said(text), text);
});

test('corpus : une phrase sans chiffre revient identique, sauf les mots voyellés', () => {
  const changed = corpus
    .filter(phrase => !/\d/.test(phrase.text) && said(phrase.text) !== phrase.text)
    .map(phrase => phrase.text);
  // Les deux seules phrases sans chiffre qui portent un mot de RESPELLED (« المؤقت », « صح »)
  assert.deepEqual(changed.sort(), ['إجابة خاطئة! الإجابة الصحيحة هي «صح».', 'وضع المؤقت'].sort());
});

test('corpus : ni texte vide, ni « undefined », « NaN », « null »', () => {
  for (const { text } of corpus) {
    const spoken = said(text);
    assert.ok(spoken.trim().length > 0, text);
    assert.doesNotMatch(spoken, /undefined|NaN|null/, text);
  }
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
