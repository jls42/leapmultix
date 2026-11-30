/* eslint-env jest, node */
/**
 * MultiTurbo, le moteur (sans dessin) : une rangée de portes descend vers la voiture, une
 * porte par voie, une seule avec la bonne réponse. À l'arrivée, la voie de la voiture décide :
 * bonne porte, mauvaise porte (elle tombe, le même calcul revient) ou voie vide (rien ne
 * compte). Le turbo fait arriver la rangée tout de suite, sauf pour un calcul déjà raté. La
 * première rangée attend le premier geste. Le temps est celui du jeu (tick).
 */
import { describe, test, expect } from '@jest/globals';

const { getDifficultySettings } = await import('../js/difficulty.js');
const { drawArcadeQuestion, arcadeAnswers } = await import('../js/arcade-answers.js');
const { BOOST_MS, RETURN_MS, SPEED_UP, FASTEST, raceRhythm, Race } = await import(
  '../js/multiturbo-engine.js'
);

const SOLVED_MS = 1500;
const LEVELS = ['debutant', 'moyen', 'difficile'];
const STEP_MS = 10;
/** Voies de la route d'essai : la bonne réponse (12) au milieu, sous la voiture */
const LEFT = 0;
const MIDDLE = 1;
const RIGHT = 2;

/** Une course au premier calcul posé : 5 à gauche, 12 (la bonne réponse) au milieu, 30 à droite */
function raceOf(level = 'debutant', lanes = 3) {
  const game = new Race({
    lanes,
    ...raceRhythm(getDifficultySettings(level)),
    solvedMs: SOLVED_MS,
  });
  game.ask(12, [5, 12, 30, 44].slice(0, lanes));
  return game;
}

/**
 * Laisse passer le temps du jeu jusqu'au prochain événement
 * @returns {{event: string|null, time: number}} l'événement et le temps écoulé (null après
 *   maxMs sans rien)
 */
function untilEvent(game, maxMs = 20000) {
  for (let time = STEP_MS; time <= maxMs; time += STEP_MS) {
    const event = game.tick(STEP_MS);
    if (event) return { event, time };
  }
  return { event: null, time: maxMs };
}

/** Fait descendre la rangée jusqu'à une avancée donnée ; échoue si elle n'y arrive jamais */
function descendTo(game, progress) {
  for (let step = 0; game.progress < progress; step++) {
    if (step > 5000) throw new Error(`la rangée n'atteint pas ${progress}`);
    game.tick(STEP_MS);
  }
}

/** Une course déjà lancée (premier geste fait), la voiture dans la voie voulue */
function startedRace(lane = MIDDLE, level = 'debutant') {
  const game = raceOf(level);
  game.steer(lane);
  game.begin();
  return game;
}

/** Joue un calcul gagné du premier coup, jusqu'au calcul suivant posé */
function winOne(game) {
  game.steer(MIDDLE);
  game.boost();
  expect(untilEvent(game).event).toBe('right');
  expect(untilEvent(game).event).toBe('done');
  game.ask(12, [5, 12, 30]);
}

describe('MultiTurbo : la route et le rythme du niveau', () => {
  test('une rangée met 6 s en Débutant, 4,5 s en Moyen, 3,5 s en Difficile', () => {
    expect(LEVELS.map(level => raceRhythm(getDifficultySettings(level)))).toEqual([
      { rowMs: 6000 },
      { rowMs: 4500 },
      { rowMs: 3500 },
    ]);
  });

  test('trois réponses pour un calcul : toutes différentes, une seule bonne (4 opérations)', () => {
    for (const operator of ['×', '+', '−', '÷']) {
      for (const level of LEVELS) {
        const settings = getDifficultySettings(level);
        for (let draw = 0; draw < 60; draw++) {
          const question = drawArcadeQuestion(operator, settings);
          const answers = arcadeAnswers(question, operator, settings, 3);
          expect(new Set(answers).size).toBe(3);
          expect(answers.filter(value => value === question.answer)).toHaveLength(1);
        }
      }
    }
  });

  test('une porte par voie, de gauche à droite ; la voiture part au milieu', () => {
    const game = raceOf();
    expect(game.gates.map(gate => [gate.lane, gate.value, gate.correct, gate.out])).toEqual([
      [LEFT, 5, false, false],
      [MIDDLE, 12, true, false],
      [RIGHT, 30, false, false],
    ]);
    expect(game.lane).toBe(MIDDLE);
    expect(raceOf('debutant', 4).lane).toBe(1);
  });

  test('sans calcul, le temps ne fait rien', () => {
    const idle = new Race({ lanes: 3, rowMs: 6000, solvedMs: SOLVED_MS });
    expect(untilEvent(idle).event).toBeNull();
    expect(idle.phase).toBe('waiting');
    expect(idle.canBoost()).toBe(false);
  });
});

