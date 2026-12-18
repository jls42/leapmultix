/* eslint-env jest, node */
/**
 * Chrono d'un joueur dont les tables vont jusqu'à 12 : course, révision et « Mes temps » pilotés
 * dans le vrai mode, avec un profil copié à chaque lecture (ce qui n'est pas réécrit est perdu).
 */
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { createSlidesMock } from '../helpers/mode-test-helpers.mjs';
import {
  createLazyLoaderMock,
  createGameMock,
  createSpeechMock,
  createChronoNavigation,
  createChronoDriver,
  trackChronoInstances,
  quietFakeTime,
} from '../helpers/chrono-test-helpers.mjs';

let persisted;
const copy = value => JSON.parse(JSON.stringify(value));
jest.unstable_mockModule('../../js/core/userState.js', () => ({
  UserState: {
    getCurrentUserData: () => copy(persisted),
    updateUserData: data => {
      persisted = { ...persisted, ...copy(data) };
    },
  },
}));
const refs = {};
const goToSlide = createChronoNavigation(jest, refs);
jest.unstable_mockModule('../../js/lazy-loader.js', createLazyLoaderMock);
jest.unstable_mockModule('../../js/game.js', () => createGameMock(jest, jest.fn()));
jest.unstable_mockModule('../../js/speech.js', () =>
  createSpeechMock({ speak: jest.fn(), preloadSpeech: jest.fn() })
);
jest.unstable_mockModule('../../js/slides.js', () => ({ ...createSlidesMock(jest), goToSlide }));

const store = await import('../../js/i18n-store.js');
const { AudioManager } = await import('../../js/core/audio.js');
const { default: eventBus } = await import('../../js/core/eventBus.js');
refs.orchestrator = await import('../../js/mode-orchestrator.js');
refs.chronoModule = await import('../../js/modes/ChronoMode.js');
const { ChronoMode, stopChronoMode } = refs.chronoModule;
const FR = JSON.parse(
  readFileSync(new URL('../../assets/translations/fr.json', import.meta.url), 'utf8')
);

const ALL_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
let instances = [];
const { flush, startChrono, answer } = createChronoDriver(jest, refs, () => instances);
const setLimit = max => {
  persisted.tablePreferences = { globalExclusions: [], globalEnabled: false };
  if (max === 12) persisted.tablePreferences.maxTable = 12;
};
const bucketsTo12 = operator =>
  (persisted.chronoStatsTo12?.[operator]?.buckets ?? []).map(({ key, count }) => [key, count]);

/** Une course jusqu'au bout, toutes les réponses justes ; rend ses calculs */
async function race() {
  const chrono = await startChrono();
  const facts = [];
  while (chrono.state.correctAnswers < 10) {
    const { a, b } = chrono.state.currentQuestion;
    facts.push([a, b]);
    await answer(chrono);
  }
  await flush(1000);
  return facts;
}

beforeEach(() => {
  trackChronoInstances(jest, ChronoMode, () => instances);
  store.setTranslations(FR);
  store.setCurrentLanguage('fr');
  document.body.innerHTML = '<div id="game"></div><div id="results"></div>';
  persisted = { preferredOperator: '×', coins: 0 };
  setLimit(12);
  instances = [];
  quietFakeTime(jest, AudioManager);
});

