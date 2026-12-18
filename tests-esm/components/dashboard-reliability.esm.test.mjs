/* eslint-env jest, node */
/**
 * Tableau de bord fiable : ce qu'il affiche correspond à ce qui est enregistré, dans la langue
 * du jeu. Vrai UserManager (profil normalisé à chaque lecture), vrais modules, markup de
 * index.html.
 */
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { legacyPlayers, seedLegacyStorage } from '../helpers/legacy-profiles.mjs';
import { GAME_LANGS } from '../helpers/languages.mjs';

const store = await import('../../js/i18n-store.js');
const { Dashboard } = await import('../../js/components/dashboard.js');
const { UserManager } = await import('../../js/userManager.js');
const { TablePreferences } = await import('../../js/core/tablePreferences.js');
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const LANG = Object.fromEntries(
  GAME_LANGS.map(lang => [lang, JSON.parse(read(`assets/translations/${lang}.json`))])
);
const DASHBOARD_HTML = read('index.html').match(/<section id="slide7"[\s\S]*?<\/section>/)[0];

const txt = el => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

function show(profile, lang = 'fr') {
  store.setTranslations(LANG[lang]);
  store.setCurrentLanguage(lang);
  UserManager._players = { Test: profile };
  UserManager._currentUser = 'Test';
  Dashboard.show();
}

const rowFacts = title => {
  const row = [...document.querySelectorAll('li.score-row')].find(
    item => txt(item.querySelector('.score-row-title')) === title
  );
  if (!row) return null;
  return (
    txt(row.querySelector('.score-empty')) ||
    [...row.querySelectorAll('.score-facts > div')].map(div => [
      txt(div.querySelector('dt')),
      txt(div.querySelector('dd')),
    ])
  );
};

beforeEach(() => {
  localStorage.clear();
  // Le vrai tableau de bord d'index.html, monté sans innerHTML
  const parsed = new DOMParser().parseFromString(DASHBOARD_HTML, 'text/html');
  document.body.replaceChildren(...parsed.body.childNodes);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  UserManager._players = {};
  UserManager._currentUser = null;
  store.setCurrentLanguage('fr');
  localStorage.clear();
  document.body.replaceChildren();
});

describe('Tableau de bord : accords et nombres dans la langue du jeu', () => {
  test.each([
    ['fr', 0, '0 étoile au total'],
    ['fr', 1, '1 étoile au total'],
    ['fr', 2, '2 étoiles au total'],
    ['en', 1, '1 total star'],
    ['en', 0, '0 total stars'],
    ['es', 1, '1 estrella en total'],
    ['es', 3, '3 estrellas en total'],
  ])('%s, %i étoile(s) : « %s »', (lang, stars, expected) => {
    show({ starsByTable: stars ? { 1: stars } : {} }, lang);
    expect(txt(document.querySelector('.stars-summary'))).toBe(expected);
  });

  test('les grands nombres ont leur séparateur de milliers : 1 500 en français, 1,500 en anglais', () => {
    seedLegacyStorage(localStorage);
    const zoe = legacyPlayers()['Zoé'];
    show(zoe, 'fr');
    expect(rowFacts('MultiInvaders')[1]).toEqual(['Meilleur score', '1 500']);
    show(zoe, 'en');
    expect(rowFacts('MultiInvaders')[1]).toEqual(['Best score', '1,500']);
  });

  test('un badge inconnu est signalé dans la console avec un texte de chaque langue', () => {
    for (const lang of GAME_LANGS) {
      expect([lang, typeof LANG[lang].badge_info_not_found]).toEqual([lang, 'string']);
      expect(LANG[lang].badge_info_not_found).toContain('{badgeId}');
    }
    show({ unlockedBadges: ['badge_disparu'] });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('badge_disparu'));
  });
});

const modeStats = modes => ({
  v: 1,
  modes,
  imported: { questions: 0, correct: 0 },
  arcadeTop5: {},
  review: {},
});
const session = (durationMs, date = 1) => ({ durationMs, date });
const played = (key, durations) => ({
  key,
  count: durations.length,
  totalMs: durations.reduce((sum, ms) => sum + ms, 0),
  best: durations.map(ms => session(ms)).sort((x, y) => x.durationMs - y.durationMs),
  recent: durations.map(ms => session(ms)),
});

