/**
 * Composant de sélection d'opération arithmétique
 * Contrôle segmenté compact : ×, +, −, ÷ (icône + libellé), une seule option active. Dessous,
 * l'interrupteur « Mélanger » : allumé, chaque touche coche ou décoche son opération, et les
 * questions du Quiz, du Défi et de l'Arcade les mêlent (core/operation-mix.js). Éteint, une
 * touche choisit son opération, comme toujours.
 */

import { getTranslation } from '../utils-es6.js';
import { UserState } from '../core/userState.js';
import { UserManager } from '../userManager.js';
import { createSafeElement } from '../security-utils.js';
import { singleActivation } from '../ui-feedback.js';
import { operatorFields, playedOperators } from '../core/operation-mix.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Opérations disponibles (R1-R3 : ×, +, −, ÷)
const OPERATIONS = [
  { symbol: '×', key: 'operation_multiplication', image: 'multiplication', enabled: true },
  { symbol: '+', key: 'operation_addition', image: 'addition', enabled: true },
  { symbol: '−', key: 'operation_subtraction', image: 'soustraction', enabled: true },
  { symbol: '÷', key: 'operation_division', image: 'division', enabled: true },
];

function translateOr(key, fallback) {
  const value = getTranslation(key);
  return typeof value === 'string' && !/^\[.*\]$/.test(value) ? value : fallback;
}

// Coche de l'option active : la sélection ne repose pas sur la seule couleur
function createCheckIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'operation-check');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const mark = document.createElementNS(SVG_NS, 'polyline');
  mark.setAttribute('points', '4 12.5 9.5 18 20 6.5');
  mark.setAttribute('fill', 'none');
  mark.setAttribute('stroke', 'currentColor');
  mark.setAttribute('stroke-width', '3');
  mark.setAttribute('stroke-linecap', 'round');
  mark.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(mark);
  return svg;
}

function createOperationIcon(op) {
  const icon = document.createElement('img');
  icon.src = `assets/images/operators/${op.image}-64.webp`;
  icon.srcset = [
    `assets/images/operators/${op.image}-32.webp 32w`,
    `assets/images/operators/${op.image}-64.webp 64w`,
    `assets/images/operators/${op.image}-128.webp 128w`,
  ].join(', ');
  icon.sizes = '32px';
  // Le libellé visible nomme déjà le bouton
  icon.alt = '';
  icon.className = 'operation-icon';
  icon.width = 32;
  icon.height = 32;
  return icon;
}

/** Touches pressées : celles des opérations jouées */
function markActive(buttonsContainer, operators) {
  buttonsContainer.querySelectorAll('.operation-btn').forEach(button => {
    const isActive = operators.includes(button.dataset.operator);
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });
}

function createOperationButton(op) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'operation-btn';
  button.dataset.operator = op.symbol;
  button.disabled = !op.enabled;
  const label = document.createElement('span');
  label.textContent = getTranslation(op.key);
  label.className = 'operation-label';
  button.append(createOperationIcon(op), label, createCheckIcon());
  return button;
}

/** Interrupteur « Mélanger » : même rail et même geste que celui du mode sombre */
function createMixSwitch() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'operation-mix-switch';
  button.setAttribute('role', 'switch');
  const track = createSafeElement('span', '', {
    class: 'operation-mix-track',
    'aria-hidden': 'true',
  });
  track.appendChild(createSafeElement('span', '', { class: 'operation-mix-thumb' }));
  button.append(track, createSafeElement('span', getTranslation('operation_mix')));
  return button;
}

/** Enregistre les opérations jouées, et prévient la barre du haut et les modes */
function saveOperators(operators, current) {
  const userData = UserState.getCurrentUserData();
  const oldOperator = userData.preferredOperator || '×';
  const fields = operatorFields(operators, current);
  userData.preferredOperator = fields.preferredOperator;
  // Un profil qui n'a jamais mélangé ne reçoit pas de champ de plus
  if (fields.preferredOperators.length > 1 || userData.preferredOperators) {
    userData.preferredOperators = fields.preferredOperators;
  }
  UserState.updateUserData(userData);
  if (globalThis.window === undefined) return;
  globalThis.dispatchEvent?.(
    new CustomEvent('operation-changed', {
      detail: { operator: fields.preferredOperator, oldOperator },
    })
  );
}

/** Temps laissé pour lire « Garde au moins une opération. » avant le retour du titre */
const NOTICE_MS = 6000;
// Joueur qui a allumé « Mélanger » : un sélecteur redessiné (changement de langue) le garde
// allumé même avec une seule opération cochée, celui d'un autre joueur non
let mixingPlayer = null;

