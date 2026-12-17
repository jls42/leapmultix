/**
 * Opérations jouées par le joueur : une seule (le choix d'origine), ou plusieurs quand il a
 * allumé « Mélanger » à l'accueil. Les questions d'une partie mélangée tirent alors leur
 * opération dans un sac : chacune sort une fois par tour, dans un ordre au hasard. Un simple
 * tirage au sort donnerait, sur dix questions et deux opérations, 8 contre 2 ou pire dans une
 * partie sur dix.
 *
 * Profil : `preferredOperators` (la liste) s'ajoute à `preferredOperator` (le choix d'origine,
 * toujours écrit, que lit une version précédente du jeu). Si la liste ne contient pas ce
 * choix, une version précédente l'a changé entre-temps : c'est lui qui vaut.
 *
 * Une liste abîmée se nettoie à la lecture. Module sans dépendance au profil courant, que les
 * compteurs du tableau de bord (mode-stats.js) importent : core/player-operations.js lit ce profil.
 */
import { shuffleInPlace } from './random.js';

/** Opérations, dans l'ordre du sélecteur de l'accueil */
export const OPERATION_ORDER = Object.freeze(['×', '+', '−', '÷']);
const DEFAULT_OPERATOR = '×';

/** Opérations connues d'une liste, sans doublon, dans l'ordre de l'accueil */
function knownOperators(list) {
  const wanted = new Set(Array.isArray(list) ? list : []);
  return OPERATION_ORDER.filter(operator => wanted.has(operator));
}

/**
 * Opérations jouées par un profil : jamais vide
 * @param {{preferredOperator?: string, preferredOperators?: string[]}|null|undefined} profile
 * @returns {string[]}
 */
export function playedOperators(profile) {
  const single = OPERATION_ORDER.includes(profile?.preferredOperator)
    ? profile.preferredOperator
    : DEFAULT_OPERATOR;
  const list = knownOperators(profile?.preferredOperators);
  return list.includes(single) ? list : [single];
}

/**
 * Champs du profil pour une liste d'opérations. `preferredOperator` ne bouge pas tant qu'il
 * reste dans la liste : éteindre « Mélanger » y revient.
 * @param {string[]} operators
 * @param {string} [current] - Opération d'avant
 * @returns {{preferredOperator: string, preferredOperators: string[]}}
 */
export function operatorFields(operators, current = DEFAULT_OPERATOR) {
  const list = knownOperators(operators);
  if (list.length === 0) list.push(DEFAULT_OPERATOR);
  return {
    preferredOperator: list.includes(current) ? current : list[0],
    preferredOperators: list,
  };
}

/**
 * Nom d'une partie dans les records : le signe de son opération, ou ceux du mélange (« ×÷ »)
 * @param {string[]} operators
 * @returns {string}
 */
export function operatorsKey(operators) {
  return knownOperators(operators).join('') || DEFAULT_OPERATOR;
}

/** Ce nom est-il celui d'un mélange (« ×÷ »), écrit dans l'ordre de l'accueil ? */
export function isMixKey(key) {
  const signs = [...String(key ?? '')];
  return signs.length > 1 && operatorsKey(signs) === key;
}

/**
 * Tirage de l'opération de chaque question d'une partie. Une seule opération : toujours elle,
 * sans rien tirer au hasard. Plusieurs : un sac mélangé, rempli quand il est vide ; la première
 * d'un sac n'est pas la dernière du précédent.
 * @param {string[]} operators
 * @returns {() => string}
 */
export function createOperatorDraw(operators) {
  const list = knownOperators(operators);
  if (list.length <= 1) {
    const only = list[0] ?? DEFAULT_OPERATOR;
    return () => only;
  }
  let bag = [];
  let last = null;
  return () => {
    if (bag.length === 0) {
      bag = shuffleInPlace([...list]);
      // Le sac se vide par la fin : la même opération deux fois de suite passe au fond
      if (bag.at(-1) === last) bag.unshift(bag.pop());
    }
    last = bag.pop();
    return last;
  };
}