describe('Tableau de bord : ce qui est enregistré, rien de moins', () => {
  test('Arcade : toutes les parties comptent, la moyenne porte sur toutes (n°5)', () => {
    show({
      modeStats: modeStats({ multisnake: { '×': { games: 8, total: 360, best: 80 } } }),
    });
    expect(rowFacts('MultiSnake')).toEqual([
      ['Nombre de parties', '8'],
      ['Meilleur score', '80'],
      ['Score moyen', '45'],
    ]);
  });

  test('Arcade : un surnom changé ne fait plus disparaître les scores (n°9)', () => {
    localStorage.setItem('arcadeScores_Zozo', JSON.stringify([999]));
    show({
      nickname: 'Zozo',
      modeStats: modeStats({ invasion: { '×': { games: 2, total: 300, best: 200 } } }),
    });
    expect(rowFacts('MultiInvaders')[0]).toEqual(['Nombre de parties', '2']);
  });

  test('« Ton parcours » compte aussi les réponses de Chrono (n°7)', () => {
    show({
      modeStats: modeStats({
        quiz: { '×': { questions: 10, correct: 8 } },
        chrono: { '×': { games: 1, questions: 12, correct: 10 } },
      }),
      bestStreak: 10,
    });
    const journey = [...document.querySelectorAll('.journey-list .journey-row dd')].map(txt);
    expect(journey).toEqual(['22', '18', '10']);
  });

  test('Chrono (D8) : une rangée, ses comptes détaillés par opération comme les autres modes, un temps par opération', () => {
    show({
      modeStats: modeStats({ chrono: { '×': { games: 3 }, '+': { games: 2 } } }),
      chronoStats: { buckets: [played('1,2,3,4,5,6,7,8,9,10|keypad', [25400, 30000])], basket: [] },
      chronoStatsByOperator: {
        '+': { buckets: [played('1,2,3,4,5,6,7,8,9,10|mcq', [18200])], basket: [{ a: 8, b: 7 }] },
      },
    });
    expect(rowFacts('Chrono')).toEqual([
      ['Nombre de parties', '5 (×Multiplication 3 · +Addition 2)'],
      ['Meilleur temps', '×Multiplication 25,4 s · +Addition 18,2 s'],
      ['Calculs à revoir', '1 (×Multiplication 0 · +Addition 1)'],
    ]);
  });

  test('Chrono : une opération qui n’a qu’un calcul ajouté à la main compte pour 0 partie', () => {
    show({
      modeStats: modeStats({ chrono: { '×': { games: 2 } } }),
      chronoStats: { buckets: [played('1,2,3,4,5,6,7,8,9,10|keypad', [25400])], basket: [] },
      chronoStatsByOperator: { '+': { buckets: [], basket: [{ a: 8, b: 7 }] } },
    });
    expect(rowFacts('Chrono')).toEqual([
      ['Nombre de parties', '2 (×Multiplication 2 · +Addition 0)'],
      ['Meilleur temps', '×Multiplication 25,4 s'],
      ['Calculs à revoir', '1 (×Multiplication 0 · +Addition 1)'],
    ]);
  });

  test('Défi : une opération jouée sans partie finie n’a pas de record à afficher', () => {
    show({
      modeStats: modeStats({
        challenge: {
          '×': { games: 1, questions: 12, correct: 10, best2: { hard: 90 } },
          '−': { games: 1, questions: 3, correct: 2, best2: {} },
        },
      }),
    });
    expect(rowFacts('Défi')).toEqual([
      ['Nombre de parties', '2 (×Multiplication 1 · −Soustraction 1)'],
      ['Meilleur score', '×Multiplication 90 (Difficile)'],
    ]);
  });

  test('Défi : un record d’avant la v108 ne s’affiche plus, le nouveau prend sa place', () => {
    // Le temps rendu était plus généreux avant la v108 : ces scores ne se battent plus. Ils
    // restent dans le profil (`best`) ; le tableau de bord montre ceux de la règle actuelle
    const old = { games: 3, questions: 90, correct: 88, best: { hard: 1216 } };
    show({ modeStats: modeStats({ challenge: { '×': old } }) });
    expect(rowFacts('Défi')).toEqual([
      ['Nombre de parties', '3'],
      ['Meilleur score', '—'],
    ]);
    show({ modeStats: modeStats({ challenge: { '×': { ...old, best2: { medium: 240 } } } }) });
    expect(rowFacts('Défi')[1]).toEqual(['Meilleur score', '240 (Moyen)']);
  });

  test('Chrono : le temps garde son signe quand une autre opération a été jouée sans temps', () => {
    show({
      modeStats: modeStats({ chrono: { '×': { games: 2 }, '+': { games: 1 } } }),
      chronoStats: { buckets: [played('1,2,3,4,5,6,7,8,9,10|keypad', [25400])], basket: [] },
    });
    expect(rowFacts('Chrono')[1]).toEqual(['Meilleur temps', '×Multiplication 25,4 s']);
  });

  test('un signe ne se sépare pas de sa valeur, une ligne ne commence pas par « · »', () => {
    show({
      modeStats: modeStats({ chrono: { '×': { games: 1 }, '−': { games: 1 } } }),
      chronoStats: { buckets: [played('1,2,3,4,5,6,7,8,9,10|keypad', [19400])], basket: [] },
      chronoStatsByOperator: {
        '−': { buckets: [played('1,2,3,4,5,6,7,8,9,10|keypad', [37900])], basket: [] },
      },
    });
    const best = [...document.querySelectorAll('li.score-row .score-facts > div')].find(
      div => txt(div.querySelector('dt')) === 'Meilleur temps'
    );
    const dd = best.querySelector('dd');
    expect([...dd.querySelectorAll('.score-part')].map(txt)).toEqual([
      '×Multiplication 19,4 s',
      '−Soustraction 37,9 s',
    ]);
    expect(dd.textContent).toContain(' · ');
  });

  test('parties d’avant la mise à jour, sans opération, à côté de parties notées', () => {
    show({
      modeStats: modeStats({
        challenge: {
          '×': { games: 1, questions: 12, correct: 10, best2: { hard: 90 } },
          '?': { games: 2, questions: 0, correct: 0, best2: { medium: 140 } },
        },
      }),
    });
    expect(rowFacts('Défi')).toEqual([
      ['Nombre de parties', '3 (×Multiplication 1 · avant la mise à jour 2)'],
      ['Meilleur score', '×Multiplication 90 (Difficile) · avant la mise à jour 140 (Moyen)'],
    ]);
  });

  test('Défi du jour : la rangée n’apparaît qu’après un premier défi réussi', () => {
    show({ modeStats: modeStats({ quiz: { '+': { questions: 3, correct: 3 } } }) });
    expect(rowFacts('Défi du jour')).toBeNull();
    show({ dailyChallengesCompleted: 1, modeStats: modeStats({}) });
    expect(rowFacts('Défi du jour')).toEqual([['Défis réussis', '1']]);
  });

  test('Aventure en + : ses niveaux ne s’inscrivent pas dans la grille des tables', () => {
    show({
      adventureProgressByOperator: {
        '+': { 1: { completed: true, stars: 3 }, 3: { completed: true, stars: 3 } },
      },
    });
    const filled = [...document.querySelectorAll('#dashboard-stars .star-cell')].map(
      cell => cell.querySelectorAll('.star-icon.is-filled').length
    );
    expect(filled.every(stars => stars === 0)).toBe(true);
    expect(txt(document.querySelector('.stars-summary'))).toBe('6 étoiles au total');
    expect(rowFacts('Aventure')).toEqual([
      ['Niveaux complétés', '2'],
      ['Étoiles', '6'],
    ]);
  });
});

