/**
 * MultiTurbo, le dessin de la route : vue de dessus, à plat. Les portes descendent vers la
 * voiture avec leur nombre à sa taille finale dès le haut de la route (une route en
 * perspective les ferait grossir trop tard pour être lues). La voiture est dessinée par code,
 * la tête du héros du joueur au volant ; des chevrons devant elle disent que le turbo est
 * possible. Les tailles sont en unités du jeu (pixels CSS du plateau).
 */
import { RETURN_MS } from './multiturbo-engine.js';
import { drawArcadeSprite } from './arcade-sprites.js';
import { getCanvasFont, readableCanvasFontSize } from './arcade-common.js';

// Plus petit plateau dessiné, même sur un écran minuscule (comme MultiGoal)
const MIN_BOARD = Object.freeze({ width: 200, height: 150 });
// Bas-côté d'herbe au moins, de chaque côté de la route, en parts de la largeur du plateau
const SHOULDER_SHARE = 0.09;
// Voie la plus large : au-delà, la route ne s'élargit plus et l'herbe prend le reste
const MAX_LANE = 190;
// Une porte : part de sa voie en largeur ; hauteur en parts du plateau, entre deux bornes
const GATE = Object.freeze({ widthShare: 0.86, heightShare: 0.14, minHeight: 36, maxHeight: 64 });
// La voiture : part de sa voie et du plateau, largeur au plus, hauteur rapportée à sa largeur,
// et sa place sur le plateau (milieu, en parts de la hauteur)
const CAR = Object.freeze({
  laneShare: 0.6,
  boardShare: 0.19,
  maxWidth: 100,
  ratio: 1.62,
  y: 0.8,
  margin: 8,
});
// Kart dessiné du héros : une image carrée, plus grande que la voiture (ses roues et la tête du
// héros dépassent), posée pour que son arrière soit celui de la voiture. base : où finit le
// dessin dans son image ; pipes : écart de ses deux pots d'échappement, en largeurs d'image
const KART = Object.freeze({ scale: 1.15, base: 0.943, pipes: 0.055 });
// La porte recouvre un peu l'avant de la voiture quand la rangée arrive
const ARRIVE_OVERLAP = 10;
// Marquage de la route : un trait par période, et les bordures rouges et blanches
const DASH = Object.freeze({ period: 64, length: 30 });
// Chevrons du turbo devant la voiture
const CHEVRONS = 3;
// Secousse de la voiture après une mauvaise porte, en unités du jeu
const WOBBLE = Object.freeze({ reach: 4, periodMs: 28 });
// Moments où la rangée a fini sa descente : ses portes s'en vont
const LEAVING = new Set(['solved', 'missed', 'passed']);

const COLORS = Object.freeze({
  grass: '#7cc23f',
  road: '#515c6d',
  edge: '#f4f6f8',
  kerb: '#d0453a',
  dash: 'rgb(244 246 248 / 0.85)',
  shadow: 'rgb(20 26 36 / 0.25)',
  wheel: '#20262f',
  stripe: 'rgb(255 255 255 / 0.9)',
  light: '#fff3a8',
  face: '#ffe2b8',
  flame: '#ff9d2e',
  flameCore: '#ffd64a',
  chevron: '#ffd64a',
});

// Tons d'une porte : en route, bonne réponse franchie, mauvaise réponse franchie
const TONES = new Map([
  ['plain', { fill: '#ffffff', edge: '#2b62ad', ink: '#1c2a3d' }],
  ['right', { fill: '#d6f5e1', edge: '#249458', ink: '#14532f' }],
  ['wrong', { fill: '#fde1dd', edge: '#d0453a', ink: '#7a211a' }],
]);

// Couleur de la voiture de chaque héros (carrosserie, contour)
const CAR_COLORS = new Map([
  ['fox', { body: '#2f7fd6', edge: '#1b4f8f' }],
  ['panda', { body: '#e2483d', edge: '#9b2a22' }],
  ['unicorn', { body: '#7c5ad9', edge: '#4b3496' }],
  ['dragon', { body: '#f59a23', edge: '#a8620d' }],
  ['astronaut', { body: '#1fa58a', edge: '#126653' }],
]);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Couleurs de la voiture d'un héros (celles du renard pour un nom inconnu)
 * @param {string} avatar
 * @returns {{body: string, edge: string}}
 */