afterEach(() => {
  stopChronoMode();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('course', () => {
  test('elle pose des calculs de 11 et de 12, dans son propre classement', async () => {
    const facts = [...(await race()), ...(await race()), ...(await race()), ...(await race())];
    // Quarante calculs, dont un tiers au-delà de 10 : aucun serait un tirage resté à 10
    expect(Math.max(...facts.map(([a]) => a))).toBeGreaterThan(10);
    expect(Math.max(...facts.map(([, b]) => b))).toBeGreaterThan(10);
    expect(Math.max(...facts.flat())).toBeLessThanOrEqual(12);
    expect(bucketsTo12('×')).toEqual([[`${ALL_12.join(',')}|keypad`, 4]]);
    expect(persisted.chronoStats.buckets).toEqual([]);
  });

  test('en division aussi : diviseurs de 2 à 12', async () => {
    persisted.preferredOperator = '÷';
    await race();
    expect(bucketsTo12('÷')).toEqual([[`${ALL_12.slice(1).join(',')}|keypad`, 1]]);
    expect(persisted.chronoStatsByOperator['÷'].buckets).toEqual([]);
  });

  test('la limite changée en pleine course : la course garde la sienne, la suivante non', async () => {
    const chrono = await startChrono();
    await answer(chrono);
    setLimit(10);
    eventBus.emit('tablePreferences:limit');
    while (chrono.state.correctAnswers < 10) await answer(chrono);
    await flush(1000);
    expect(bucketsTo12('×')).toEqual([[`${ALL_12.join(',')}|keypad`, 1]]);
    await race();
    expect(bucketsTo12('×')).toEqual([[`${ALL_12.join(',')}|keypad`, 1]]);
    expect(persisted.chronoStats.buckets.map(bucket => bucket.count)).toEqual([1]);
  });
});

describe('révision', () => {
  test('elle fait travailler les deux listes, et chacune se vide à sa place', async () => {
    persisted.chronoStats = { buckets: [], basket: [{ a: 6, b: 8, due: 1 }] };
    persisted.chronoStatsTo12 = { '×': { buckets: [], basket: [{ a: 12, b: 7, due: 1 }] } };
    const chrono = await startChrono({ revision: true });
    const asked = new Set();
    for (let i = 0; i < 10; i += 1) {
      const { a, b } = chrono.state.currentQuestion;
      asked.add(Math.max(a, b));
      await answer(chrono);
    }
    await flush(1000);
    expect([...asked].sort((left, right) => left - right)).toEqual([8, 12]);
    expect(persisted.chronoStats.basket).toEqual([]);
    expect(persisted.chronoStatsTo12['×'].basket).toEqual([]);
    expect(persisted.coins).toBe(2);
  });

  test('à 10, 12 × 7 attend : la révision ne le pose pas et ne l’efface pas', async () => {
    setLimit(10);
    persisted.chronoStats = { buckets: [], basket: [{ a: 6, b: 8, due: 1 }] };
    persisted.chronoStatsTo12 = { '×': { buckets: [], basket: [{ a: 12, b: 7, due: 1 }] } };
    const chrono = await startChrono({ revision: true });
    for (let i = 0; i < 10; i += 1) {
      const { a, b } = chrono.state.currentQuestion;
      expect([a, b].sort()).toEqual([6, 8]);
      await answer(chrono);
    }
    await flush(1000);
    expect(persisted.chronoStatsTo12['×'].basket).toEqual([{ a: 12, b: 7, due: 1 }]);
  });
});

describe('« Mes temps »', () => {
  const labels = () =>
    [...document.querySelectorAll('.chrono-stats-label')].map(label => label.textContent);

  async function openTimes() {
    await refs.orchestrator.setGameMode('chrono');
    await flush();
    document.getElementById('chrono-open-stats').click();
    await flush();
  }

  test.each([10, 12])('réglage à %i : les deux classements restent, chacun nommé', async max => {
    setLimit(10);
    await race();
    setLimit(12);
    await race();
    await race();
    setLimit(max);
    await openTimes();
    expect(labels()).toEqual([
      "Toutes les tables (jusqu'à ×\u00a012) · Je tape",
      'Toutes les tables · Je tape',
    ]);

    // Le détail ouvre le bon des deux, et le retour y remet le focus
    const [to12] = document.querySelectorAll('.chrono-stats-row');
    to12.click();
    await flush();
    expect(document.querySelector('.chrono-ranking').children).toHaveLength(2);
    document.getElementById('chrono-stats-back-pick').click();
    await flush();
    expect(document.activeElement.dataset.tableLimit).toBe('12');
  });
});
