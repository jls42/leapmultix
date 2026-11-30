/* eslint-env jest, node */
/**
 * MultiTurbo en jeu : le calcul au bandeau, ses nombres sur les portes d'une rangée qui
 * descend vers la voiture. La première rangée attend le premier geste. Être dans la voie de
 * la bonne réponse à l'arrivée : 100 points, le calcul complet, puis un autre calcul.
 * Mauvaise porte : jusqu'à 50 points de moins, la porte tombe, le même calcul revient. Voie
 * vide : rien ne compte. Toucher une voie y envoie la voiture, glisser la fait suivre le
 * doigt ; un toucher simple sur sa propre voie lance le turbo, jamais après une erreur.
 * Clavier : flèches gauche et droite, puis flèche haut, Entrée ou Espace. Rien en pause.
 * L'horloge du jeu est avancée à la main (step).
 */
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import {
  FR,
  AudioManager,
  gameState,
  noteArcadePlay,
  recordArcadeAnswer,
  showSolvedQuestion,
  setArcadeActive,
  mountBoard,
  placeBoard,
  unmountBoard,
  keyOn,
  pauseArcadeGame,
} from './helpers/board-game-bench.mjs';

const { TurboGame, GATE_POINTS, MISS_PENALTY, LANES, SLIDE_MS } = await import(
  '../js/arcade-multiturbo.js'
);
const { BOOST_MS, RETURN_MS } = await import('../js/multiturbo-engine.js');
const { laneCenter } = await import('../js/multiturbo-renderer.js');

const SOLVED_MS = 1500;
// Niveau Moyen : une rangée met 4,5 s à descendre
const ROW_MS = 4500;

let game;
let canvas;
let playSound;

const press = key => keyOn(canvas, key);
const status = () => document.querySelector('.multiturbo-announcer[role="status"]').textContent;
const banner = () => document.querySelector('.arcade-question').textContent;
const shownScore = () => document.getElementById('multiturbo-info-score').textContent;
const rightLane = () => game.race.gates.find(gate => gate.correct).lane;
const wrongLane = () => game.race.openGates().find(gate => !gate.correct).lane;
const sounds = name => playSound.mock.calls.filter(([played]) => played === name).length;

