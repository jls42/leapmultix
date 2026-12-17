/* eslint-env jest, node */
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';

const { OperationSelector } = await import('../../js/components/operationSelector.js');
const { UserManager } = await import('../../js/userManager.js');

describe('OperationSelector : contrôle segmenté compact', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="operation-selector-container"></div>';
    UserManager._players = { Lina: { avatar: 'panda', preferredOperator: '+' } };
    UserManager._currentUser = 'Lina';
  });

  afterEach(() => {
    document.body.innerHTML = '';
    UserManager._players = {};
    UserManager._currentUser = null;
  });

  test('un groupe nommé par son libellé visible, sans panneau imbriqué', () => {
    OperationSelector.inject('operation-selector-container');

    const group = document.querySelector('.operation-selector');
    expect(group.getAttribute('role')).toBe('group');
    const labelId = group.getAttribute('aria-labelledby');
    expect(document.getElementById(labelId)?.classList.contains('operation-selector-label')).toBe(
      true
    );
    expect(document.querySelector('.operation-selector-wrapper')).toBeNull();
  });

  test('quatre options : icône décorative, libellé, coche ; seule l’opération du joueur est pressée', () => {
    OperationSelector.inject('operation-selector-container');

    const buttons = [...document.querySelectorAll('.operation-btn')];
    expect(buttons.map(b => b.dataset.operator)).toEqual(['×', '+', '−', '÷']);
    for (const btn of buttons) {
      expect(btn.type).toBe('button');
      expect(btn.hasAttribute('aria-label')).toBe(false);
      expect(btn.querySelector('img.operation-icon').getAttribute('alt')).toBe('');
      expect(btn.querySelector('.operation-label').textContent).not.toBe('');
      expect(btn.querySelector('svg.operation-check')?.getAttribute('aria-hidden')).toBe('true');
    }
    expect(buttons.map(b => b.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
      'false',
    ]);
    expect(buttons[1].classList.contains('active')).toBe(true);
  });

  test('choisir une option la presse, enregistre le choix et prévient les modes', () => {
    OperationSelector.inject('operation-selector-container');
    const listener = jest.fn();
    globalThis.addEventListener('operation-changed', listener);

    const division = document.querySelector('.operation-btn[data-operator="÷"]');
    division.click();

    expect(division.getAttribute('aria-pressed')).toBe('true');
    expect(division.classList.contains('active')).toBe(true);
    expect(
      [...document.querySelectorAll('.operation-btn[aria-pressed="true"]')].map(
        b => b.dataset.operator
      )
    ).toEqual(['÷']);
    expect(UserManager.getCurrentUserData().preferredOperator).toBe('÷');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0].detail).toEqual({ operator: '÷', oldOperator: '+' });

    globalThis.removeEventListener('operation-changed', listener);
  });

  test('refresh remplace le sélecteur sans le dupliquer', () => {
    OperationSelector.inject('operation-selector-container');
    OperationSelector.refresh('operation-selector-container');

    expect(document.querySelectorAll('.operation-selector')).toHaveLength(1);
    expect(document.querySelectorAll('.operation-btn')).toHaveLength(4);
  });
});

describe('« Mélanger » : plusieurs opérations à la fois', () => {
  const key = operator => document.querySelector(`.operation-btn[data-operator="${operator}"]`);
  const mix = () => document.querySelector('.operation-mix-switch');
  const isMixing = () => mix().getAttribute('aria-checked') === 'true';
  const title = () => document.querySelector('.operation-selector-label');
  const pressed = () =>
    [...document.querySelectorAll('.operation-btn[aria-pressed="true"]')].map(
      button => button.dataset.operator
    );
  const profile = () => UserManager.getCurrentUserData();
  // Un geste, puis la fin de sa tâche : la garde du double clic se lève au minuteur suivant
  const press = button => {
    button.click();
    jest.advanceTimersByTime(1);
  };
  // Un joueur par test : « Mélanger » allumé se retient pour le joueur
  const open = (name, player) => {
    document.body.innerHTML = '<div id="operation-selector-container"></div>';
    UserManager._players = { ...UserManager._players, [name]: { avatar: 'panda', ...player } };
    UserManager._currentUser = name;
    OperationSelector.inject('operation-selector-container');
  };

  beforeEach(() => jest.useFakeTimers());

  afterEach(() => {
    jest.useRealTimers();
    document.body.innerHTML = '';
    UserManager._players = {};
    UserManager._currentUser = null;
  });

  test('éteint au départ : un interrupteur nommé, et un toucher remplace l’opération', () => {
    open('Ana', { preferredOperator: '+' });
    expect(mix().getAttribute('role')).toBe('switch');
    expect(isMixing()).toBe(false);
    expect(mix().textContent).not.toBe('');
    press(key('÷'));
    expect(pressed()).toEqual(['÷']);
    // Un profil qui n'a jamais mélangé ne reçoit aucun champ de plus
    expect(Object.hasOwn(profile(), 'preferredOperators')).toBe(false);
  });

  test('allumé : chaque toucher coche ou décoche, dans l’ordre de l’accueil', () => {
    open('Bea', { preferredOperator: '÷' });
    press(mix());
    expect(pressed()).toEqual(['÷']);
    press(key('×'));
    press(key('+'));
    expect(pressed()).toEqual(['×', '+', '÷']);
    expect(profile().preferredOperators).toEqual(['×', '+', '÷']);
    expect(profile().preferredOperator).toBe('÷');
    press(key('÷'));
    expect(pressed()).toEqual(['×', '+']);
    expect(profile().preferredOperator).toBe('×');
  });

  test('Entrée déclenche deux clics : l’interrupteur et les touches ne s’annulent pas', () => {
    open('Cleo', { preferredOperator: '×' });
    const pressEnter = button => {
      button.click();
      press(button);
    };
    pressEnter(mix());
    expect(isMixing()).toBe(true);
    pressEnter(key('÷'));
    expect(pressed()).toEqual(['×', '÷']);
  });

  test('la dernière opération ne se décoche pas : le titre dit pourquoi, puis revient', () => {
    open('Dan', { preferredOperator: '×' });
    press(mix());
    const before = title().textContent;
    press(key('×'));
    expect(pressed()).toEqual(['×']);
    expect(title().getAttribute('role')).toBe('status');
    expect(title().classList.contains('is-notice')).toBe(true);
    expect(title().textContent).not.toBe(before);
    jest.advanceTimersByTime(10000);
    expect(title().classList.contains('is-notice')).toBe(false);
    expect(title().textContent).toBe(before);
  });

  test('éteindre revient à une seule opération', () => {
    open('Eva', { preferredOperator: '÷', preferredOperators: ['×', '÷'] });
    expect(isMixing()).toBe(true);
    expect(pressed()).toEqual(['×', '÷']);
    press(mix());
    expect(isMixing()).toBe(false);
    expect(pressed()).toEqual(['÷']);
    expect(profile().preferredOperators).toEqual(['÷']);
  });

  test('changer de langue le garde allumé, changer de joueur non', () => {
    open('Flo', { preferredOperator: '×' });
    press(mix());
    OperationSelector.refresh('operation-selector-container');
    expect(isMixing()).toBe(true);
    open('Gil', { preferredOperator: '×' });
    expect(isMixing()).toBe(false);
  });
});
