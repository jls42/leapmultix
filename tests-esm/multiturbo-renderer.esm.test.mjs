/* eslint-env jest, node */
/**
 * MultiTurbo, la disposition et le dessin de la route : le plateau prend toute la place
 * donnée, la route au milieu, les portes dans leur voie sans se toucher, la voiture en bas.
 * Un toucher n'importe où sur le plateau vaut pour une voie. La rangée descend du haut de la
 * route jusqu'à la voiture ; la porte franchie reste sur la voiture, verte ou rouge, et les
 * autres s'en vont. Les chevrons disent que le turbo est possible.
 */
import { describe, test, expect, jest } from '@jest/globals';

const { RETURN_MS, Race } = await import('../js/multiturbo-engine.js');
const {
  roadLayout,
  laneCenter,
  laneAt,
  rowY,
  gateRect,
  pointsPlace,
  gateFontSize,
  gateLook,
  carPlace,
  kartBox,
  carColors,
  showsBoostHint,
  drawRoadBoard,
} = await import('../js/multiturbo-renderer.js');

// jsdom ne dessine pas
HTMLCanvasElement.prototype.getContext = () => null;

const PORTRAIT = { width: 366, height: 576 };
const LANDSCAPE = { width: 620, height: 250 };
const DESKTOP = { width: 1182, height: 519 };
// Téléphone tourné, barres du navigateur affichées (iPhone 13 : 750 × 342 utiles)
const SHORT_LANDSCAPE = { width: 453, height: 186 };
const BOXES = [
  ['téléphone en portrait', PORTRAIT],
  ['téléphone tourné', LANDSCAPE],
  ['téléphone tourné, barres du navigateur affichées', SHORT_LANDSCAPE],
  ['ordinateur', DESKTOP],
];
const LANE_COUNTS = [3, 4];
const LEFT = 0;
const MIDDLE = 1;
const RIGHT = 2;
const STEP_MS = 10;

/** Une course lancée : 5 à gauche, 12 (la bonne réponse) au milieu, 30 à droite */
function raceOf(lane = MIDDLE) {
  const game = new Race({ lanes: 3, rowMs: 6000, solvedMs: 1500 });
  game.ask(12, [5, 12, 30]);
  game.steer(lane);
  game.begin();
  return game;
}

/** Laisse passer le temps du jeu jusqu'au prochain événement */
function untilEvent(game) {
  for (let step = 0; step < 5000; step++) {
    const event = game.tick(STEP_MS);
    if (event) return event;
  }
  throw new Error('aucun événement');
}

/** Contexte de dessin qui note chaque appel, l'opacité et les couleurs du moment */
function recordingContext() {
  const calls = [];
  const state = { globalAlpha: 1, canvas: document.createElement('canvas') };
  const ctx = new Proxy(state, {
    get(target, prop) {
      if (prop in target) return Reflect.get(target, prop);
      return (...args) => {
        calls.push({ name: prop, args, alpha: target.globalAlpha, fill: target.fillStyle });
        return { width: 40 };
      };
    },
    set(target, prop, value) {
      return Reflect.set(target, prop, value);
    },
  });
  return { ctx, calls };
}

const fakeSprite = () => ({
  image: { naturalWidth: 200, naturalHeight: 200 },
  aspect: 1,
  request: jest.fn(),
  facing: 'right',
});

function viewOf(game, more = {}) {
  return {
    layout: roadLayout(PORTRAIT, game.lanes),
    game,
    carLane: game.lane,
    carColors: carColors('fox'),
    headSprite: fakeSprite(),
    grassSprite: fakeSprite(),
    scroll: 0,
    clock: 0,
    reducedMotion: false,
    ...more,
  };
}

const named = (calls, name) => calls.filter(call => call.name === name);
const texts = calls => named(calls, 'fillText').map(call => call.args.at(0));