export function carColors(avatar) {
  return CAR_COLORS.get(avatar) ?? CAR_COLORS.get('fox');
}

/**
 * Plateau pour la place donnée : il la prend toute, la route au milieu entre deux bas-côtés,
 * la voiture en bas
 * @param {{width: number, height: number}} box - place disponible
 * @param {number} lanes - voies de la route
 * @returns {{width: number, height: number, lanes: number, laneWidth: number,
 *   road: {x: number, width: number}, gate: {width: number, height: number},
 *   car: {width: number, height: number, y: number}, startY: number, arriveY: number}}
 *   car.y : milieu de la voiture ; startY et arriveY : milieu d'une porte en haut de la route
 *   et sur la voiture
 */
export function roadLayout(box, lanes) {
  const width = Math.max(MIN_BOARD.width, Math.floor(box.width));
  const height = Math.max(MIN_BOARD.height, Math.floor(box.height));
  const shoulder = Math.round(width * SHOULDER_SHARE);
  const laneWidth = Math.min((width - 2 * shoulder) / lanes, MAX_LANE);
  const gateHeight = clamp(height * GATE.heightShare, GATE.minHeight, GATE.maxHeight);
  const carWidth = Math.min(laneWidth * CAR.laneShare, CAR.maxWidth, height * CAR.boardShare);
  const carHeight = carWidth * CAR.ratio;
  const carY = Math.min(height * CAR.y, height - carHeight / 2 - CAR.margin);
  return {
    width,
    height,
    lanes,
    laneWidth,
    road: { x: (width - laneWidth * lanes) / 2, width: laneWidth * lanes },
    gate: { width: laneWidth * GATE.widthShare, height: gateHeight },
    car: { width: carWidth, height: carHeight, y: carY },
    startY: gateHeight / 2 + CAR.margin,
    arriveY: carY - carHeight / 2 - gateHeight / 2 + ARRIVE_OVERLAP,
  };
}

/**
 * Milieu d'une voie sur le plateau
 * @param {ReturnType<typeof roadLayout>} layout
 * @param {number} lane - voie, ou place entre deux voies pendant que la voiture glisse
 * @returns {number}
 */
export function laneCenter(layout, lane) {
  return layout.road.x + layout.laneWidth * (lane + 0.5);
}

/**
 * Voie sous un point du plateau : toute la largeur compte, un toucher sur l'herbe vaut pour
 * la voie du bord
 * @param {ReturnType<typeof roadLayout>} layout
 * @param {number} x
 * @returns {number}
 */
export function laneAt(layout, x) {
  return clamp(Math.floor((x - layout.road.x) / layout.laneWidth), 0, layout.lanes - 1);
}

/**
 * Hauteur du milieu de la rangée sur le plateau
 * @param {ReturnType<typeof roadLayout>} layout
 * @param {number} progress - avancée de la rangée, de 0 (en haut) à 1 (sur la voiture)
 * @returns {number}
 */
export function rowY(layout, progress) {
  return layout.startY + (layout.arriveY - layout.startY) * progress;
}

/**
 * Rectangle d'une porte
 * @param {ReturnType<typeof roadLayout>} layout
 * @param {number} lane
 * @param {number} y - hauteur de son milieu
 * @returns {{x: number, y: number, width: number, height: number}}
 */
export function gateRect(layout, lane, y) {
  const { width, height } = layout.gate;
  return { x: laneCenter(layout, lane) - width / 2, y: y - height / 2, width, height };
}

/**
 * Point du plateau où poser une pastille de points : juste au-dessus de la porte franchie,
 * dont le nombre reste lisible
 * @param {ReturnType<typeof roadLayout>} layout
 * @param {number} lane
 * @returns {{x: number, y: number}}
 */
export function pointsPlace(layout, lane) {
  return { x: laneCenter(layout, lane), y: layout.arriveY - layout.gate.height };
}

/**
 * Taille du nombre dans sa porte : la plus grande qui tient, jamais illisible à l'écran
 * @param {HTMLCanvasElement} canvas
 * @param {{width: number, height: number}} gate
 * @param {string} text
 * @returns {number}
 */
export function gateFontSize(canvas, gate, text) {
  const byWidth = (gate.width * 0.86) / (Math.max(1, text.length) * 0.62);
  return readableCanvasFontSize(canvas, Math.min(gate.height * 0.66, byWidth));
}

