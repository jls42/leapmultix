/* eslint-env jest, node */
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';

const { mountOperationTabs } = await import('../../js/components/operationTabs.js');
const { UserManager } = await import('../../js/userManager.js');

const tabs = () => [...document.querySelectorAll('.operation-tab')];
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

function useProfile(profile) {
  UserManager._players = { Lina: { avatar: 'panda', ...profile } };
  UserManager._currentUser = 'Lina';
}

beforeEach(() => {
  document.body.innerHTML = '<div id="screen"><p>Écran</p></div>';
});

afterEach(() => {
  document.body.innerHTML = '';
  UserManager._players = {};
  UserManager._currentUser = null;
});

describe('Onglets des modes qui jouent une opération à la fois', () => {
  const mount = (current, onChange = () => {}) =>
    mountOperationTabs(document.getElementById('screen'), current, onChange);

  test('une seule opération : l’écran ne change pas', () => {
    useProfile({ preferredOperator: '−' });
    const before = document.body.innerHTML;
    mount('−');
    expect(document.body.innerHTML).toBe(before);
  });

  test('un mélange : ses opérations en tête, celle affichée pressée', () => {
    useProfile({ preferredOperator: '×', preferredOperators: ['×', '÷'] });
    mount('×');
    expect(document.getElementById('screen').firstElementChild.className).toBe('operation-tabs');
    expect(tabs().map(tab => [tab.dataset.operator, tab.getAttribute('aria-pressed')])).toEqual([
      ['×', 'true'],
      ['÷', 'false'],
    ]);
  });

  test('choisir : le mode se réaffiche, le mélange reste entier', async () => {
    useProfile({ preferredOperator: '×', preferredOperators: ['×', '÷'] });
    const onChange = jest.fn();
    mount('×', onChange);
    tabs()[1].click();
    await settle();
    expect(onChange).toHaveBeenCalledWith('÷');
    const profile = UserManager.getCurrentUserData();
    expect(profile.preferredOperator).toBe('÷');
    expect(profile.preferredOperators).toEqual(['×', '÷']);
  });

  test('toucher l’opération déjà affichée ne refait rien', async () => {
    useProfile({ preferredOperator: '×', preferredOperators: ['×', '÷'] });
    const onChange = jest.fn();
    mount('×', onChange);
    tabs()[0].click();
    await settle();
    expect(onChange).not.toHaveBeenCalled();
  });
});
