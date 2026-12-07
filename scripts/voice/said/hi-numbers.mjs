// Hindi (hi-IN) : nombres entiers en toutes lettres, tels qu'on les DIT dans un calcul.
//
// Les nombres de 1 à 99 sont irréguliers en hindi (chacun a son mot, sans règle sûre) : ils
// viennent donc d'une table complète. Plusieurs nombres ont deux graphies courantes pour le même
// mot ; la série retenue ici est un choix de l'auteur, pas une norme vérifiée : « छह » (et non
// « छः »), « पंद्रह », « चवालीस », « तिरपन », « तिरसठ », et « -नवे » de 91 à 99 (« निन्यानवे »). La
// bibliothèque ICU (CLDR) écrit « पन्द्रह », « चौवालीस », « तिरेपन », « तिरेसठ » et « -नबे » (« निन्यानबे »),
// et ne diffère en rien d'autre de 0 à 9999 (comparaison par script, codex/icu-epeler.py).
//
// Pas d'accord à porter : un nombre cardinal hindi ne change ni avec le genre ni avec le cas du
// nom qui suit (« एक डिब्बा », « एक टोली », « दो डिब्बों में ») ; c'est le NOM qui se met au
// pluriel ou à la forme oblique, dans la traduction elle-même. La seule variation utile est
// celle de 100 : « सौ » seul, ou « एक सौ » (option explicitOne).
//
// Hors de la table : « सौ » (cent) et « हज़ार » (mille) se composent sans mot de liaison,
// « एक सौ एक » (101), « दो हज़ार छब्बीस » (2026). On ne lit pas ici « पंद्रह सौ » pour 1500
// (tournure familière des prix) : la lecture scolaire est « एक हज़ार पाँच सौ ».

/** Mots de 0 à 99, rangés par leur valeur */
const BELOW_HUNDRED = [
  'शून्य',
  'एक',
  'दो',
  'तीन',
  'चार',
  'पाँच',
  'छह',
  'सात',
  'आठ',
  'नौ',
  'दस',
  'ग्यारह',
  'बारह',
  'तेरह',
  'चौदह',
  'पंद्रह',
  'सोलह',
  'सत्रह',
  'अठारह',
  'उन्नीस',
  'बीस',
  'इक्कीस',
  'बाईस',
  'तेईस',
  'चौबीस',
  'पच्चीस',
  'छब्बीस',
  'सत्ताईस',
  'अट्ठाईस',
  'उनतीस',
  'तीस',
  'इकतीस',
  'बत्तीस',
  'तैंतीस',
  'चौंतीस',
  'पैंतीस',
  'छत्तीस',
  'सैंतीस',
  'अड़तीस',
  'उनतालीस',
  'चालीस',
  'इकतालीस',
  'बयालीस',
  'तैंतालीस',
  'चवालीस',
  'पैंतालीस',
  'छियालीस',
  'सैंतालीस',
  'अड़तालीस',
  'उनचास',
  'पचास',
  'इक्यावन',
  'बावन',
  'तिरपन',
  'चौवन',
  'पचपन',
  'छप्पन',
  'सत्तावन',
  'अट्ठावन',
  'उनसठ',
  'साठ',
  'इकसठ',
  'बासठ',
  'तिरसठ',
  'चौंसठ',
  'पैंसठ',
  'छियासठ',
  'सड़सठ',
  'अड़सठ',
  'उनहत्तर',
  'सत्तर',
  'इकहत्तर',
  'बहत्तर',
  'तिहत्तर',
  'चौहत्तर',
  'पचहत्तर',
  'छिहत्तर',
  'सतहत्तर',
  'अठहत्तर',
  'उन्नासी',
  'अस्सी',
  'इक्यासी',
  'बयासी',
  'तिरासी',
  'चौरासी',
  'पचासी',
  'छियासी',
  'सत्तासी',
  'अट्ठासी',
  'नवासी',
  'नब्बे',
  'इक्यानवे',
  'बानवे',
  'तिरानवे',
  'चौरानवे',
  'पंचानवे',
  'छियानवे',
  'सत्तानवे',
  'अट्ठानवे',
  'निन्यानवे',
];
const HUNDRED = 'सौ';
const THOUSAND = 'हज़ार';

/** Nombre de 0 à 99 : son mot dans la table */
function belowHundred(n) {
  return BELOW_HUNDRED.at(n);
}

/** Centaines : « सौ » seul pour 100 (sauf explicitOne), sinon « एक सौ », « दो सौ »… */
function hundredsWord(hundreds, alone, explicitOne) {
  if (hundreds === 1 && alone && !explicitOne) return HUNDRED;
  return `${belowHundred(hundreds)} ${HUNDRED}`;
}

/**
 * Nombre de 0 à 999. alone : le nombre entier est exactement 100 (seul cas où « सौ » se dit
 * sans « एक » ; dans « एक हज़ार एक सौ », le « एक » reste)
 */
function belowThousand(n, alone, explicitOne) {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds === 0) return belowHundred(rest);
  const head = hundredsWord(hundreds, alone && rest === 0, explicitOne);
  return rest === 0 ? head : `${head} ${belowHundred(rest)}`;
}

/**
 * Nombre entier de 0 à 9 999 en toutes lettres, tel qu'on le DIT dans un calcul
 * (« सात गुणा आठ बराबर छप्पन »).
 *
 * @param {number} n - Entier de 0 à 9999
 * @param {object} [options]
 * @param {boolean} [options.explicitOne=false] - 100 se dit « सौ » par défaut, la forme la plus
 *   courante pour un résultat (« दस गुणा दस बराबर सौ ») ; true donne « एक सौ », forme posée
 *   quand on dicte le nombre. Sans effet ailleurs : 101 à 199 se disent toujours « एक सौ … »
 *   et 1000 à 1999 toujours « एक हज़ार … ».
 * @returns {string}
 */
export function numberWords(n, options = {}) {
  if (!Number.isInteger(n) || n < 0 || n > 9999) {
    throw new RangeError(`numberWords : entier de 0 à 9999 attendu, reçu ${n}`);
  }
  const explicitOne = options.explicitOne === true;
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  if (thousands === 0) return belowThousand(rest, true, explicitOne);
  const head = `${belowHundred(thousands)} ${THOUSAND}`;
  return rest === 0 ? head : `${head} ${belowThousand(rest, false, explicitOne)}`;
}