describe('MultiTurbo : la première rangée attend le premier geste', () => {
  test('tant que le joueur n’a rien fait, la rangée reste en haut et rien ne compte', () => {
    const game = raceOf();
    expect(game.phase).toBe('ready');
    expect(untilEvent(game, 30000).event).toBeNull();
    expect(game.progress).toBe(0);
    expect(game.started).toBe(false);
    expect(game.openGates()).toHaveLength(3);
  });

  test('tout geste la lance, même s’il ne change pas de voie', () => {
    const game = raceOf();
    expect(game.steer(MIDDLE)).toBe(false);
    expect(game.phase).toBe('approach');
    expect(game.started).toBe(true);

    const moved = raceOf();
    expect(moved.steer(RIGHT)).toBe(true);
    expect(moved.phase).toBe('approach');
  });

  test('les rangées suivantes de la partie descendent toutes seules', () => {
    const game = startedRace(MIDDLE);
    winOne(game);
    expect(game.phase).toBe('approach');
    expect(untilEvent(game).event).toBe('right');
  });
});

describe('MultiTurbo : la rangée arrive sur la voiture', () => {
  test('elle met le temps du niveau, et la bonne porte gagne', () => {
    for (const level of LEVELS) {
      const game = startedRace(MIDDLE, level);
      const { event, time } = untilEvent(game);
      expect(event).toBe('right');
      expect(time).toBeGreaterThanOrEqual(game.rowMs);
      expect(time).toBeLessThanOrEqual(game.rowMs + 2 * STEP_MS);
      expect(game.phase).toBe('solved');
      expect(game.progress).toBe(1);
    }
  });

  test('après le temps de lire le calcul complet, on attend le calcul suivant', () => {
    const game = startedRace(MIDDLE);
    untilEvent(game);
    const { event, time } = untilEvent(game);
    expect(event).toBe('done');
    expect(time).toBe(SOLVED_MS);
    expect(game.phase).toBe('waiting');
    expect(game.gates).toEqual([]);
  });

  test('mauvaise porte : elle tombe, et le même calcul revient en haut de la route', () => {
    const game = startedRace(LEFT);
    expect(untilEvent(game).event).toBe('wrong');
    expect(game.phase).toBe('missed');
    expect(game.missed).toBe(true);
    expect(game.openGates().map(gate => gate.value)).toEqual([12, 30]);

    const back = untilEvent(game);
    expect(back).toEqual({ event: 'again', time: RETURN_MS });
    expect(game.phase).toBe('approach');
    expect(game.progress).toBe(0);
    expect(game.openGates().map(gate => gate.value)).toEqual([12, 30]);
  });

  test('voie sans porte : rien ne compte, la rangée revient', () => {
    const game = startedRace(LEFT);
    untilEvent(game); // mauvaise porte : la voie de gauche est vide
    untilEvent(game); // la rangée revient
    expect(game.gateAhead()).toBeNull();
    expect(untilEvent(game).event).toBe('empty');
    expect(game.phase).toBe('passed');
    expect(game.openGates().map(gate => gate.value)).toEqual([12, 30]);
    expect(untilEvent(game)).toEqual({ event: 'again', time: RETURN_MS });
  });

  test('après deux erreurs, seule la bonne porte reste, et elle gagne', () => {
    const game = startedRace(LEFT);
    expect(untilEvent(game).event).toBe('wrong');
    untilEvent(game);
    game.steer(RIGHT);
    expect(untilEvent(game).event).toBe('wrong');
    untilEvent(game);
    expect(game.openGates().map(gate => gate.value)).toEqual([12]);
    game.steer(MIDDLE);
    expect(untilEvent(game).event).toBe('right');
  });

  test('la porte franchie se retient le temps de la montrer, puis s’oublie', () => {
    const won = startedRace(MIDDLE);
    expect(won.hit).toBeNull();
    untilEvent(won);
    expect(won.hit).toMatchObject({ lane: MIDDLE, value: 12, correct: true });
    untilEvent(won);
    expect(won.hit).toBeNull();

    const lost = startedRace(LEFT);
    untilEvent(lost);
    expect(lost.hit).toMatchObject({ lane: LEFT, value: 5, out: true });
    untilEvent(lost); // la rangée revient
    expect(lost.hit).toBeNull();
    untilEvent(lost); // voie vide
    expect(lost.hit).toBeNull();
  });

  test('la voie compte à l’arrivée : un changement au dernier moment est pris', () => {
    const game = startedRace(LEFT);
    descendTo(game, 0.99);
    game.steer(MIDDLE);
    expect(untilEvent(game).event).toBe('right');
  });
});

