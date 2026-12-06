// Arabe standard moderne (ar) : un entier de 0 à 9 999 en toutes lettres,
// tel qu'un instituteur le DIT dans un calcul. Module ES sans dépendance.
//
// Ce que la fonction rend :
// - la forme « en pause » : aucune voyelle brève, aucun tanwin, aucun tatweel. Seules les
//   marques de cas qui s'ÉCRIVENT avec des lettres changent (duel, dizaines, 12) : option case ;
// - l'ordre arabe : milliers, centaines, puis unités AVANT les dizaines (خمسة وعشرون), chaque
//   rang relié par « و » collé au mot suivant ;
// - le genre du nom compté ne touche que la partie de 1 à 99 : option gender.
//
// Simplifications, toutes voulues :
// 1. 100 s'écrit « مئة », jamais « مائة » : l'alif de la graphie ancienne est muet, une
//    synthèse vocale risque de le prononcer. Les centaines sont soudées (ثلاثمئة, ثمانمئة).
// 2. Le 8 au féminin est toujours « ثماني » (ثماني تفاحات, ثماني عشرة, ثماني وعشرون) : la
//    forme à tanwin « ثمانٍ » et l'accusatif « ثمانيًا » ne sont pas produits.
// 3. 21, 31… au féminin : « إحدى وعشرون » (la variante « واحدة وعشرون » existe aussi).
// 4. 101 et 102 devant un nom : « مئة وواحد », « مئة واثنان » ; le tour classique « مئة
//    كتاب وكتاب » n'est pas produit.
// 5. 1 et 2 devant un nom : l'arabe dit le nom seul (كتاب واحد, كتابان). La fonction rend
//    quand même le mot du nombre ; c'est à la phrase (blocs plural « one » et « two ») de
//    ne pas écrire le chiffre.
// 6. Ni forme définie (الخمسة), ni ordinal, ni nombre négatif ou décimal.
// 7. Les milliers de 3 à 9 sont toujours « ثلاثة آلاف » (ألف est masculin) et les centaines
//    toujours « ثلاثمئة » (مئة est féminin), quel que soit le genre du nom compté.

/** Unités de 0 à 10, forme de comptage : c'est aussi la forme devant un nom MASCULIN */
const UNITS_MASCULINE = [
  'صفر',
  'واحد',
  'اثنان',
  'ثلاثة',
  'أربعة',
  'خمسة',
  'ستة',
  'سبعة',
  'ثمانية',
  'تسعة',
  'عشرة',
];
/** Unités de 0 à 10 devant un nom FÉMININ (polarité de 3 à 10 : le ة tombe) */
const UNITS_FEMININE = [
  'صفر',
  'واحدة',
  'اثنتان',
  'ثلاث',
  'أربع',
  'خمس',
  'ست',
  'سبع',
  'ثماني',
  'تسع',
  'عشر',
];
/** Dizaines au nominatif, rangées par leur chiffre (rien pour 0 et 1) */
const TENS_NOMINATIVE = [
  '',
  '',
  'عشرون',
  'ثلاثون',
  'أربعون',
  'خمسون',
  'ستون',
  'سبعون',
  'ثمانون',
  'تسعون',
];
/** Dizaines au cas oblique (accusatif et génitif) */
const TENS_OBLIQUE = [
  '',
  '',
  'عشرين',
  'ثلاثين',
  'أربعين',
  'خمسين',
  'ستين',
  'سبعين',
  'ثمانين',
  'تسعين',
];
/** Centaines, rangées par leur chiffre ; 200 (duel) se décline : voir hundredsWord */
const HUNDREDS = [
  '',
  'مئة',
  'مئتان',
  'ثلاثمئة',
  'أربعمئة',
  'خمسمئة',
  'ستمئة',
  'سبعمئة',
  'ثمانمئة',
  'تسعمئة',
];
/** Duels en fin de nombre devant le nom compté : le ن tombe (مئتا صندوق, ألفي صندوق) */
const CONSTRUCT_FORMS = new Map([
  ['مئتان', 'مئتا'],
  ['مئتين', 'مئتي'],
  ['ألفان', 'ألفا'],
  ['ألفين', 'ألفي'],
]);

/** Options lues une fois : genre du nom compté, cas, état construit */
function readForms(options) {
  return {
    feminine: options.gender === 'feminine',
    oblique: options.case === 'oblique',
    construct: options.construct === true,
  };
}

/** « 2 » : اثنان, اثنين, اثنتان, اثنتين */
function twoWord(forms) {
  const stem = forms.feminine ? 'اثنت' : 'اثن';
  return `${stem}${forms.oblique ? 'ين' : 'ان'}`;
}

/** De 0 à 10 */
function unitWord(n, forms) {
  if (n === 2) return twoWord(forms);
  return forms.feminine ? UNITS_FEMININE.at(n) : UNITS_MASCULINE.at(n);
}

