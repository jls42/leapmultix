/**
 * Choix de l'opération en haut de l'Aventure, de la Découverte et du Chrono, pour un joueur qui
 * en mélange plusieurs à l'accueil : ces modes jouent une opération à la fois (niveaux, étoiles
 * et temps se rangent par opération). Sans mélange, rien ne s'affiche.
 */
import { getTranslation } from '../utils-es6.js';
import { UserState } from '../core/userState.js';
import { operatorFields, playedOperators } from '../core/operation-mix.js';
import { createSafeElement } from '../security-utils.js';
import { singleActivation } from '../ui-feedback.js';

const NAME_KEYS = new Map([
  ['×', 'operation_multiplication'],
  ['+', 'operation_addition'],
  ['−', 'operation_subtraction'],
  ['÷', 'operation_division'],
]);

function createTab(operator, isCurrent) {
  const tab = createSafeElement('button', '', {
    type: 'button',
    class: `operation-tab${isCurrent ? ' active' : ''}`,
    'aria-pressed': isCurrent ? 'true' : 'false',
  });
  tab.dataset.operator = operator;
  const nameKey = NAME_KEYS.get(operator);
  const name = createSafeElement('span', getTranslation(nameKey));
  name.dataset.translate = nameKey;
  tab.append(
    createSafeElement('span', operator, { class: 'operation-tab-sign', 'aria-hidden': 'true' }),
    name
  );
  return tab;
}

/**
 * Pose les touches en tête d'un écran
 * @param {HTMLElement|null} parent
 * @param {string} current - Opération affichée
 * @param {(operator: string) => (void|Promise<void>)} onChange - Réaffiche le mode
 */
export function mountOperationTabs(parent, current, onChange) {
  const operators = playedOperators(UserState.getCurrentUserData());
  if (!parent || operators.length < 2) return;
  const group = createSafeElement('div', '', {
    class: 'operation-tabs',
    role: 'group',
    'aria-label': getTranslation('select_operation'),
    'data-translate-aria-label': 'select_operation',
  });
  for (const operator of operators) {
    const tab = createTab(operator, operator === current);
    const choose = async () => {
      if (operator === current) return;
      // Le choix reste dans le mélange : seule l'opération affichée change
      UserState.updateUserData(operatorFields(operators, operator));
      await onChange(operator);
      // L'écran est refait : le clavier reste sur l'opération choisie
      document.querySelector(`.operation-tab[data-operator="${operator}"]`)?.focus();
    };
    tab.addEventListener(
      'click',
      singleActivation(() => void choose())
    );
    group.appendChild(tab);
  }
  parent.prepend(group);
}