describe('MultiTurbo : la disposition de la route', () => {
  test.each(BOXES)('%s : le plateau prend toute la place, la route au milieu', (_name, box) => {
    for (const lanes of LANE_COUNTS) {
      const layout = roadLayout(box, lanes);
      expect(layout.width).toBe(box.width);
      expect(layout.height).toBe(box.height);
      expect(layout.lanes).toBe(lanes);
      expect(layout.road.width).toBeCloseTo(layout.laneWidth * lanes, 6);
      // Un bas-côté de chaque côté, de la même largeur
      expect(layout.road.x).toBeGreaterThan(0);
      expect(layout.road.x * 2 + layout.road.width).toBeCloseTo(box.width, 6);
    }
  });

  test.each(BOXES)('%s : les portes tiennent dans leur voie, sans se toucher', (_name, box) => {
    for (const lanes of LANE_COUNTS) {
      const layout = roadLayout(box, lanes);
      const rects = Array.from({ length: lanes }, (_, lane) =>
        gateRect(layout, lane, layout.startY)
      );
      for (const [lane, rect] of rects.entries()) {
        const left = layout.road.x + layout.laneWidth * lane;
        expect(rect.x).toBeGreaterThan(left);
        expect(rect.x + rect.width).toBeLessThan(left + layout.laneWidth);
        // En haut de la route, la porte est entière : son nombre se lit tout de suite
        expect(rect.y).toBeGreaterThan(0);
      }
      expect(rects.at(1).x).toBeGreaterThan(rects.at(0).x + rects.at(0).width);
    }
  });

  test.each(BOXES)('%s : la voiture en bas, dans sa voie, sous la rangée arrivée', (_name, box) => {
    for (const lanes of LANE_COUNTS) {
      const layout = roadLayout(box, lanes);
      const { car } = layout;
      expect(car.width).toBeLessThan(layout.laneWidth);
      expect(car.y + car.height / 2).toBeLessThan(box.height);
      expect(car.y - car.height / 2).toBeGreaterThan(box.height / 2);
      // La rangée descend, et s'arrête sur l'avant de la voiture
      expect(layout.arriveY).toBeGreaterThan(layout.startY + layout.gate.height);
      const arrived = gateRect(layout, 0, layout.arriveY);
      const carTop = car.y - car.height / 2;
      expect(arrived.y + arrived.height).toBeGreaterThan(carTop);
      expect(arrived.y + arrived.height).toBeLessThan(car.y);
    }
  });

  test('la voiture : 60 % de sa voie, 100 de large au plus, 19 % de la hauteur du plateau', () => {
    const narrow = roadLayout(PORTRAIT, 3);
    expect(narrow.car.width).toBeCloseTo(narrow.laneWidth * 0.6);
    // Voies de 190 (114 à 60 %), plateau très haut : le plafond de 100
    expect(roadLayout({ width: 1200, height: 900 }, 3).car.width).toBe(100);
    // Plateau bas : la hauteur commande
    expect(roadLayout(DESKTOP, 3).car.width).toBeCloseTo(DESKTOP.height * 0.19);
    expect(narrow.car.height).toBeCloseTo(narrow.car.width * 1.62);
  });

  test('une voie ne dépasse pas 190 de large : sur grand écran, l’herbe prend le reste', () => {
    expect(roadLayout(DESKTOP, 3).laneWidth).toBe(190);
    expect(roadLayout(PORTRAIT, 3).laneWidth).toBeLessThan(110);
  });

  test('un écran minuscule garde un plateau jouable', () => {
    const layout = roadLayout({ width: 90, height: 60 }, 3);
    expect(layout.width).toBe(200);
    expect(layout.height).toBe(150);
    expect(layout.arriveY).toBeGreaterThan(layout.startY);
  });

  test('la rangée va du haut de la route à la voiture', () => {
    const layout = roadLayout(PORTRAIT, 3);
    expect(rowY(layout, 0)).toBe(layout.startY);
    expect(rowY(layout, 1)).toBe(layout.arriveY);
    expect(rowY(layout, 0.5)).toBeCloseTo((layout.startY + layout.arriveY) / 2, 6);
  });

  test('la pastille de points se pose au-dessus de la porte franchie, dans sa voie', () => {
    const layout = roadLayout(PORTRAIT, 3);
    const point = pointsPlace(layout, RIGHT);
    expect(point.x).toBe(laneCenter(layout, RIGHT));
    expect(point.y).toBeLessThan(gateRect(layout, RIGHT, layout.arriveY).y);
    expect(point.y).toBeGreaterThan(0);
  });
});

