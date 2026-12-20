/* eslint-env jest, node */
/**
 * MultiPop, le moteur (sans dessin) : neuf terriers ; à chaque sortie, quelques monstres
 * montent ensemble, chacun avec un nombre, un seul porte la bonne réponse. Taper le bon
 * finit le calcul ; un mauvais redescend ; personne de tapé à temps : ils redescendent tous
 * et ressortent pour le même calcul (les mêmes en Débutant, les mêmes ailleurs en Moyen,
 * d'autres en Difficile). Parfois un ami sort avec eux, sans nombre, dans
 * un terrier à lui : le taper le fait redescendre. Le temps est celui du jeu (tick).
 */
import { describe, test, expect } from '@jest/globals';

const { getDifficultySettings } = await import('../js/difficulty.js');
const {
  HOLES,
  GAP_MS,
  RISE_MS,
  SPEED_UP,
  FASTEST,
  SLOW_DOWN,
  RETRY,
  BOTTOM_HOLES,
  pickHoles,
  monsterRhythm,
  MonsterField,
} = await import('../js/multipop-engine.js');

const SOLVED_MS = 1500;
/** Réponses d'un tour : la bonne (12) et des mauvaises, autant que de monstres */
const answersOf = count => () => [12, 5, 30, 7, 44].slice(0, count).reverse();

function fieldOf(level = 'debutant') {
  const field = new MonsterField({
    ...monsterRhythm(getDifficultySettings(level)),
    solvedMs: SOLVED_MS,
  });
  field.ask(12, answersOf(field.count));
  return field;
}

/** Laisse passer les terriers vides : les monstres sortent */
function raise(field) {
  expect(field.tick(GAP_MS)).toBe('raised');
}

describe('MultiPop : terriers et rythme du niveau', () => {
  test('neuf terriers ; une sortie prend des terriers différents, rangés dans l’ordre', () => {
    expect(HOLES).toBe(9);
    for (let draw = 0; draw < 50; draw++) {
      const holes = pickHoles(5);
      expect(new Set(holes).size).toBe(5);
      expect(holes.every(hole => Number.isInteger(hole) && hole >= 0 && hole < 9)).toBe(true);
      expect(holes).toEqual([...holes].sort((a, b) => a - b));
    }
  });

  test('tous les terriers finissent par servir', () => {
    const seen = new Set(Array.from({ length: 60 }, () => pickHoles(3)).flat());
    expect(seen.size).toBe(9);
  });

  test('Débutant 3 monstres pendant 4 s, Moyen 4 pendant 2,5 s, Difficile 5 pendant 1,8 s', () => {
    expect(
      ['debutant', 'moyen', 'difficile'].map(l => monsterRhythm(getDifficultySettings(l)))
    ).toEqual([
      { count: 3, upMs: 4000, fastest: 0.75, retry: RETRY.same },
      { count: 4, upMs: 2500, fastest: 0.6, retry: RETRY.move },
      { count: 5, upMs: 1800, fastest: 0.6, retry: RETRY.fresh },
    ]);
  });

  test('sans réglage du niveau : 60 % au plus vite, une sortie neuve après une ratée', () => {
    expect(monsterRhythm({ monstersUp: 3, monsterSeconds: 2 })).toEqual({
      count: 3,
      upMs: 2000,
      fastest: FASTEST,
      retry: RETRY.fresh,
    });
  });
});