// Rectangle arrondi (droit sur un navigateur trop ancien pour roundRect)
function roundedRect(ctx, rect, radius) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(rect.x, rect.y, rect.width, rect.height, radius);
  } else {
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
  }
}

// L'herbe des bas-côtés et l'asphalte
function drawGround(ctx, view) {
  const { layout } = view;
  const board = { x: 0, y: 0, width: layout.width, height: layout.height };
  ctx.fillStyle = COLORS.grass;
  ctx.fillRect(0, 0, layout.width, layout.height);
  drawArcadeSprite(ctx, view.grassSprite, board, { fit: 'cover' });
  ctx.fillStyle = COLORS.road;
  ctx.fillRect(layout.road.x, 0, layout.road.width, layout.height);
}

// Les bordures rouges et blanches et les traits entre les voies, qui défilent avec la route
function drawMarkings(ctx, view) {
  const { layout } = view;
  const { road, laneWidth, height } = layout;
  const edge = Math.max(4, laneWidth * 0.05);
  const first = (view.scroll % DASH.period) - DASH.period;
  for (const x of [road.x - edge, road.x + road.width]) {
    ctx.fillStyle = COLORS.edge;
    ctx.fillRect(x, 0, edge, height);
    ctx.fillStyle = COLORS.kerb;
    for (let y = first; y < height; y += DASH.period) ctx.fillRect(x, y, edge, DASH.period / 2);
  }
  const dash = Math.max(3, laneWidth * 0.04);
  ctx.fillStyle = COLORS.dash;
  for (let lane = 1; lane < layout.lanes; lane++) {
    const x = road.x + laneWidth * lane - dash / 2;
    for (let y = first; y < height; y += DASH.period) ctx.fillRect(x, y, dash, DASH.length);
  }
}

/**
 * Le turbo est-il à montrer ? Tant qu'il est possible : la rangée attend ou descend, pour un
 * calcul pas encore raté
 * @param {{game: import('./multiturbo-engine.js').Race}} view
 * @returns {boolean}
 */
export function showsBoostHint(view) {
  return view.game.canBoost();
}