describe('Tableau de bord : parties mélangées', () => {
  const arcade = (best, games = 1) => ({ games, total: best * games, best });
  const profile = {
    modeStats: { v: 1, modes: { multipop: { '×': arcade(300, 2) } } },
    mixStats: {
      multipop: { '×÷': arcade(700) },
      challenge: { '×÷': { games: 1, best2: { easy: 120 } } },
    },
  };

  test('leur ligne est à part, les records d’une opération seule ne bougent pas', () => {
    show(profile);
    const [games, best] = rowFacts('MultiPop');
    expect(games).toEqual([
      'Nombre de parties',
      '3 (×Multiplication 2 · ×÷Multiplication, Division 1)',
    ]);
    expect(best).toEqual([
      'Meilleur score',
      '×Multiplication 300 · ×÷Multiplication, Division 700',
    ]);
  });

  test('qui n’a joué qu’en mélange n’est pas un nouveau joueur', () => {
    show({ mixStats: { multimemory: { '×÷': arcade(60) } } });
    expect(txt(document.body)).not.toContain('Joue une partie : tes progrès');
    expect(rowFacts('MultiMemory')[0]).toEqual(['Nombre de parties', '1']);
  });
});

describe('Tableau de bord : tables du joueur jusqu’à 12', () => {
  const TO_12 = { maxTable: 12, globalExclusions: [], globalEnabled: false };
  const RACE = { tables: '3,7|mcq', count: 1 };
  const store12 = {
    '×': {
      buckets: [
        {
          key: RACE.tables,
          count: RACE.count,
          totalMs: 15000,
          best: [{ durationMs: 15000, date: 1 }],
          recent: [{ durationMs: 15000, date: 1 }],
        },
      ],
      basket: [{ a: 7, b: 12, due: 1 }],
    },
  };
  const cells = () =>
    [...document.querySelectorAll('#dashboard-stars .star-cell')].map(cell => [
      txt(cell.querySelector('.table-number')),
      cell.querySelectorAll('.star-icon').length,
      txt(cell.querySelector('.table-hint')),
    ]);

  test('11 et 12 n’entrent dans la grille que si elles sont à revoir, sans étoiles à gagner', () => {
    const review = { 7: '0000', 12: '0001' };
    const modeStats = { v: 1, modes: {}, review };
    show({ tablePreferences: TO_12, modeStats });
    expect(cells()).toHaveLength(11);
    expect(cells().at(6)).toEqual(['×7', 3, 'À revoir']);
    expect(cells().at(-1)).toEqual(['×12', 0, 'À revoir']);
    // Revenu à 10 : la grille d'avant
    show({ modeStats });
    expect(cells()).toHaveLength(10);
  });

  test('Découverte : « sur 12 » à 12, « sur 10 » à 10, où les tables de 11 et 12 ne comptent pas', () => {
    const discoveryProgress = { exploredTables: [3, 11, 12] };
    show({ tablePreferences: TO_12, discoveryProgress });
    expect(rowFacts('Découverte')).toEqual([['Déjà exploré', '3 tables sur 12']]);
    show({ discoveryProgress });
    expect(rowFacts('Découverte')).toEqual([['Déjà exploré', '1 table sur 10']]);
  });

  test('Chrono : le meilleur temps et la liste à revoir comptent aussi les courses jusqu’à 12', () => {
    show({ tablePreferences: TO_12, chronoStatsTo12: store12 });
    const facts = new Map(rowFacts('Chrono'));
    expect(facts.get('Meilleur temps')).toMatch(/15,0\ss/);
    expect(facts.get('Calculs à revoir')).toMatch(/1/);
  });

  test('Chrono à 10 : la liste compte ce que montre son menu, sans 7 × 12', () => {
    const chronoStats = { buckets: [], basket: [{ a: 6, b: 8, due: 1 }] };
    const reviewed = profile => new Map(rowFacts('Chrono', show(profile))).get('Calculs à revoir');
    expect(reviewed({ chronoStats, chronoStatsTo12: store12 })).toMatch(/^1\b/);
    const both = { tablePreferences: TO_12, chronoStats, chronoStatsTo12: store12 };
    expect(reviewed(both)).toMatch(/^2\b/);
  });

  test('affiché derrière la fenêtre des tables, il suit la limite', () => {
    document.getElementById('slide7').classList.add('active-slide');
    show({ tablePreferences: TO_12, discoveryProgress: { exploredTables: [3, 12] } });
    expect(rowFacts('Découverte')).toEqual([['Déjà exploré', '2 tables sur 12']]);
    TablePreferences.setMaxTable('Test', 10);
    expect(rowFacts('Découverte')).toEqual([['Déjà exploré', '1 table sur 10']]);
  });

  test('qui n’a qu’un calcul à revoir au-delà de 10 n’est pas un nouveau joueur', () => {
    const basketOnly = { '×': { buckets: [], basket: store12['×'].basket } };
    show({ chronoStatsTo12: basketOnly });
    expect(document.querySelector('.dashboard-welcome')).toBeNull();
    show({});
    expect(document.querySelector('.dashboard-welcome')).not.toBeNull();
  });
});