/** « 12 » : اثنا عشر, اثني عشر, اثنتا عشرة, اثنتي عشرة */
function twelveWord(forms) {
  const stem = forms.feminine ? 'اثنت' : 'اثن';
  const ten = forms.feminine ? 'عشرة' : 'عشر';
  return `${stem}${forms.oblique ? 'ي' : 'ا'} ${ten}`;
}

/** De 11 à 19 : les deux mots s'accordent à l'inverse l'un de l'autre de 13 à 19 */
function teenWord(n, forms) {
  if (n === 11) return forms.feminine ? 'إحدى عشرة' : 'أحد عشر';
  if (n === 12) return twelveWord(forms);
  const ten = forms.feminine ? 'عشرة' : 'عشر';
  return `${unitWord(n - 10, forms)} ${ten}`;
}

/** Unité d'un nombre composé (21 à 99) : « إحدى » au féminin pour 1 */
function compoundUnitWord(unit, forms) {
  if (unit === 1 && forms.feminine) return 'إحدى';
  return unitWord(unit, forms);
}

/** De 1 à 99 ; 0 rend une chaîne vide (rien à dire après une centaine ronde) */
function belowHundred(n, forms) {
  if (n === 0) return '';
  if (n <= 10) return unitWord(n, forms);
  if (n < 20) return teenWord(n, forms);
  const tens = (forms.oblique ? TENS_OBLIQUE : TENS_NOMINATIVE).at(Math.floor(n / 10));
  const unit = n % 10;
  return unit === 0 ? tens : `${compoundUnitWord(unit, forms)} و${tens}`;
}

/** Centaines : 200 est un duel, qui se décline (مئتان, مئتين) */
function hundredsWord(digit, forms) {
  if (digit === 2 && forms.oblique) return 'مئتين';
  return HUNDREDS.at(digit);
}

/** Milliers de 1 à 9 : ألف, ألفان ou ألفين, puis ثلاثة آلاف (toujours la forme en ة) */
function thousandsWord(digit, forms) {
  if (digit === 0) return '';
  if (digit === 1) return 'ألف';
  if (digit === 2) return forms.oblique ? 'ألفين' : 'ألفان';
  return `${UNITS_MASCULINE.at(digit)} آلاف`;
}

/** État construit : seul le dernier mot change, et seulement si c'est مئتان ou ألفان */
function withConstruct(parts, forms) {
  if (!forms.construct) return parts;
  const last = parts.at(-1);
  return [...parts.slice(0, -1), CONSTRUCT_FORMS.get(last) ?? last];
}

/**
 * Nombre entier de 0 à 9 999 en toutes lettres, tel qu'on le DIT dans un calcul.
 *
 * @param {number} n - Entier de 0 à 9 999
 * @param {Object} [options]
 * @param {'masculine'|'feminine'} [options.gender='masculine'] - Genre du NOM COMPTÉ, au
 *   singulier. 'masculine' est aussi la forme de comptage et celle d'un calcul sans nom
 *   (واحد، اثنان، ثلاثة… : « ثلاثة ضرب أربعة »). 'feminine' devant un nom féminin : واحدة,
 *   اثنتان, ثلاث… عشر (le ة tombe de 3 à 10), إحدى عشرة, اثنتا عشرة, ثلاث عشرة, إحدى وعشرون.
 *   Ne touche que la partie de 1 à 99, jamais les centaines ni les milliers.
 * @param {'nominative'|'oblique'} [options.case='nominative'] - Cas, pour les seules formes
 *   où il s'écrit : 2 (اثنان / اثنين), 12 (اثنا عشر / اثني عشر), les dizaines (عشرون /
 *   عشرين), 200 (مئتان / مئتين) et 2000 (ألفان / ألفين). 'nominative' : nombre cité seul,
 *   sujet, premier nombre d'un calcul. 'oblique' (accusatif et génitif) : après « يساوي »,
 *   après le mot d'une opération (ضرب، زائد، ناقص، قسمة) et après une préposition (على، من،
 *   إلى، في) : « واحد زائد واحد يساوي اثنين », « يقبل القسمة على عشرين ».
 * @param {boolean} [options.construct=false] - true quand le nombre est suivi DIRECTEMENT du
 *   nom compté et se termine par 200 ou par 2000 : le ن du duel tombe (مئتا صندوق, ألفي
 *   صندوق). Sans effet sur les autres nombres.
 * @returns {string}
 */
export function numberWords(n, options = {}) {
  if (!Number.isInteger(n) || n < 0 || n > 9999) {
    throw new RangeError(`numberWords : entier de 0 à 9999 attendu, reçu ${n}`);
  }
  if (n === 0) return 'صفر';
  const forms = readForms(options);
  const rest = n % 1000;
  const parts = [
    thousandsWord(Math.floor(n / 1000), forms),
    hundredsWord(Math.floor(rest / 100), forms),
    belowHundred(rest % 100, forms),
  ].filter(Boolean);
  return withConstruct(parts, forms).join(' و');
}