describe('MultiTurbo : la voiture change de voie', () => {
  test('elle ne sort pas de la route', () => {
    const game = startedRace(MIDDLE);
    expect(game.steer(-1)).toBe(true);
    expect(game.lane).toBe(LEFT);
    expect(game.steer(-1)).toBe(false);
    expect(game.steer(7)).toBe(true);
    expect(game.lane).toBe(RIGHT);
    expect(game.steer(3)).toBe(false);
  });

  test('elle bouge aussi pendant le calcul complet et pendant le retour de la rangée', () => {
    const solved = startedRace(MIDDLE);
    untilEvent(solved);
    expect(solved.steer(LEFT)).toBe(true);

    const missed = startedRace(LEFT);
    untilEvent(missed);
    expect(missed.steer(MIDDLE)).toBe(true);
  });
});

describe('MultiTurbo : le turbo', () => {
  test('la rangée arrive en un instant, d’où qu’elle parte', () => {
    for (const progress of [0, 0.5, 0.9]) {
      const game = startedRace(MIDDLE);
      descendTo(game, progress);
      expect(game.boost()).toBe(true);
      expect(game.phase).toBe('boost');
      expect(untilEvent(game)).toEqual({ event: 'right', time: BOOST_MS });
    }
  });

  test('la rangée avance sans jamais reculer pendant le turbo', () => {
    const game = startedRace(MIDDLE);
    descendTo(game, 0.4);
    game.boost();
    let last = game.progress;
    for (let time = 0; time < BOOST_MS - STEP_MS; time += STEP_MS) {
      game.tick(STEP_MS);
      expect(game.progress).toBeGreaterThan(last);
      last = game.progress;
    }
    expect(last).toBeLessThan(1);
  });

  test('il verrouille la voie : on ne change plus d’avis', () => {
    const game = startedRace(LEFT);
    game.boost();
    expect(game.steer(MIDDLE)).toBe(false);
    expect(game.lane).toBe(LEFT);
    expect(untilEvent(game).event).toBe('wrong');
  });

  test('lancé sur la rangée qui attend, il est aussi le premier geste', () => {
    const game = raceOf();
    expect(game.canBoost()).toBe(true);
    expect(game.boost()).toBe(true);
    expect(game.started).toBe(true);
    expect(untilEvent(game)).toEqual({ event: 'right', time: BOOST_MS });
  });

  test('plus de turbo pour un calcul déjà raté : la rangée met tout son temps', () => {
    const game = startedRace(LEFT);
    game.boost();
    expect(untilEvent(game).event).toBe('wrong');
    expect(game.canBoost()).toBe(false);
    untilEvent(game); // la rangée revient
    game.steer(MIDDLE);
    expect(game.canBoost()).toBe(false);
    expect(game.boost()).toBe(false);
    expect(game.phase).toBe('approach');
    const { event, time } = untilEvent(game);
    expect(event).toBe('right');
    expect(time).toBeGreaterThanOrEqual(game.rowMs);
  });

  test('il revient au calcul suivant', () => {
    const game = startedRace(LEFT);
    untilEvent(game); // raté
    untilEvent(game); // la rangée revient
    game.steer(MIDDLE);
    untilEvent(game); // gagné
    untilEvent(game); // calcul complet lu
    game.ask(12, [5, 12, 30]);
    expect(game.canBoost()).toBe(true);
  });

  test('aucun turbo pendant le calcul complet ni pendant un retour de rangée', () => {
    const solved = startedRace(MIDDLE);
    untilEvent(solved);
    expect(solved.boost()).toBe(false);
    expect(solved.phase).toBe('solved');
  });
});

describe('MultiTurbo : la route accélère, et une erreur rend du temps', () => {
  test('chaque bonne réponse raccourcit la rangée suivante de 5 %, jusqu’à 60 % du temps', () => {
    const game = startedRace(MIDDLE);
    expect(game.rowDuration()).toBe(6000);
    winOne(game);
    expect(game.rowDuration()).toBeCloseTo(6000 * SPEED_UP, 6);
    for (let win = 0; win < 30; win++) winOne(game);
    expect(game.pace).toBe(FASTEST);
    expect(game.rowDuration()).toBeCloseTo(6000 * FASTEST, 6);
  });

  test('une erreur rend un cran, jamais plus que le temps du niveau', () => {
    const fresh = startedRace(LEFT);
    untilEvent(fresh);
    expect(fresh.pace).toBe(1);

    const game = startedRace(MIDDLE);
    winOne(game);
    winOne(game);
    game.steer(LEFT);
    expect(untilEvent(game).event).toBe('wrong');
    expect(game.pace).toBeCloseTo(SPEED_UP, 6);
  });

  test('la rangée qui revient après une erreur met le temps rendu', () => {
    const game = startedRace(MIDDLE);
    for (let win = 0; win < 4; win++) winOne(game);
    game.steer(LEFT);
    untilEvent(game); // raté
    untilEvent(game); // la rangée revient
    game.steer(MIDDLE);
    const { event, time } = untilEvent(game);
    expect(event).toBe('right');
    const expected = 6000 * SPEED_UP ** 3;
    expect(time).toBeGreaterThanOrEqual(Math.floor(expected));
    expect(time).toBeLessThanOrEqual(expected + 2 * STEP_MS);
  });
});