// Les chevrons du turbo, devant la voiture : ils battent doucement (fixes en mouvements réduits)
function drawChevrons(ctx, view) {
  if (!showsBoostHint(view)) return;
  const { layout } = view;
  const x = laneCenter(layout, view.carLane);
  const size = layout.car.width * 0.34;
  const top = layout.car.y - layout.car.height / 2;
  const pulse = view.reducedMotion ? 1 : 0.6 + 0.4 * Math.sin(view.clock / 160);
  ctx.save();
  ctx.strokeStyle = COLORS.chevron;
  ctx.lineWidth = Math.max(3, size * 0.3);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let rank = 0; rank < CHEVRONS; rank++) {
    const y = top - size * (0.9 + rank * 0.8);
    ctx.globalAlpha = pulse * (1 - rank * 0.28);
    ctx.beginPath();
    ctx.moveTo(x - size, y + size * 0.55);
    ctx.lineTo(x, y);
    ctx.lineTo(x + size, y + size * 0.55);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Ce qu'on voit d'une porte : sa hauteur, son opacité et son ton. Tant que la rangée descend,
 * toutes les portes debout avancent ensemble. Quand elle est arrivée, la porte franchie reste
 * sur la voiture, verte ou rouge, et s'efface ; les autres s'en vont par le bas de la route
 * (sans mouvement en mouvements réduits : elles s'effacent sur place)
 * @param {import('./multiturbo-engine.js').Gate} gate
 * @param {{game: import('./multiturbo-engine.js').Race,
 *   layout: ReturnType<typeof roadLayout>, reducedMotion: boolean}} view
 * @returns {{y: number, alpha: number, tone: 'plain'|'right'|'wrong'}|null} null : plus rien
 *   à dessiner
 */
export function gateLook(gate, view) {
  const { game, layout } = view;
  const hit = game.hit === gate;
  if (gate.out && !hit) return null;
  if (!LEAVING.has(game.phase)) return { y: rowY(layout, game.progress), alpha: 1, tone: 'plain' };
  const gone = clamp(game.elapsed / RETURN_MS, 0, 1);
  if (gone >= 1) return null;
  if (hit) return { y: layout.arriveY, alpha: 1 - gone, tone: gate.correct ? 'right' : 'wrong' };
  const exit = view.reducedMotion
    ? 0
    : gone * (layout.height + layout.gate.height - layout.arriveY);
  return { y: layout.arriveY + exit, alpha: 1 - gone, tone: 'plain' };
}

// Une porte : un panneau arrondi, son épaisseur dessous, et son nombre
function drawGate(ctx, gate, view) {
  const look = gateLook(gate, view);
  if (!look) return;
  const { layout } = view;
  const tone = TONES.get(look.tone);
  const rect = gateRect(layout, gate.lane, look.y);
  const radius = Math.min(12, rect.height * 0.25);
  const text = String(gate.value);
  ctx.save();
  ctx.globalAlpha = look.alpha;
  roundedRect(ctx, { ...rect, y: rect.y + rect.height * 0.08 }, radius);
  ctx.fillStyle = tone.edge;
  ctx.fill();
  roundedRect(ctx, rect, radius);
  ctx.fillStyle = tone.fill;
  ctx.fill();
  ctx.lineWidth = Math.max(2, rect.height * 0.05);
  ctx.strokeStyle = tone.edge;
  ctx.stroke();
  ctx.fillStyle = tone.ink;
  ctx.font = getCanvasFont(gateFontSize(ctx.canvas, layout.gate, text));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, rect.x + rect.width / 2, rect.y + rect.height * 0.54);
  ctx.restore();
}

/**
 * Où est la voiture : dans sa voie (ou entre deux, pendant qu'elle glisse), secouée un instant
 * après une mauvaise porte (jamais en mouvements réduits)
 * @param {{layout: ReturnType<typeof roadLayout>, game: import('./multiturbo-engine.js').Race,
 *   carLane: number, reducedMotion: boolean}} view
 * @returns {{x: number, y: number, width: number, height: number}} x : son milieu ; y : son
 *   avant (le haut de son dessin)
 */
export function carPlace(view) {
  const { layout, game } = view;
  const { width, height } = layout.car;
  const shaken = game.phase === 'missed' && !view.reducedMotion;
  const fade = 1 - clamp(game.elapsed / RETURN_MS, 0, 1);
  const wobble = shaken ? Math.sin(game.elapsed / WOBBLE.periodMs) * WOBBLE.reach * fade : 0;
  return {
    x: laneCenter(layout, view.carLane) + wobble,
    y: layout.car.y - height / 2,
    width,
    height,
  };
}

/**
 * Case du kart dessiné : un carré au milieu de la voie, son dessin posé sur l'arrière de la
 * voiture
 * @param {{x: number, y: number, width: number, height: number}} car - place de la voiture
 * @returns {{x: number, y: number, width: number, height: number}}
 */
export function kartBox(car) {
  const side = car.height * KART.scale;
  return {
    x: car.x - side / 2,
    y: car.y + car.height - side * KART.base,
    width: side,
    height: side,
  };
}

// Les flammes du turbo, à l'arrière de la voiture : écartées sous la voiture dessinée par le
// jeu, serrées sous les deux pots d'échappement du kart
function drawFlames(ctx, car, view) {
  const spread = view.kartSprite?.image ? (kartBox(car).width * KART.pipes) / car.width : 0.24;
  const bottom = car.y + car.height - 2;
  const flicker = view.reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(view.clock / 45);
  const flames = [
    { shift: -spread, color: COLORS.flame, length: 0.5 },
    { shift: spread, color: COLORS.flame, length: 0.5 },
    { shift: 0, color: COLORS.flameCore, length: 0.36 },
  ];
  for (const flame of flames) {
    ctx.fillStyle = flame.color;
    ctx.beginPath();
    ctx.moveTo(car.x + (flame.shift - 0.13) * car.width, bottom);
    ctx.lineTo(car.x + (flame.shift + 0.13) * car.width, bottom);
    ctx.lineTo(car.x + flame.shift * car.width, bottom + flame.length * car.width * flicker);
    ctx.closePath();
    ctx.fill();
  }
}

// L'ombre et les quatre roues, sous la carrosserie
function drawWheels(ctx, car) {
  const left = car.x - car.width / 2;
  ctx.fillStyle = COLORS.shadow;
  ctx.beginPath();
  ctx.ellipse(
    car.x,
    car.y + car.height / 2 + 5,
    car.width * 0.62,
    car.height * 0.52,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.fillStyle = COLORS.wheel;
  for (const across of [-0.13, 0.93]) {
    for (const along of [0.13, 0.66]) {
      roundedRect(
        ctx,
        {
          x: left + across * car.width,
          y: car.y + along * car.height,
          width: car.width * 0.2,
          height: car.height * 0.2,
        },
        4
      );
      ctx.fill();
    }
  }
}

// La carrosserie : arrondie à l'avant, une bande blanche, deux phares et le pare-chocs arrière
function drawBody(ctx, car, colors) {
  const left = car.x - car.width / 2;
  const nose = car.width * 0.42;
  const tail = car.width * 0.2;
  roundedRect(ctx, { x: left, y: car.y, width: car.width, height: car.height }, [
    nose,
    nose,
    tail,
    tail,
  ]);
  ctx.fillStyle = colors.body;
  ctx.fill();
  ctx.lineWidth = Math.max(2, car.width * 0.04);
  ctx.strokeStyle = colors.edge;
  ctx.stroke();
  ctx.fillStyle = COLORS.stripe;
  ctx.fillRect(car.x - car.width * 0.07, car.y + 4, car.width * 0.14, car.height * 0.26);
  ctx.fillStyle = COLORS.light;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(
      car.x + side * car.width * 0.3,
      car.y + car.height * 0.07,
      car.width * 0.09,
      car.width * 0.06,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  roundedRect(
    ctx,
    {
      x: left - car.width * 0.06,
      y: car.y + car.height * 0.9,
      width: car.width * 1.12,
      height: car.height * 0.09,
    },
    4
  );
  ctx.fillStyle = colors.edge;
  ctx.fill();
}

// La tête du héros au volant ; un rond tant que son image n'est pas arrivée
function drawDriver(ctx, car, view) {
  const side = car.width * 1.2;
  const middle = car.y + car.height * 0.59;
  const box = { x: car.x - side / 2, y: middle - side / 2, width: side, height: side };
  if (drawArcadeSprite(ctx, view.headSprite, box)) return;
  ctx.fillStyle = COLORS.face;
  ctx.beginPath();
  ctx.arc(car.x, middle, side * 0.36, 0, Math.PI * 2);
  ctx.fill();
}

// Le kart dessiné du héros, son ombre dessous ; rien tant que son image n'est pas arrivée
function drawKart(ctx, car, view) {
  const box = kartBox(car);
  // Pas encore d'image : sa demande part, la voiture du jeu se dessine en attendant
  if (!view.kartSprite?.image) return drawArcadeSprite(ctx, view.kartSprite, box);
  // Une ombre au sol, sous l'arrière du kart
  ctx.fillStyle = COLORS.shadow;
  ctx.beginPath();
  ctx.ellipse(
    car.x,
    box.y + box.height * 0.88,
    box.width * 0.38,
    box.height * 0.09,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();
  return drawArcadeSprite(ctx, view.kartSprite, box);
}

// La voiture du joueur, avec ses flammes pendant le turbo : son kart dessiné, ou la voiture
// que le jeu dessine lui-même (héros sans kart, image pas encore arrivée)
function drawCar(ctx, view) {
  const car = carPlace(view);
  if (view.game.phase === 'boost') drawFlames(ctx, car, view);
  if (drawKart(ctx, car, view)) return;
  drawWheels(ctx, car);
  drawBody(ctx, car, view.carColors);
  drawDriver(ctx, car, view);
}

/**
 * Toute la route
 * @param {CanvasRenderingContext2D} ctx
 * @param {{layout: ReturnType<typeof roadLayout>, game: import('./multiturbo-engine.js').Race,
 *   carLane: number, carColors: {body: string, edge: string}, headSprite: Object|null,
 *   kartSprite: Object|null, grassSprite: Object|null, scroll: number, clock: number, reducedMotion: boolean}} view -
 *   carLane : place de la voiture, entre deux voies pendant qu'elle glisse ; scroll : défilement
 *   de la route (unités du jeu) ; clock : temps du jeu, pour les battements
 */
export function drawRoadBoard(ctx, view) {
  drawGround(ctx, view);
  drawMarkings(ctx, view);
  drawChevrons(ctx, view);
  for (const gate of view.game.gates) drawGate(ctx, gate, view);
  drawCar(ctx, view);
}