describe('MultiPop : une sortie de monstres', () => {
  test('rien ne sort avant un calcul, ni pendant les terriers vides', () => {
    const field = new MonsterField({ count: 3, upMs: 3000, solvedMs: SOLVED_MS });
    expect(field.tick(10_000)).toBeNull();
    field.ask(12, answersOf(3));
    expect(field.tick(GAP_MS - 1)).toBeNull();
    expect(field.monsters).toEqual([]);
  });

  test('une attente plus longue avant la première sortie (le temps de lire le calcul)', () => {
    const field = new MonsterField({ count: 3, upMs: 3000, solvedMs: SOLVED_MS });
    field.ask(12, answersOf(3), 5000);
    expect(field.tick(4999)).toBeNull();
    expect(field.tick(1)).toBe('raised');
    // Les sorties suivantes reprennent l'attente habituelle
    expect(field.tick(3000)).toBe('escaped');
    expect(field.tick(GAP_MS)).toBe('raised');
  });

  test('terriers réservés (la rangée du bas, sous la consigne) : personne n’en sort', () => {
    expect(BOTTOM_HOLES).toEqual([6, 7, 8]);
    const field = new MonsterField({ count: 5, upMs: 1800, solvedMs: SOLVED_MS, friendChance: 1 });
    field.reserved = BOTTOM_HOLES;
    field.ask(12, answersOf(5));
    const used = new Set();
    for (let sortie = 0; sortie < 40; sortie++) {
      raise(field);
      // Cinq monstres et l'ami : les six terriers libres servent tous
      expect(field.monsters).toHaveLength(5);
      for (const figure of [...field.monsters, field.friend]) used.add(figure.hole);
      expect(field.tick(1800)).toBe('escaped');
    }
    expect([...used].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
    // La réserve levée, la rangée du bas sert de nouveau
    field.reserved = [];
    for (let sortie = 0; sortie < 40; sortie++) {
      raise(field);
      for (const figure of [...field.monsters, field.friend]) used.add(figure.hole);
      field.tick(1800);
    }
    expect(used.size).toBe(9);
  });

  test('trop de terriers réservés pour la sortie : tous servent, les monstres sortent', () => {
    const field = new MonsterField({ count: 5, upMs: 1800, solvedMs: SOLVED_MS });
    field.reserved = [0, 1, 2, 3, 4, 5, 6];
    field.ask(12, answersOf(5));
    raise(field);
    expect(new Set(field.monsters.map(monster => monster.hole)).size).toBe(5);
  });

  test('les monstres du niveau sortent ensemble, un seul porte la bonne réponse', () => {
    for (const [level, count] of [
      ['debutant', 3],
      ['moyen', 4],
      ['difficile', 5],
    ]) {
      const field = fieldOf(level);
      raise(field);
      expect(field.monsters).toHaveLength(count);
      expect(
        field.monsters.filter(monster => monster.correct).map(monster => monster.value)
      ).toEqual([12]);
      expect(new Set(field.monsters.map(monster => monster.hole)).size).toBe(count);
    }
  });

  test('ils montent, restent, puis redescendent à la fin de leur temps', () => {
    const field = fieldOf('debutant');
    raise(field);
    const [monster] = field.monsters;
    expect(field.heightOf(monster)).toBe(0);
    field.tick(RISE_MS / 2);
    expect(field.heightOf(monster)).toBeCloseTo(0.5);
    field.tick(RISE_MS / 2);
    expect(field.heightOf(monster)).toBe(1);
    field.tick(4000 - RISE_MS - RISE_MS / 2);
    expect(field.heightOf(monster)).toBeCloseTo(0.5);
  });

  test('personne de tapé à temps : ils repartent, puis ressortent pour le même calcul', () => {
    const field = fieldOf('difficile');
    raise(field);
    expect(field.tick(1800)).toBe('escaped');
    expect(field.monsters).toEqual([]);
    raise(field);
    expect(field.monsters.filter(monster => monster.correct).map(monster => monster.value)).toEqual(
      [12]
    );
  });
});

describe('MultiPop : taper un monstre', () => {
  test('un mauvais : il redescend, les autres restent ; le retaper ne compte plus', () => {
    const field = fieldOf('moyen');
    raise(field);
    field.tick(RISE_MS);
    const wrong = field.monsters.find(monster => !monster.correct);
    expect(field.whack(wrong.hole)).toEqual({ correct: false, value: wrong.value });
    expect(field.upMonsters()).not.toContain(wrong);
    expect(field.upMonsters()).toHaveLength(3);
    field.tick(RISE_MS);
    expect(field.heightOf(wrong)).toBe(0);
    expect(field.whack(wrong.hole)).toBeNull();
  });

  test('le bon : le calcul est fini, les autres redescendent, puis plus rien', () => {
    const field = fieldOf('difficile');
    raise(field);
    field.tick(RISE_MS);
    const right = field.monsters.find(monster => monster.correct);
    expect(field.whack(right.hole)).toEqual({ correct: true, value: 12 });
    expect(field.phase).toBe('solved');
    expect(field.upMonsters()).toEqual([]);
    field.tick(RISE_MS);
    expect(field.heightOf(right)).toBe(1);
    expect(
      field.monsters
        .filter(monster => monster !== right)
        .every(monster => field.heightOf(monster) === 0)
    ).toBe(true);
    expect(field.whack(right.hole)).toBeNull();
    expect(field.tick(SOLVED_MS - RISE_MS - 1)).toBeNull();
    expect(field.tick(1)).toBe('solved-done');
    expect(field.monsters).toEqual([]);
    expect(field.tick(10_000)).toBeNull();
  });

  test('un terrier vide, ou les terriers vides entre deux sorties : rien', () => {
    const field = fieldOf('debutant');
    expect(field.whack(0)).toBeNull();
    raise(field);
    const empty = Array.from({ length: HOLES }, (_, hole) => hole).find(
      hole => !field.monsters.some(monster => monster.hole === hole)
    );
    expect(field.whack(empty)).toBeNull();
  });
});

describe('MultiPop : les monstres accélèrent à chaque bonne réponse', () => {
  // Trouve la bonne réponse de la sortie, puis pose le calcul suivant
  function solveOnce(field) {
    raise(field);
    const right = field.monsters.find(monster => monster.correct);
    expect(field.whack(right.hole)).toEqual({ correct: true, value: 12 });
    expect(field.tick(SOLVED_MS)).toBe('solved-done');
    field.ask(12, answersOf(field.count));
  }

  test('une bonne réponse : la sortie suivante dure 5 % de moins', () => {
    const field = fieldOf('moyen');
    solveOnce(field);
    const shorter = 2500 * SPEED_UP;
    expect(field.upMs).toBe(shorter);
    raise(field);
    expect(field.tick(shorter - 1)).toBeNull();
    expect(field.heightOf(field.monsters[0])).toBeGreaterThan(0);
    expect(field.tick(1)).toBe('escaped');
  });

  test('jamais plus court que 60 % du temps du niveau', () => {
    const field = fieldOf('difficile');
    for (let answer = 0; answer < 30; answer++) solveOnce(field);
    expect(field.upMs).toBe(1800 * FASTEST);
  });

  test('Débutant : jamais plus court que 75 % du temps du niveau', () => {
    const field = fieldOf('debutant');
    for (let answer = 0; answer < 30; answer++) solveOnce(field);
    expect(field.upMs).toBe(4000 * 0.75);
  });

  test('une erreur : le rythme ne change pas', () => {
    const field = fieldOf('moyen');
    solveOnce(field);
    raise(field);
    field.whack(field.monsters.find(monster => !monster.correct).hole);
    expect(field.upMs).toBe(2500 * SPEED_UP);
  });

  test('Débutant et Moyen : une sortie ratée rend deux crans, sans dépasser le temps du niveau', () => {
    for (const [level, levelMs] of [
      ['debutant', 4000],
      ['moyen', 2500],
    ]) {
      const field = fieldOf(level);
      for (let answer = 0; answer < 3; answer++) solveOnce(field);
      expect(field.upMs).toBeCloseTo(levelMs * SPEED_UP ** 3, 6);
      raise(field);
      expect(field.tick(field.upMs)).toBe('escaped');
      expect(field.upMs).toBeCloseTo(levelMs * SPEED_UP, 6);
      raise(field);
      expect(field.tick(field.upMs)).toBe('escaped');
      expect(field.upMs).toBe(levelMs);
    }
    expect(SLOW_DOWN).toBeCloseTo(SPEED_UP ** 2, 10);
  });

  test('Difficile : une sortie ratée ne ralentit pas', () => {
    const field = fieldOf('difficile');
    solveOnce(field);
    raise(field);
    expect(field.tick(1800 * SPEED_UP)).toBe('escaped');
    expect(field.upMs).toBe(1800 * SPEED_UP);
  });
});

describe('MultiPop : l’ami qui sort avec les monstres', () => {
  function fieldWithFriend(level = 'moyen') {
    const field = new MonsterField({
      ...monsterRhythm(getDifficultySettings(level)),
      solvedMs: SOLVED_MS,
      friendChance: 1,
    });
    field.ask(12, answersOf(field.count));
    return field;
  }

  test('sans chance d’ami (réglage par défaut), il ne sort jamais', () => {
    const field = fieldOf('moyen');
    for (let turn = 0; turn < 20; turn++) {
      raise(field);
      expect(field.friend).toBeNull();
      expect(field.tick(2500)).toBe('escaped');
    }
  });

  test('il sort dans un terrier à lui, sans nombre, en plus des monstres du niveau', () => {
    for (let turn = 0; turn < 30; turn++) {
      const field = fieldWithFriend('difficile');
      raise(field);
      expect(field.monsters).toHaveLength(5);
      expect(field.friend).toEqual({ hole: expect.any(Number), downAt: null });
      expect(field.monsters.map(monster => monster.hole)).not.toContain(field.friend.hole);
      expect(field.upMonsters()).toHaveLength(5);
    }
  });

  test('il monte et redescend avec les monstres, puis repart avec eux', () => {
    const field = fieldWithFriend();
    raise(field);
    field.tick(RISE_MS / 2);
    expect(field.heightOf(field.friend)).toBeCloseTo(0.5);
    field.tick(RISE_MS / 2);
    expect(field.upFriend()).toBe(field.friend);
    expect(field.tick(2500)).toBe('escaped');
    expect(field.friend).toBeNull();
    expect(field.upFriend()).toBeNull();
  });

  test('le taper : il redescend seul, le calcul continue ; le retaper ne compte plus', () => {
    const field = fieldWithFriend();
    raise(field);
    field.tick(RISE_MS);
    const { friend } = field;
    expect(field.whack(friend.hole)).toEqual({ friend: true });
    expect(field.phase).toBe('up');
    expect(field.upFriend()).toBeNull();
    expect(field.upMonsters()).toHaveLength(4);
    field.tick(RISE_MS);
    expect(field.heightOf(friend)).toBe(0);
    expect(field.whack(friend.hole)).toBeNull();
  });

  test('la bonne réponse trouvée : il redescend avec les mauvais monstres', () => {
    const field = fieldWithFriend();
    raise(field);
    field.tick(RISE_MS);
    const { friend } = field;
    field.whack(field.monsters.find(monster => monster.correct).hole);
    expect(field.whack(friend.hole)).toBeNull();
    field.tick(RISE_MS);
    expect(field.heightOf(friend)).toBe(0);
    field.tick(SOLVED_MS);
    expect(field.friend).toBeNull();
  });

  test('tous les terriers pris par les monstres : pas d’ami', () => {
    const field = new MonsterField({ count: 9, upMs: 3000, solvedMs: SOLVED_MS, friendChance: 1 });
    field.ask(1, () => [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    raise(field);
    expect(field.monsters).toHaveLength(9);
    expect(field.friend).toBeNull();
  });
});

describe('MultiPop : ce qui revient après une sortie ratée, selon le niveau', () => {
  // Monstres d'une sortie : terrier et nombre, rangés par terrier
  const lineup = field => field.monsters.map(({ hole, value }) => ({ hole, value }));
  // Nombres tirés au hasard à chaque sortie : la bonne (12) et deux mauvaises différentes
  let draws = 0;
  const changingAnswers = () => {
    draws += 1;
    return [12, 100 + draws, 200 + draws];
  };
  const fieldWith = (retry, friendChance = 1) => {
    const field = new MonsterField({
      count: 3,
      upMs: 3000,
      solvedMs: SOLVED_MS,
      friendChance,
      retry,
    });
    field.ask(12, changingAnswers);
    return field;
  };
  const escapeAndRaise = field => {
    expect(field.tick(field.upMs)).toBe('escaped');
    raise(field);
  };

  test('Débutant (même sortie) : mêmes nombres, mêmes terriers, même ami', () => {
    for (let turn = 0; turn < 20; turn++) {
      const field = fieldWith(RETRY.same);
      raise(field);
      expect(field.comeback).toBe(false);
      const before = lineup(field);
      const friendHole = field.friend.hole;
      field.whack(field.monsters.find(monster => !monster.correct).hole);
      escapeAndRaise(field);
      expect(field.comeback).toBe(true);
      expect(lineup(field)).toEqual(before);
      expect(field.friend).toEqual({ hole: friendHole, downAt: null });
      // Le mauvais tapé avant ressort aussi : la sortie revient entière
      expect(field.upMonsters()).toHaveLength(3);
    }
  });

  test('Moyen (mêmes monstres ailleurs) : mêmes nombres, aucun dans son terrier d’avant', () => {
    for (let turn = 0; turn < 50; turn++) {
      const field = fieldWith(RETRY.move);
      raise(field);
      const holeOf = new Map(field.monsters.map(({ value, hole }) => [value, hole]));
      escapeAndRaise(field);
      expect(field.comeback).toBe(true);
      expect(field.monsters.map(({ value }) => value).sort()).toEqual([...holeOf.keys()].sort());
      for (const { value, hole } of field.monsters) expect(hole).not.toBe(holeOf.get(value));
      expect(field.friend).not.toBeNull();
      expect(field.monsters.map(({ hole }) => hole)).not.toContain(field.friend.hole);
    }
  });

  test('Moyen : pas d’ami avant, pas d’ami après', () => {
    const field = fieldWith(RETRY.move, 0);
    raise(field);
    escapeAndRaise(field);
    expect(field.friend).toBeNull();
  });

  test('Difficile (sortie neuve) : d’autres nombres', () => {
    const field = fieldWith(RETRY.fresh);
    raise(field);
    const before = field.monsters.map(({ value }) => value);
    escapeAndRaise(field);
    expect(field.comeback).toBe(false);
    expect(field.monsters.map(({ value }) => value)).not.toEqual(before);
  });

  test('un nouveau calcul : une sortie neuve, même en Débutant', () => {
    const field = fieldWith(RETRY.same);
    raise(field);
    field.whack(field.monsters.find(monster => monster.correct).hole);
    expect(field.tick(SOLVED_MS)).toBe('solved-done');
    field.ask(12, changingAnswers);
    const drawsBefore = draws;
    raise(field);
    expect(field.comeback).toBe(false);
    expect(draws).toBe(drawsBefore + 1);
  });
});