// Un événement de pointeur (jsdom n'a pas PointerEvent : un MouseEvent et son pointerType)
function pointer(type, lane, pointerType = 'mouse') {
  const event = new MouseEvent(type, {
    clientX: laneCenter(game.layout, lane),
    clientY: game.layout.height / 2,
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  canvas.dispatchEvent(event);
  return event;
}

/** Appui puis relâché au même endroit : un clic, ou un toucher simple */
function tapLane(lane, pointerType = 'mouse') {
  const down = pointer('pointerdown', lane, pointerType);
  pointer('pointerup', lane, pointerType);
  return down;
}

/** La voiture dans une voie (premier geste compris), sans turbo */
function driveTo(lane) {
  if (lane !== game.race.lane) tapLane(lane);
  else game.race.begin();
}

/** La rangée descend jusqu'à la voiture */
const arrive = () => game.step(game.race.rowDuration() + 1);

/** Un calcul gagné du premier coup, jusqu'au calcul suivant */
function winOne() {
  driveTo(rightLane());
  arrive();
  game.step(SOLVED_MS);
}

/** Une mauvaise porte, jusqu'au retour de la rangée en haut de la route */
function missOne() {
  driveTo(wrongLane());
  arrive();
  game.step(RETURN_MS);
}

beforeEach(() => {
  canvas = mountBoard('multiturbo');
  // Le son n'est pas coupé : les sons demandés se comptent, sans rien jouer
  jest.spyOn(AudioManager, 'isMuted').mockReturnValue(false);
  playSound = jest.spyOn(AudioManager, 'playSound').mockImplementation(() => undefined);
  gameState.avatar = 'panda';
  game = new TurboGame(canvas.id, { difficulty: 'moyen', operator: '×' });
  game.start();
  // La boucle d'images arrêtée, l'Arcade est « en cours » : les tests avancent l'horloge à
  // la main (step) et les pastilles de points jouent leur son
  cancelAnimationFrame(game.frameId);
  setArcadeActive(true);
  placeBoard(canvas, game.layout);
  playSound.mockClear();
});

afterEach(() => {
  unmountBoard(game);
  gameState.avatar = undefined;
});

describe('MultiTurbo : une partie', () => {
  test('le calcul au bandeau ; trois portes, une seule avec la bonne réponse', () => {
    const { a, b } = game.question;
    expect(banner()).toBe(`${a} × ${b} = ?`);
    expect(LANES).toBe(3);
    expect(game.race.openGates()).toHaveLength(3);
    expect(game.race.gates.filter(gate => gate.correct)).toHaveLength(1);
    expect(game.race.gates.at(rightLane()).value).toBe(a * b);
    expect(new Set(game.race.gates.map(gate => gate.value)).size).toBe(3);
  });

  test('tant que le joueur n’a rien fait : la rangée attend, rien ne compte', () => {
    game.step(30000);
    expect(game.race.phase).toBe('ready');
    expect(game.race.progress).toBe(0);
    expect(game.score).toBe(0);
    expect(recordArcadeAnswer).not.toHaveBeenCalled();
    expect(noteArcadePlay).not.toHaveBeenCalled();
    expect(playSound).not.toHaveBeenCalled();
    // La route est à l'arrêt, elle aussi
    expect(game.scroll).toBe(0);
  });

  test('à la souris : cliquer une voie y envoie la voiture, et la rangée part', () => {
    const lane = game.race.lane === 0 ? 2 : 0;
    pointer('pointerdown', lane);
    expect(game.race.lane).toBe(lane);
    expect(game.race.phase).toBe('approach');
    expect(noteArcadePlay).toHaveBeenCalledTimes(1);
    pointer('pointerup', lane);
    // Un clic sur une autre voie n'est pas un turbo
    expect(game.race.phase).toBe('approach');
  });

  test('la voiture glisse vers sa voie, sans retard pour les règles', () => {
    tapLane(0);
    expect(game.race.lane).toBe(0);
    expect(game.carLane).toBe(1);
    game.step(SLIDE_MS / 2);
    expect(game.carLane).toBeCloseTo(0.5, 6);
    game.step(SLIDE_MS);
    expect(game.carLane).toBe(0);
  });

  test('bonne porte : 100 points à l’arrivée, le calcul complet, puis un autre', () => {
    const { a, b } = game.question;
    driveTo(rightLane());
    // La rangée descend encore : rien ne compte avant qu'elle arrive
    game.step(ROW_MS - 200);
    expect(game.score).toBe(0);
    expect(recordArcadeAnswer).not.toHaveBeenCalled();
    game.step(300);
    expect(game.score).toBe(GATE_POINTS);
    expect(shownScore()).toBe('100');
    expect(recordArcadeAnswer).toHaveBeenCalledTimes(1);
    expect(recordArcadeAnswer).toHaveBeenCalledWith('×', a, b, true);
    expect(showSolvedQuestion).toHaveBeenCalledWith({ operator: '×', a, b });
    expect(playSound).toHaveBeenCalledWith('good', expect.anything());
    const solved = game.question;
    game.step(SOLVED_MS);
    expect(game.question).not.toBe(solved);
    expect(banner()).toMatch(/ = \?$/);
    expect(game.race.openGates()).toHaveLength(3);
    // La partie est lancée : la rangée suivante descend toute seule
    expect(game.race.phase).toBe('approach');
  });

  test('mauvaise porte : jusqu’à 50 points de moins, jamais sous zéro, la porte tombe', () => {
    const { a, b } = game.question;
    const lane = wrongLane();
    driveTo(lane);
    arrive();
    expect(game.score).toBe(0);
    expect(recordArcadeAnswer).toHaveBeenCalledWith('×', a, b, false);
    expect(sounds('bad')).toBe(1);
    expect(game.race.openGates().map(gate => gate.lane)).not.toContain(lane);
    game.step(RETURN_MS);
    // Le même calcul revient
    expect(game.question).toEqual(expect.objectContaining({ a, b }));
    expect(banner()).toBe(`${a} × ${b} = ?`);
    winOne();
    expect(game.score).toBe(GATE_POINTS);
    driveTo(wrongLane());
    arrive();
    expect(game.score).toBe(GATE_POINTS - MISS_PENALTY);
    expect(shownScore()).toBe('50');
  });

  test('voie vide : rien ne compte, ni point, ni erreur, ni son', () => {
    missOne();
    recordArcadeAnswer.mockClear();
    playSound.mockClear();
    const before = game.score;
    // La voiture est restée dans la voie de la porte tombée
    arrive();
    expect(game.race.phase).toBe('passed');
    expect(game.score).toBe(before);
    expect(recordArcadeAnswer).not.toHaveBeenCalled();
    expect(playSound).not.toHaveBeenCalled();
  });

  test('les portes et la voie de la voiture sont publiées sur le plateau (tests de bout en bout)', () => {
    const values = game.race.gates.map(gate => gate.value);
    expect(canvas.dataset.turboGates).toBe(values.join(','));
    expect(canvas.dataset.turboLane).toBe('1');
    const lane = wrongLane();
    driveTo(lane);
    expect(canvas.dataset.turboLane).toBe(String(game.race.lane));
    arrive();
    expect(canvas.dataset.turboGates.split(',').at(lane)).toBe('');
    expect(canvas.dataset.turboGates.split(',').filter(Boolean)).toHaveLength(2);
  });
});

describe('MultiTurbo : le turbo', () => {
  test('un clic sur sa propre voie, relâché : la rangée arrive tout de suite', () => {
    driveTo(rightLane());
    game.step(SLIDE_MS);
    pointer('pointerdown', rightLane());
    // L'appui seul ne lance rien : c'est en se levant que le doigt fonce
    expect(game.race.phase).toBe('approach');
    pointer('pointerup', rightLane());
    expect(game.race.phase).toBe('boost');
    game.step(BOOST_MS);
    expect(game.score).toBe(GATE_POINTS);
  });

  test('sur la rangée qui attend : un toucher sur sa voie est le premier geste, et fonce', () => {
    tapLane(game.race.lane);
    expect(game.race.phase).toBe('boost');
    expect(noteArcadePlay).toHaveBeenCalledTimes(1);
  });

  test('glisser depuis sa voie : la voiture suit le doigt, sans turbo au lâcher', () => {
    const from = game.race.lane;
    pointer('pointerdown', from);
    pointer('pointermove', 2);
    expect(game.race.lane).toBe(2);
    pointer('pointermove', 0);
    expect(game.race.lane).toBe(0);
    // Revenu sur la voie de départ, puis levé : toujours pas un toucher simple
    pointer('pointermove', from);
    pointer('pointerup', from);
    expect(game.race.lane).toBe(from);
    expect(game.race.phase).toBe('approach');
  });

  test('un pointeur qui bouge sans appui (souris qui survole) ne déplace rien', () => {
    pointer('pointermove', 0);
    expect(game.race.lane).toBe(1);
    expect(game.race.phase).toBe('ready');
    expect(noteArcadePlay).not.toHaveBeenCalled();
  });

  test('un geste interrompu (pointercancel) ne lance pas le turbo', () => {
    pointer('pointerdown', game.race.lane);
    pointer('pointercancel', game.race.lane);
    expect(game.race.phase).toBe('ready');
    // Et le relâché suivant n'en hérite pas
    pointer('pointerup', game.race.lane);
    expect(game.race.phase).toBe('ready');
  });

  test('plus de turbo après une erreur : la rangée met tout son temps', () => {
    missOne();
    const lane = rightLane();
    driveTo(lane);
    tapLane(lane);
    expect(game.race.phase).toBe('approach');
    game.step(BOOST_MS);
    expect(game.score).toBe(0);
    arrive();
    expect(game.score).toBe(GATE_POINTS);
  });

  test('le bruit du turbo part dans le geste du joueur, une fois par turbo', () => {
    const lane = game.race.lane;
    pointer('pointerdown', lane);
    expect(sounds('turbo')).toBe(0);
    pointer('pointerup', lane);
    // Avant toute image du jeu : c'est le geste qui demande le son, pas la boucle
    expect(sounds('turbo')).toBe(1);
    // Déjà lancé : ni un second toucher ni une touche ne le rejouent
    tapLane(lane);
    press('ArrowUp');
    expect(sounds('turbo')).toBe(1);
    game.step(BOOST_MS);
    expect(sounds('turbo')).toBe(1);
  });

  test('le bruit du turbo au clavier : flèche haut, Entrée et Espace', () => {
    for (const key of ['ArrowUp', 'Enter', ' ']) {
      playSound.mockClear();
      game.race.steer(rightLane());
      press(key);
      expect(sounds('turbo')).toBe(1);
      game.step(BOOST_MS);
      game.step(SOLVED_MS);
    }
  });

  test('pas de bruit de turbo en glissant, ni sur un geste interrompu', () => {
    const from = game.race.lane;
    pointer('pointerdown', from);
    pointer('pointermove', 2);
    pointer('pointermove', from);
    pointer('pointerup', from);
    pointer('pointerdown', from);
    pointer('pointercancel', from);
    pointer('pointerup', from);
    expect(game.race.phase).toBe('approach');
    expect(sounds('turbo')).toBe(0);
  });

  test('pas de bruit de turbo après une erreur, ni en pause', () => {
    missOne();
    const lane = rightLane();
    driveTo(lane);
    tapLane(lane);
    press('ArrowUp');
    expect(game.race.phase).toBe('approach');
    expect(sounds('turbo')).toBe(0);
    winOne();
    playSound.mockClear();
    pauseArcadeGame();
    tapLane(game.race.lane);
    press('Enter');
    expect(game.race.phase).not.toBe('boost');
    expect(sounds('turbo')).toBe(0);
  });

  test('pendant le turbo, la voie est verrouillée', () => {
    const lane = game.race.lane;
    tapLane(lane);
    tapLane(lane === 0 ? 2 : 0);
    expect(game.race.lane).toBe(lane);
  });

  test('le plateau garde le geste même si le doigt en sort (capture du pointeur)', () => {
    canvas.setPointerCapture = jest.fn();
    const down = pointer('pointerdown', 0);
    expect(canvas.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(down.pointerId);
    pointer('pointerup', 0);
    // Un navigateur qui la refuse ne casse pas le geste
    canvas.setPointerCapture = () => {
      throw new Error('pointeur déjà relâché');
    };
    expect(() => tapLane(2)).not.toThrow();
    expect(game.race.lane).toBe(2);
    delete canvas.setPointerCapture;
  });

  test('au doigt : la voie touchée, sans défilement de la page', () => {
    const lane = game.race.lane === 0 ? 2 : 0;
    const down = tapLane(lane, 'touch');
    expect(down.defaultPrevented).toBe(true);
    expect(game.race.lane).toBe(lane);
    expect(tapLane(lane, 'mouse').defaultPrevented).toBe(false);
  });
});

describe('MultiTurbo : la pause et la route', () => {
  test('en pause : aucun geste ne compte', () => {
    driveTo(0);
    noteArcadePlay.mockClear();
    pauseArcadeGame();
    tapLane(2);
    press('ArrowRight');
    press('ArrowUp');
    expect(game.race.lane).toBe(0);
    expect(game.race.phase).toBe('approach');
    expect(noteArcadePlay).not.toHaveBeenCalled();
  });

  test('un appui avant la pause, relâché pendant : pas de turbo', () => {
    driveTo(1);
    pointer('pointerdown', 1);
    pauseArcadeGame();
    pointer('pointerup', 1);
    expect(game.race.phase).toBe('approach');
  });

  test('la route défile avec la rangée, plus vite pendant le turbo', () => {
    const travel = game.layout.arriveY - game.layout.startY;
    driveTo(rightLane());
    game.step(ROW_MS / 2);
    expect(game.scroll).toBeCloseTo(travel / 2, 3);
    const before = game.scroll;
    tapLane(rightLane());
    game.step(BOOST_MS / 2);
    expect(game.scroll - before).toBeCloseTo(travel / 4, 3);
  });

  test('entre deux rangées, la voiture garde son allure', () => {
    driveTo(rightLane());
    arrive();
    const before = game.scroll;
    game.step(450);
    const travel = game.layout.arriveY - game.layout.startY;
    expect(game.scroll - before).toBeCloseTo((travel * 450) / game.race.rowDuration(), 3);
  });

  test('mouvements réduits : la voiture change de voie d’un coup, la route ne défile pas', () => {
    game.reducedMotion = true;
    tapLane(0);
    game.step(1);
    expect(game.carLane).toBe(0);
    game.step(1000);
    expect(game.scroll).toBe(0);
    // La rangée, elle, avance : c'est l'horloge du jeu
    expect(game.race.progress).toBeGreaterThan(0.2);
  });
});

describe('MultiTurbo au clavier', () => {
  test('la route a le focus et dit comment jouer au clavier', () => {
    expect(document.activeElement).toBe(canvas);
    const help = document.getElementById(canvas.getAttribute('aria-describedby'));
    expect(help.textContent).toBe(FR['arcade.controls.multiturbo.keyboard']);
  });

  test('les flèches changent de voie, sans sortir de la route, et la voie est annoncée', () => {
    const values = game.race.gates.map(gate => gate.value);
    press('ArrowLeft');
    expect(game.race.lane).toBe(0);
    expect(status()).toBe(`Voie 1\u00a0: ${values.at(0)}`);
    expect(noteArcadePlay).toHaveBeenCalledTimes(1);
    // Au bord de la route, la voiture reste dans sa voie
    press('ArrowLeft');
    expect(game.race.lane).toBe(0);
    press('ArrowRight');
    press('ArrowRight');
    expect(game.race.lane).toBe(2);
    expect(status()).toBe(`Voie 3\u00a0: ${values.at(2)}`);
    press('ArrowRight');
    expect(game.race.lane).toBe(2);
  });

  test('flèche haut lance le turbo ; Entrée et Espace aussi', () => {
    for (const key of ['ArrowUp', 'Enter', ' ']) {
      game.race.steer(rightLane());
      press(key);
      expect(game.race.phase).toBe('boost');
      game.step(BOOST_MS);
      game.step(SOLVED_MS);
    }
    expect(game.score).toBe(3 * GATE_POINTS);
  });

  test('chaque rangée est annoncée : ses portes de gauche à droite, puis la voie de la voiture', () => {
    press('ArrowLeft');
    press('ArrowRight');
    game.race.steer(rightLane());
    arrive();
    game.step(SOLVED_MS);
    const [left, middle, right] = game.race.gates.map(gate => gate.value);
    const lane = game.race.lane + 1;
    expect(status()).toBe(
      `Voie 1\u00a0: ${left}, Voie 2\u00a0: ${middle}, Voie 3\u00a0: ${right}. Ta voiture est dans la voie ${lane}`
    );
  });

  test('après une erreur, la rangée qui revient annonce la voie vide', () => {
    press('ArrowUp'); // le clavier est en jeu
    game.step(BOOST_MS);
    if (game.race.phase === 'solved') {
      // La bonne réponse était sous la voiture : un autre calcul, raté cette fois
      game.step(SOLVED_MS);
      game.race.steer(wrongLane());
      arrive();
    }
    const fallen = game.race.gates.find(gate => gate.out).lane + 1;
    game.step(RETURN_MS);
    expect(status()).toContain(`Voie ${fallen}\u00a0: vide`);
    expect(status()).toMatch(/Ta voiture est dans la voie \d$/);
  });

  test('à la souris, pas d’annonce : le clavier seul les donne', () => {
    tapLane(0);
    arrive();
    game.step(Math.max(SOLVED_MS, RETURN_MS));
    expect(status()).toBe('');
  });

  test('après un clic, les annonces du clavier s’arrêtent', () => {
    press('ArrowLeft');
    const said = status();
    expect(said).not.toBe('');
    tapLane(2);
    arrive();
    game.step(Math.max(SOLVED_MS, RETURN_MS));
    expect(status()).toBe(said);
  });

  test('les touches du jeu ne font pas défiler la page', () => {
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Enter', ' ']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      canvas.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });

  test('les autres touches ne font rien, et laissent la page les traiter', () => {
    const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
    canvas.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(game.race.phase).toBe('ready');
  });
});

describe('MultiTurbo : voiture et réglages', () => {
  test('le kart du héros du joueur, donné au dessin de la route', async () => {
    expect(game.kartSprite.spec).toMatchObject({ source: 'panda_voiture', fallbacks: [] });
    const { kartBox, carPlace } = await import('../js/multiturbo-renderer.js');
    const image = { naturalWidth: 1024, naturalHeight: 1024 };
    game.kartSprite = { image, aspect: 1, request: jest.fn(), facing: 'right' };
    const drawImage = jest.spyOn(game.ctx, 'drawImage');
    game.draw();
    const place = kartBox(
      carPlace({ layout: game.layout, game: game.race, carLane: game.carLane, reducedMotion: true })
    );
    const drawn = drawImage.mock.calls.filter(call => call[0] === image);
    expect(drawn).toHaveLength(1);
    expect(drawn[0][3]).toBeCloseTo(place.width);
  });

  test('une fête sans kart : pas d’image, la voiture dessinée avec la tête costumée', async () => {
    const { wearSeason } = await import('../js/core/seasons.js');
    game.cleanup();
    try {
      // Une fête à venir, dont les karts ne sont pas encore dessinés
      wearSeason({ id: 'feteavenir', costumes: ['heads'] });
      game = new TurboGame(canvas.id, { difficulty: 'moyen' });
      game.start();
      expect(game.kartSprite).toBeNull();
      expect(game.headSprite.spec.source).toBe('panda_feteavenir_head_avatar');
      expect(() => game.draw()).not.toThrow();
    } finally {
      wearSeason(null);
    }
  });

  test('la tête du héros du joueur au volant, dans la voiture à sa couleur', () => {
    expect(game.headSprite.spec.source).toBe('panda_head_avatar');
    expect(game.headSprite.spec.fallbacks).toEqual(['panda_head_avatar_128x128.png']);
    expect(game.carColors).toEqual({ body: '#e2483d', edge: '#9b2a22' });
    expect(game.grassSprite.spec.source).toBe('herbe');
  });

  test('sans opération donnée : la multiplication', () => {
    game.cleanup();
    game = new TurboGame(canvas.id, { difficulty: 'moyen' });
    game.start();
    cancelAnimationFrame(game.frameId);
    expect(game.operator).toBe('×');
    expect(banner()).toMatch(/^\d+ × \d+ = \?$/);
  });

  test('Débutant : 6 s par rangée ; Difficile : 3,5 s', () => {
    game.cleanup();
    game = new TurboGame(canvas.id, { difficulty: 'debutant', operator: '+' });
    expect(game.race.rowMs).toBe(6000);
    game.cleanup();
    game = new TurboGame(canvas.id, { difficulty: 'difficile', operator: '+' });
    expect(game.race.rowMs).toBe(3500);
    expect(game.race.lanes).toBe(3);
  });

  test('le nettoyage arrête la partie, deux fois sans erreur, et le plateau n’écoute plus', () => {
    const lane = game.race.lane;
    const removed = jest.spyOn(canvas, 'removeEventListener');
    pointer('pointerdown', lane);
    game.cleanup();
    game.cleanup();
    expect(game.disposed).toBe(true);
    // Chaque écouteur du plateau est retiré, une seule fois
    const listened = removed.mock.calls
      .map(([type]) => type)
      .filter(type => type === 'keydown' || type.startsWith('pointer'));
    expect(listened.sort()).toEqual([
      'keydown',
      'pointercancel',
      'pointerdown',
      'pointermove',
      'pointerup',
    ]);
    pointer('pointerup', lane);
    pointer('pointerdown', 0);
    press('ArrowRight');
    expect(game.race.lane).toBe(lane);
    expect(game.race.phase).toBe('ready');
  });
});