/**
 * Le sélecteur affiché : ses éléments, et « Mélanger » allumé ou non
 * @param {{title: HTMLElement, buttons: HTMLElement, mixSwitch: HTMLElement}} parts
 */
function bindSelector({ title, buttons, mixSwitch }) {
  const played = () => playedOperators(UserState.getCurrentUserData());
  const player = UserManager.getCurrentUser();
  let mixing = played().length > 1 || (player !== null && mixingPlayer === player);
  let noticeTimer = 0;

  // Le titre porte aussi le refus de décocher la dernière opération : à sa place, sur sa
  // ligne, pour que les tuiles des modes ne bougent pas sous le doigt
  const show = (refused = false) => {
    clearTimeout(noticeTimer);
    if (refused) noticeTimer = setTimeout(show, NOTICE_MS);
    markActive(buttons, played());
    mixSwitch.setAttribute('aria-checked', mixing ? 'true' : 'false');
    title.classList.toggle('is-notice', refused);
    if (refused) title.textContent = getTranslation('operation_keep_one');
    else if (mixing) title.textContent = getTranslation('select_operations');
    else {
      title.textContent = translateOr(
        'select_operation',
        getTranslation('operation_selector_title')
      );
    }
  };
  /** Coche ou décoche une opération ; faux si c'est la dernière, qui reste */
  const toggleOperation = operator => {
    const before = played();
    const isPlayed = before.includes(operator);
    if (isPlayed && before.length === 1) return false;
    const after = isPlayed ? before.filter(sign => sign !== operator) : [...before, operator];
    saveOperators(after, UserState.getCurrentUserData().preferredOperator);
    return true;
  };

  const pressOperation = event => {
    const operator = event.target.closest('.operation-btn:not(:disabled)')?.dataset.operator;
    if (!operator) return;
    if (mixing) {
      show(!toggleOperation(operator));
      return;
    }
    OperationSelector.selectOperation(operator);
    show();
  };
  const pressMix = () => {
    mixing = !mixing;
    mixingPlayer = mixing ? player : null;
    // Éteint : retour à une seule opération, la dernière choisie
    if (!mixing && played().length > 1) {
      OperationSelector.selectOperation(UserState.getCurrentUserData().preferredOperator);
    }
    show();
  };
  // Entrée déclenche deux clics (gestionnaires globaux) : une bascule s'annulerait
  buttons.addEventListener('click', singleActivation(pressOperation));
  mixSwitch.addEventListener('click', singleActivation(pressMix));
  show();
}

export class OperationSelector {
  /**
   * Injecte le sélecteur d'opération dans un conteneur
   * @param {string} containerId - ID du conteneur DOM
   */
  static inject(containerId) {
    const container = document.getElementById(containerId);
    if (!container) {
      console.error(`[OperationSelector] Conteneur #${containerId} non trouvé`);
      return;
    }

    const labelId = `${containerId}-label`;

    // Groupe de boutons bascule, nommé par son libellé visible
    const wrapper = createSafeElement('div', '', {
      class: 'operation-selector',
      role: 'group',
      'aria-labelledby': labelId,
    });
    const title = createSafeElement('p', '', {
      id: labelId,
      class: 'operation-selector-label',
      role: 'status',
    });
    const buttons = createSafeElement('div', '', { class: 'operation-selector-buttons' });
    buttons.append(...OPERATIONS.map(createOperationButton));
    const mixSwitch = createMixSwitch();
    wrapper.append(title, buttons, mixSwitch);
    bindSelector({ title, buttons, mixSwitch });
    container.appendChild(wrapper);
  }

  /**
   * Sélectionne une opération et la sauvegarde dans UserState
   * @param {string} operator - Symbole de l'opération (×, +, −, ÷)
   */
  static selectOperation(operator) {
    saveOperators([operator], operator);
  }

  /**
   * Obtient l'opération actuellement sélectionnée
   * @returns {string} Symbole de l'opération (×, +, −, ÷)
   */
  static getCurrentOperation() {
    const userData = UserState.getCurrentUserData();
    return userData.preferredOperator || '×';
  }

  /**
   * Rafraîchit l'affichage du sélecteur (utile après changement de langue)
   * @param {string} containerId - ID du conteneur
   */
  static refresh(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    // Vider et réinjecter
    // eslint-disable-next-line no-restricted-properties -- Safe: clearing with empty string
    container.innerHTML = '';
    OperationSelector.inject(containerId);
  }
}

// Export par défaut
export default OperationSelector;