describe('MultiTurbo : la voie sous le doigt', () => {
  test('au milieu de chaque voie, et d’un bord à l’autre de chacune', () => {
    const layout = roadLayout(PORTRAIT, 3);
    for (const lane of [LEFT, MIDDLE, RIGHT]) {
      expect(laneAt(layout, laneCenter(layout, lane))).toBe(lane);
      expect(laneAt(layout, layout.road.x + layout.laneWidth * lane + 1)).toBe(lane);
      expect(laneAt(layout, layout.road.x + layout.laneWidth * (lane + 1) - 1)).toBe(lane);
    }
  });

  test('sur l’herbe : la voie du bord, à gauche comme à droite', () => {
    const layout = roadLayout(DESKTOP, 3);
    expect(laneAt(layout, 0)).toBe(LEFT);
    expect(laneAt(layout, layout.road.x - 1)).toBe(LEFT);
    expect(laneAt(layout, layout.width - 1)).toBe(RIGHT);
    expect(laneAt(roadLayout(DESKTOP, 4), DESKTOP.width)).toBe(3);
  });

  test('entre deux voies, la voiture qui glisse est entre leurs milieux', () => {
    const layout = roadLayout(PORTRAIT, 3);
    const between = laneCenter(layout, 0.5);
    expect(between).toBeCloseTo((laneCenter(layout, 0) + laneCenter(layout, 1)) / 2, 6);
  });
});

describe('MultiTurbo : les portes et leurs nombres', () => {
  test('le nombre tient dans sa porte ; plus il est long, plus il est petit', () => {
    const canvas = document.createElement('canvas');
    const { gate } = roadLayout(PORTRAIT, 3);
    const short = gateFontSize(canvas, gate, '8');
    const long = gateFontSize(canvas, gate, '1000');
    expect(short).toBeLessThanOrEqual(gate.height);
    expect(long).toBeLessThan(short);
    expect(long * 0.62 * 4).toBeLessThanOrEqual(gate.width);
    // Jamais illisible, même sur une porte minuscule
    expect(gateFontSize(canvas, { width: 20, height: 10 }, '100')).toBeGreaterThanOrEqual(16);
  });

  test('pendant la descente : toutes les portes avancent ensemble, entières', () => {
    const game = raceOf(MIDDLE);
    for (let time = 0; time < 3000; time += STEP_MS) game.tick(STEP_MS);
    const view = viewOf(game);
    const looks = game.gates.map(gate => gateLook(gate, view));
    expect(looks.every(look => look.alpha === 1 && look.tone === 'plain')).toBe(true);
    expect(new Set(looks.map(look => look.y)).size).toBe(1);
    expect(looks.at(0).y).toBeCloseTo(rowY(view.layout, game.progress), 6);
    expect(looks.at(0).y).toBeGreaterThan(view.layout.startY);
    expect(looks.at(0).y).toBeLessThan(view.layout.arriveY);
  });

  test('bonne porte : elle reste verte sur la voiture et s’efface, les autres partent en bas', () => {
    const game = raceOf(MIDDLE);
    expect(untilEvent(game)).toBe('right');
    game.tick(RETURN_MS / 2);
    const view = viewOf(game);
    const [left, hit] = game.gates.map(gate => gateLook(gate, view));
    expect(hit).toEqual({ y: view.layout.arriveY, alpha: 0.5, tone: 'right' });
    expect(left.tone).toBe('plain');
    expect(left.alpha).toBe(0.5);
    expect(left.y).toBeGreaterThan(view.layout.arriveY);
    // Passé le temps du départ, plus rien à dessiner
    game.tick(RETURN_MS / 2);
    expect(game.gates.map(gate => gateLook(gate, viewOf(game)))).toEqual([null, null, null]);
  });

  test('mauvaise porte : elle reste rouge et s’efface, puis ne se dessine plus', () => {
    const game = raceOf(LEFT);
    expect(untilEvent(game)).toBe('wrong');
    game.tick(RETURN_MS / 4);
    const view = viewOf(game);
    const [hit, right] = game.gates.map(gate => gateLook(gate, view));
    expect(hit).toEqual({ y: view.layout.arriveY, alpha: 0.75, tone: 'wrong' });
    expect(right.tone).toBe('plain');
    expect(untilEvent(game)).toBe('again');
    const back = game.gates.map(gate => gateLook(gate, viewOf(game)));
    expect(back.at(0)).toBeNull();
    expect(back.at(1)).toEqual({ y: view.layout.startY, alpha: 1, tone: 'plain' });
  });

  test('mouvements réduits : les portes qui s’en vont s’effacent sur place', () => {
    const game = raceOf(MIDDLE);
    untilEvent(game);
    game.tick(RETURN_MS / 2);
    const view = viewOf(game, { reducedMotion: true });
    const [left] = game.gates.map(gate => gateLook(gate, view));
    expect(left).toEqual({ y: view.layout.arriveY, alpha: 0.5, tone: 'plain' });
  });

  test('le dessin écrit le nombre des portes debout, jamais celui d’une porte tombée', () => {
    const game = raceOf(LEFT);
    untilEvent(game); // mauvaise porte : le 5 tombe
    untilEvent(game); // la rangée revient
    const { ctx, calls } = recordingContext();
    drawRoadBoard(ctx, viewOf(game));
    expect(texts(calls)).toEqual(['12', '30']);
  });
});

