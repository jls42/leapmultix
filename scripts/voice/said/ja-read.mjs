// Relecture d'une phrase japonaise pour la comparaison avec sa transcription.
//
// Le japonais s'écrit sans espaces et mêle trois écritures : la phrase du jeu est surtout en
// hiragana (« えだに鳥が10羽とまっているよ »), la transcription surtout en kanji (« 枝に鳥が10羽
// 止まっているよ »). La comparaison se fait donc caractère par caractère, les nombres en chiffres
// d'un seul tenant, après deux mises au même format des deux côtés :
// - chiffres et lettres pleine largeur ramenés aux caractères simples (« １０ » → « 10 ») ;
// - un nombre en kanji devant un compteur rendu en chiffres (« 二羽 » → « 2羽 », « 一の段 » →
//   « 1の段 ») ; ailleurs le kanji reste une lettre (« 一番 », « 一緒 » ne sont pas des nombres).

const KANJI_DIGITS = new Map([...'一二三四五六七八九'].map((kanji, index) => [kanji, index + 1]));
const KANJI_UNITS = new Map([
  ['十', 10],
  ['百', 100],
  ['千', 1000],
]);

/**
 * Une suite de kanji de nombre et, s'il la suit, ce qu'elle compte : c'est ce mot qui en fait un
 * nombre, pas une lettre. Il est capturé, et non guetté devant : la suite se lit une seule fois
 */
const KANJI_RUN = /([一二三四五六七八九十百千]+)([羽個本回人こつ]|の段|のだん|グループ|マス)?/gu;

/**
 * Valeur d'un nombre écrit en kanji (« 二十一 » : 21, « 十 » : 10, « 百八 » : 108)
 * @param {string} text
 * @returns {number}
 */
export function kanjiValue(text) {
  let total = 0;
  let digit = 0;
  for (const char of text) {
    const unit = KANJI_UNITS.get(char);
    if (unit === undefined) {
      digit = KANJI_DIGITS.get(char) ?? 0;
    } else {
      total += (digit || 1) * unit;
      digit = 0;
    }
  }
  return total + digit;
}

/**
 * Écriture commune d'une phrase japonaise, appliquée aux deux côtés de la comparaison
 * @param {string} text
 * @returns {string}
 */
export function foldJapanese(text) {
  return String(text)
    .normalize('NFKC')
    .replaceAll(KANJI_RUN, (run, kanji, counted) =>
      counted === undefined ? run : `${kanjiValue(kanji)}${counted}`
    );
}

/**
 * Un mot (suite de lettres et de chiffres sans ponctuation) découpé pour la comparaison : chaque
 * nombre en chiffres d'un seul tenant, chaque autre caractère à part
 * @param {string} word
 * @returns {string[]}
 */
export function splitJapanese(word) {
  return word.match(/\d+|\D/gu) ?? [];
}