describe('MultiTurbo : la voiture', () => {
  test('dans sa voie, en bas de la route ; entre deux voies pendant qu’elle glisse', () => {
    const game = raceOf(MIDDLE);
    const view = viewOf(game);
    const car = carPlace(view);
    expect(car.x).toBe(laneCenter(view.layout, MIDDLE));
    expect(car.y).toBe(view.layout.car.y - view.layout.car.height / 2);
    expect(car.width).toBe(view.layout.car.width);
    const sliding = carPlace(viewOf(game, { carLane: 1.5 }));
    expect(sliding.x).toBeGreaterThan(car.x);
    expect(sliding.x).toBeLessThan(laneCenter(view.layout, RIGHT));
  });

  test('après une mauvaise porte, elle est secouée un instant, puis se calme', () => {
    const game = raceOf(LEFT);
    untilEvent(game);
    const steady = laneCenter(viewOf(game).layout, LEFT);
    const shifts = [];
    for (let time = 0; time < RETURN_MS - STEP_MS; time += STEP_MS) {
      game.tick(STEP_MS);
      shifts.push(Math.abs(carPlace(viewOf(game)).x - steady));
    }
    expect(Math.max(...shifts)).toBeGreaterThan(1);
    expect(Math.max(...shifts)).toBeLessThanOrEqual(4);
    // Elle se calme : dans les derniers instants, plus aucun écart d'une unité
    expect(Math.max(...shifts.slice(-12))).toBeLessThan(1);
    // Jamais en mouvements réduits
    expect(carPlace(viewOf(game, { reducedMotion: true })).x).toBe(steady);
  });

  test('elle ne tremble pas après une bonne porte', () => {
    const game = raceOf(MIDDLE);
    untilEvent(game);
    game.tick(100);
    expect(carPlace(viewOf(game)).x).toBe(laneCenter(viewOf(game).layout, MIDDLE));
  });

  test('une couleur de voiture par héros, celle du renard pour un inconnu', () => {
    const heroes = ['fox', 'panda', 'unicorn', 'dragon', 'astronaut'];
    expect(new Set(heroes.map(hero => carColors(hero).body)).size).toBe(5);
    expect(carColors('licorne')).toBe(carColors('fox'));
    expect(carColors('fox')).toEqual({ body: '#2f7fd6', edge: '#1b4f8f' });
  });

  test('la tête du héros est au volant ; sans image encore, un rond à sa place', () => {
    const game = raceOf(MIDDLE);
    const head = fakeSprite();
    const drawn = recordingContext();
    drawRoadBoard(drawn.ctx, viewOf(game, { headSprite: head }));
    expect(head.request).toHaveBeenCalled();
    expect(named(drawn.calls, 'drawImage').some(call => call.args.at(0) === head.image)).toBe(true);
    expect(named(drawn.calls, 'arc')).toHaveLength(0);

    const waiting = recordingContext();
    const loading = { ...fakeSprite(), image: null };
    drawRoadBoard(waiting.ctx, viewOf(game, { headSprite: loading }));
    expect(loading.request).toHaveBeenCalled();
    expect(named(waiting.calls, 'arc')).toHaveLength(1);
  });

  test('sans kart (fête qui n’a pas les siens) : la voiture dessinée, la tête au volant', () => {
    const head = fakeSprite();
    const { ctx, calls } = recordingContext();
    drawRoadBoard(ctx, viewOf(raceOf(MIDDLE), { headSprite: head, kartSprite: null }));
    expect(named(calls, 'drawImage').some(call => call.args.at(0) === head.image)).toBe(true);
  });

  test('l’herbe couvre le plateau, sous la route', () => {
    const game = raceOf(MIDDLE);
    const grass = fakeSprite();
    const { ctx, calls } = recordingContext();
    drawRoadBoard(ctx, viewOf(game, { grassSprite: grass }));
    const grassAt = calls.findIndex(
      call => call.name === 'drawImage' && call.args.at(0) === grass.image
    );
    const roadAt = calls.findIndex(call => call.name === 'fillRect' && call.fill === '#515c6d');
    expect(grassAt).toBeGreaterThan(-1);
    expect(roadAt).toBeGreaterThan(grassAt);
  });
});

describe('MultiTurbo : le kart du héros', () => {
  // Part de l'image qu'occupe le dessin d'un kart : 765 px de large sur 1024, et il finit à
  // 94,3 % de la hauteur (mesuré sur les cinq karts)
  const DRAWN_WIDTH = 765 / 1024;
  const DRAWN_BASE = 0.943;

  test.each(BOXES)('%s : un carré au milieu de la voie, son dessin dans la voie', (_name, box) => {
    const view = viewOf(raceOf(MIDDLE), { layout: roadLayout(box, 3) });
    const car = carPlace(view);
    const place = kartBox(car);
    expect(place.width).toBe(place.height);
    expect(place.width).toBeCloseTo(car.height * 1.15);
    expect(place.x + place.width / 2).toBeCloseTo(car.x);
    // L'arrière du dessin est celui de la voiture : les flammes en sortent
    expect(place.y + place.height * DRAWN_BASE).toBeCloseTo(car.y + car.height);
    expect(place.width * DRAWN_WIDTH).toBeLessThan(view.layout.laneWidth);
    expect(place.y + place.height).toBeLessThanOrEqual(view.layout.height);
  });

  test('le kart arrivé remplace la voiture dessinée : ni carrosserie, ni tête, une ombre', () => {
    const game = raceOf(MIDDLE);
    const kart = fakeSprite();
    const head = fakeSprite();
    const view = viewOf(game, { kartSprite: kart, headSprite: head });
    const { ctx, calls } = recordingContext();
    drawRoadBoard(ctx, view);
    const place = kartBox(carPlace(view));
    const drawn = named(calls, 'drawImage').filter(call => call.args.at(0) === kart.image);
    expect(drawn).toHaveLength(1);
    expect(drawn[0].args.slice(1)).toEqual([place.x, place.y, place.width, place.height]);
    expect(named(calls, 'drawImage').some(call => call.args.at(0) === head.image)).toBe(false);
    expect(head.request).not.toHaveBeenCalled();
    // Une seule ellipse : l'ombre du kart, sous son arrière, avant lui (la voiture dessinée en
    // trace trois : son ombre et ses deux phares)
    const shadows = named(calls, 'ellipse');
    expect(shadows).toHaveLength(1);
    const [x, y, radiusX, radiusY] = shadows[0].args;
    expect(x).toBeCloseTo(place.x + place.width / 2);
    expect(y).toBeGreaterThan(place.y + place.height * 0.75);
    expect(y + radiusY).toBeLessThanOrEqual(place.y + place.height);
    expect(radiusX * 2).toBeLessThan(place.width);
    // Remplie avant que le kart se dessine dessus
    const between = calls.slice(calls.indexOf(shadows[0]), calls.indexOf(drawn[0]));
    expect(named(between, 'fill')).toHaveLength(1);
  });

  test('le kart pas encore arrivé : il est demandé, la voiture dessinée attend à sa place', () => {
    const loading = { ...fakeSprite(), image: null };
    const head = fakeSprite();
    const { ctx, calls } = recordingContext();
    drawRoadBoard(ctx, viewOf(raceOf(MIDDLE), { kartSprite: loading, headSprite: head }));
    expect(loading.request).toHaveBeenCalled();
    expect(named(calls, 'drawImage').some(call => call.args.at(0) === head.image)).toBe(true);
    expect(named(calls, 'ellipse')).toHaveLength(3);
  });

  test('turbo : les flammes sortent des deux pots du kart, serrées au milieu', () => {
    // Départ de chaque flamme (son premier point), autour du milieu de la voiture
    const flameStarts = view => {
      const { ctx, calls } = recordingContext();
      drawRoadBoard(ctx, view);
      const car = carPlace(view);
      const closed = named(calls, 'closePath').map(call => calls.indexOf(call));
      return closed.map(index => {
        const start = calls.slice(0, index).findLast(call => call.name === 'moveTo');
        return start.args[0] - car.x;
      });
    };
    const game = raceOf(MIDDLE);
    game.boost();
    const withKart = viewOf(game, { kartSprite: fakeSprite() });
    const drawnCar = flameStarts(viewOf(game));
    const kart = flameStarts(withKart);
    expect(kart).toHaveLength(3);
    const place = kartBox(carPlace(withKart));
    const reach = starts => Math.max(...starts) - Math.min(...starts);
    // Les deux pots sont à 5,5 % de la largeur de l'image de part et d'autre du milieu
    expect(reach(kart)).toBeCloseTo(place.width * 0.055 * 2);
    expect(reach(kart)).toBeLessThan(reach(drawnCar));
    expect(Math.min(...kart) + Math.max(...kart)).toBeCloseTo(-0.26 * withKart.layout.car.width);
  });
});

describe('MultiTurbo : le turbo à l’écran', () => {
  // Traits dessinés : un contour par porte, un pour la carrosserie, et les trois chevrons
  const strokes = view => {
    const { ctx, calls } = recordingContext();
    drawRoadBoard(ctx, view);
    return named(calls, 'stroke').length;
  };
  // Triangles des flammes : les seuls tracés fermés à la main
  const flames = view => {
    const { ctx, calls } = recordingContext();
    drawRoadBoard(ctx, view);
    return named(calls, 'closePath').length;
  };

  test('les chevrons se montrent tant que le turbo est possible', () => {
    const waiting = new Race({ lanes: 3, rowMs: 6000, solvedMs: 1500 });
    waiting.ask(12, [5, 12, 30]);
    expect(showsBoostHint(viewOf(waiting))).toBe(true);
    expect(strokes(viewOf(waiting))).toBe(3 + 1 + 3);
    expect(strokes(viewOf(raceOf(MIDDLE)))).toBe(3 + 1 + 3);
  });

  test('plus de chevrons après une erreur : le turbo n’existe plus pour ce calcul', () => {
    const game = raceOf(LEFT);
    untilEvent(game);
    untilEvent(game);
    expect(game.phase).toBe('approach');
    expect(showsBoostHint(viewOf(game))).toBe(false);
    expect(strokes(viewOf(game))).toBe(2 + 1);
  });

  test('ni pendant le turbo ni pendant le calcul complet', () => {
    const game = raceOf(MIDDLE);
    game.boost();
    expect(showsBoostHint(viewOf(game))).toBe(false);
    untilEvent(game);
    expect(showsBoostHint(viewOf(game))).toBe(false);
  });

  test('les flammes sortent de la voiture pendant le turbo, pas autrement', () => {
    const game = raceOf(MIDDLE);
    expect(flames(viewOf(game))).toBe(0);
    game.boost();
    expect(flames(viewOf(game))).toBe(3);
    untilEvent(game);
    expect(flames(viewOf(game))).toBe(0);
  });

  test('les chevrons battent avec le temps du jeu, et restent fixes en mouvements réduits', () => {
    const game = raceOf(MIDDLE);
    const alphas = view => {
      const { ctx, calls } = recordingContext();
      drawRoadBoard(ctx, view);
      return named(calls, 'lineTo')
        .slice(0, 2)
        .map(call => call.alpha);
    };
    expect(alphas(viewOf(game, { clock: 0 }))).not.toEqual(alphas(viewOf(game, { clock: 250 })));
    expect(alphas(viewOf(game, { clock: 0, reducedMotion: true }))).toEqual(
      alphas(viewOf(game, { clock: 250, reducedMotion: true }))
    );
  });

  test('la route défile : ses traits se décalent avec le défilement', () => {
    const game = raceOf(MIDDLE);
    const dashes = scroll => {
      const { ctx, calls } = recordingContext();
      drawRoadBoard(ctx, viewOf(game, { scroll }));
      return named(calls, 'fillRect')
        .filter(call => call.fill === 'rgb(244 246 248 / 0.85)')
        .map(call => call.args.at(1));
    };
    const still = dashes(0);
    const moved = dashes(20);
    expect(still.length).toBeGreaterThan(4);
    expect(moved.at(0)).toBe(still.at(0) + 20);
    // Une période entière plus loin, la route a le même dessin
    expect(dashes(64)).toEqual(still);
  });
});
