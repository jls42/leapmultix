/**
 * MultiTurbo : une course à voies. Le calcul est au bandeau ; le héros du joueur conduit une
 * voiture, et une rangée de portes descend vers elle, une porte par voie, chacune avec un
 * nombre. Être dans la voie de la bonne réponse quand la rangée arrive : 100 points, le calcul
 * complet au bandeau le temps de le lire, puis le calcul suivant, un peu plus vite. Mauvaise
 * porte : jusqu'à 50 points de moins, la porte tombe et le même calcul revient ; aucune vie
 * perdue, seul le temps compte. Le turbo fait arriver la rangée tout de suite, pour qui a déjà
 * trouvé ; il n'existe plus pour un calcul déjà raté.
 *
 * Doigt ou souris : toucher une voie y envoie la voiture, glisser la fait suivre le doigt ;
 * un toucher simple sur sa propre voie lance le turbo. Clavier : flèches gauche et droite
 * pour changer de voie ; flèche haut, Entrée ou Espace pour le turbo. La première rangée
 * attend le premier geste : une partie lancée puis laissée ne compte rien. Au clavier, les
 * portes de chaque rangée et la voie de la voiture sont annoncées aux lecteurs d'écran.
 */
import { gameState } from './game.js';
import { getTranslation, showArcadePoints } from './utils-es6.js';
import { showArcadePenalty } from './arcade-points.js';
import { eventBus } from './core/eventBus.js';
import { AudioManager } from './core/audio.js';
import { noteArcadePlay } from './arcade-session.js';
import { recordArcadeAnswer, SOLVED_PAUSE_MS, showSolvedQuestion } from './arcade-learning.js';
import { drawArcadeQuestion, arcadeAnswers } from './arcade-answers.js';
import { spriteFor } from './arcade-sprites.js';
import { headSpec, kartSpec, textureSpec } from './arcade-sprite-catalog.js';
import { normalizeAvatarId } from './avatar-heads.js';
import {
  getArcadeCanvasBox,
  clientToCanvasPoint,
  sizeArcadeCanvas,
  isTouchFirstDevice,
} from './arcade-common.js';
import { showStartInstructions } from './arcade-start-instructions.js';
import { getDifficultySettings } from './difficulty.js';
import { UserState } from './core/userState.js';
import {
  ArcadeBoardGame,
  openBoardGameScreen,
  renderBoardGameScreen,
  startBoardGameRound,
} from './arcade-board-game.js';
import { Race, raceRhythm } from './multiturbo-engine.js';
import {
  roadLayout,
  laneAt,
  pointsPlace,
  carColors,
  drawRoadBoard,
} from './multiturbo-renderer.js';

/** Points d'une bonne porte */
export const GATE_POINTS = 100;
/** Points retirés au plus pour une mauvaise porte (jamais plus que le score) */
export const MISS_PENALTY = 50;
/**
 * Voies de la route, à tous les niveaux : une réponse a jusqu'à trois chiffres, et une voie
 * doit rester assez large pour un doigt sur un téléphone tenu droit
 */
export const LANES = 3;
/** Temps que met la voiture pour glisser d'une voie à sa voisine */
export const SLIDE_MS = 140;
// Clavier : voie de gauche ou de droite, et le turbo
const STEER_KEYS = new Map([
  ['ArrowLeft', -1],
  ['ArrowRight', 1],
]);
const BOOST_KEYS = new Set(['ArrowUp', 'Enter', ' ']);
// Ce que le plateau écoute en plus de l'appui : le doigt qui glisse, puis qui se lève
const DRAG_EVENTS = ['pointermove', 'pointerup', 'pointercancel'];

// Partie en cours (une seule à la fois)
let _turboInstance = null;

/** Une partie de MultiTurbo sur son canevas */
export class TurboGame extends ArcadeBoardGame {
  /**
   * @param {string} canvasId
   * @param {{difficulty: string, operator: string}} options
   */
  constructor(canvasId, { difficulty, operator }) {
    super(canvasId, {
      mode: 'multiturbo',
      difficulty,
      operator,
      keyboardHelpKey: 'arcade.controls.multiturbo.keyboard',
    });
    this.race = new Race({
      lanes: LANES,
      ...raceRhythm(this.settings),
      solvedMs: SOLVED_PAUSE_MS,
    });
    const avatar = normalizeAvatarId(gameState?.avatar);
    this.headSprite = spriteFor(headSpec(avatar));
    const kart = kartSpec(avatar);
    /** Kart dessiné du héros ; sans lui, la voiture dessinée par le jeu, sa tête au volant */
    this.kartSprite = kart ? spriteFor(kart) : null;
    this.carColors = carColors(avatar);
    this.grassSprite = spriteFor(textureSpec('herbe.png'));
    /** Place de la voiture à l'écran : elle glisse vers sa voie */
    this.carLane = this.race.lane;
    /** Défilement de la route, en unités du jeu, et temps du jeu pour les battements */
    this.scroll = 0;
    this.clock = 0;
    /** Appui en cours : la voie sous le doigt, et s'il peut encore lancer le turbo */
    this.press = null;
    this.layout = roadLayout({ width: 300, height: 340 }, LANES);
  }

  /** Route, écouteurs, premier calcul, puis la boucle du jeu */
  start() {
    this.resize();
    this.listen();
    this.setupKeyboard();
    this.nextQuestion();
    this.focusBoard();
    this.run();
  }

  /** L'appui (socle), et de quoi suivre le doigt qui glisse jusqu'à ce qu'il se lève */
  listen() {
    super.listen();
    this.onDrag = event => this.handleDrag(event);
    for (const type of DRAG_EVENTS) this.canvas.addEventListener(type, this.onDrag);
  }

  /** Retire aussi le suivi du doigt ; un second appel ne fait rien */
  cleanup() {
    if (!this.disposed) {
      for (const type of DRAG_EVENTS) this.canvas?.removeEventListener(type, this.onDrag);
    }
    super.cleanup();
  }

  // Taille de la route pour la place sous le bandeau ; à chaque changement d'écran
  resize() {
    if (!this.canvas?.isConnected) return;
    this.layout = roadLayout(getArcadeCanvasBox(this.canvas), LANES);
    sizeArcadeCanvas(this.canvas, this.layout.width, this.layout.height);
    this.draw();
  }

  /** Calcul suivant : au bandeau, ses nombres sur les portes d'une nouvelle rangée */
  nextQuestion() {
    const question = drawArcadeQuestion(this.operator, this.settings, this.excluded);
    this.race.ask(question.answer, arcadeAnswers(question, this.operator, this.settings, LANES));
    this.showQuestion(question);
    this.publish();
    this.announceRow();
  }

  /**
   * Avance le jeu de dt millisecondes
   * @param {number} dt
   */
  step(dt) {
    this.clock += dt;
    this.slideCar(dt);
    const before = this.race.progress;
    const event = this.race.tick(dt);
    this.scrollRoad(dt, before);
    if (event === 'right') this.onRight();
    else if (event === 'wrong') this.onWrong();
    else if (event === 'again') this.announceRow();
    else if (event === 'done') this.nextQuestion();
  }

  // Les portes de la rangée, de gauche à droite (rien pour une porte tombée), et la voie de
  // la voiture, publiées sur le plateau pour les tests de bout en bout
  publish() {
    const values = this.race.gates.map(gate => (gate.out ? '' : gate.value));
    this.canvas.dataset.turboGates = values.join(',');
    this.canvas.dataset.turboLane = String(this.race.lane);
  }

  // La voiture glisse vers sa voie (elle y est tout de suite en mouvements réduits) ; les
  // règles, elles, ont déjà changé de voie
  slideCar(dt) {
    const gap = this.race.lane - this.carLane;
    const reach = dt / SLIDE_MS;
    const arrived = this.reducedMotion || Math.abs(gap) <= reach;
    this.carLane = arrived ? this.race.lane : this.carLane + Math.sign(gap) * reach;
  }

  // La route défile avec la rangée qui descend, turbo compris ; entre deux rangées, la
  // voiture garde son allure. À l'arrêt tant que la première rangée attend le premier geste
  scrollRoad(dt, before) {
    if (this.reducedMotion || this.race.phase === 'ready') return;
    const travel = this.layout.arriveY - this.layout.startY;
    const moved = this.race.progress - before;
    this.scroll += travel * (moved > 0 ? moved : dt / this.race.rowDuration());
  }

  draw() {
    if (!this.ctx || !this.canvas?.isConnected) return;
    drawRoadBoard(this.ctx, {
      layout: this.layout,
      game: this.race,
      carLane: this.carLane,
      carColors: this.carColors,
      headSprite: this.headSprite,
      kartSprite: this.kartSprite,
      grassSprite: this.grassSprite,
      scroll: this.scroll,
      clock: this.clock,
      reducedMotion: this.reducedMotion,
    });
  }

  // Voie sous le pointeur
  laneUnder(event) {
    const point = clientToCanvasPoint(this.canvas, event.clientX, event.clientY);
    return laneAt(this.layout, point.x);
  }

  // Appui de la souris, du doigt ou du stylet : la voiture va dans la voie touchée. Sur sa
  // propre voie, rien encore : c'est en se levant sans avoir glissé que le doigt lance le
  // turbo (un enfant qui pose le doigt sur la voiture pour la faire glisser ne fonce pas)
  handlePointer(event) {
    if (event.pointerType === 'touch') event.preventDefault();
    this.keyboardCursor = false;
    const lane = this.laneUnder(event);
    this.press = { lane, tap: lane === this.race.lane };
    this.followPointer(event);
    if (!this.press.tap) this.steer(lane);
  }

  // Le plateau reçoit la suite du geste même si le doigt en sort
  followPointer(event) {
    try {
      this.canvas.setPointerCapture?.(event.pointerId);
    } catch {
      // Pointeur déjà relâché : le geste s'arrête au bord du plateau
    }
  }

  // Le doigt glisse, se lève, ou le geste est interrompu
  handleDrag(event) {
    if (!this.press) return;
    if (event.type === 'pointermove') this.dragTo(this.laneUnder(event));
    else this.release(event.type === 'pointerup');
  }

  // La voiture suit le doigt d'une voie à l'autre : ce n'est plus un simple toucher
  dragTo(lane) {
    if (lane === this.press.lane) return;
    this.press = { lane, tap: false };
    this.steer(lane);
  }

  // Le doigt se lève : turbo s'il n'a fait que toucher la voie de la voiture
  release(lifted) {
    const { tap } = this.press;
    this.press = null;
    if (lifted && tap) this.boost();
  }

  handleKeyDown(event) {
    const step = STEER_KEYS.get(event.key);
    if (step) {
      event.preventDefault();
      this.keyboardCursor = true;
      this.steer(this.race.lane + step);
    } else if (BOOST_KEYS.has(event.key)) {
      event.preventDefault();
      this.keyboardCursor = true;
      this.boost();
    }
  }

  /**
   * Envoie la voiture dans une voie ; rien en pause. Tout geste lance la première rangée
   * @param {number} lane
   */
  steer(lane) {
    if (!this.canPlay()) return;
    this.race.steer(lane);
    // Un geste : la partie est jouée (tableau de bord)
    noteArcadePlay();
    this.publish();
    // Au bord de la route, la même voie est redite : la voiture n'ira pas plus loin
    if (this.keyboardCursor) this.announceLane();
  }

  /**
   * Turbo ; rien en pause, ni pour un calcul déjà raté. Son bruit part ici, dans le geste du
   * joueur : lancé plus tard par la boucle du jeu, un navigateur peut le refuser
   */
  boost() {
    if (!this.canPlay() || !this.race.boost()) return;
    AudioManager.playSound('turbo');
    noteArcadePlay();
  }

  // « Voie 2 : 42 », ou « Voie 2 : vide » après une erreur, pour les lecteurs d'écran
  laneLabel(lane) {
    const gate = this.race.openGates().find(candidate => candidate.lane === lane);
    return gate
      ? getTranslation('arcade_turbo_lane', { lane: lane + 1, value: gate.value })
      : getTranslation('arcade_turbo_lane_empty', { lane: lane + 1 });
  }

  // Une rangée arrive en haut de la route : ses portes de gauche à droite, puis la voie de la
  // voiture, pour qui joue au clavier (lecteurs d'écran, pas la voix du jeu)
  announceRow() {
    if (!this.liveRegion || !this.keyboardCursor) return;
    const lanes = Array.from({ length: this.race.lanes }, (_, lane) => this.laneLabel(lane));
    const car = getTranslation('arcade_turbo_car', { lane: this.race.lane + 1 });
    this.liveRegion.textContent = `${lanes.join(', ')}. ${car}`;
  }

  // La voie de la voiture, après une flèche du clavier
  announceLane() {
    if (this.liveRegion) this.liveRegion.textContent = this.laneLabel(this.race.lane);
  }

  // Bonne porte : 100 points, le calcul complet au bandeau le temps de le lire
  onRight() {
    const { a, b } = this.question;
    recordArcadeAnswer(this.operator, a, b, true);
    this.score += GATE_POINTS;
    // La pastille joue aussi le son de la bonne réponse
    showArcadePoints(GATE_POINTS, this.canvas, pointsPlace(this.layout, this.race.lane));
    showSolvedQuestion({ operator: this.operator, a, b });
    this.updateScore();
  }

  // Mauvaise porte : jusqu'à 50 points de moins, jamais sous zéro ; aucune vie perdue
  onWrong() {
    const { a, b } = this.question;
    recordArcadeAnswer(this.operator, a, b, false);
    const removed = Math.min(this.score, MISS_PENALTY);
    this.score -= removed;
    // Le son de l'erreur, même sans point à retirer
    showArcadePenalty(removed, this.canvas, pointsPlace(this.layout, this.race.lane));
    this.updateScore();
    this.publish();
  }
}

/**
 * Rend la partie en cours (« Abandonner » ou arrêt de l'Arcade)
 * @returns {number} Son score
 */
function cleanupTurboGame() {
  const score = _turboInstance?.score ?? 0;
  _turboInstance?.cleanup();
  _turboInstance = null;
  return score;
}

// Consigne du début, selon l'appareil (elle n'est pas lue à voix haute) : posée au milieu de
// la route, entre la rangée qui attend en haut et la voiture en bas
function showTurboInstructions(canvas) {
  const key = isTouchFirstDevice()
    ? 'arcade_turbo_instructions_touch'
    : 'arcade_turbo_instructions_desktop';
  showStartInstructions(canvas, getTranslation(key), { game: 'multiturbo', placement: 'middle' });
}

/**
 * Lance MultiTurbo : écran du jeu, minuteur du niveau, puis la partie, avec les réglages du
 * niveau et l'opération choisie à l'accueil ; l'arrêt de l'Arcade (Accueil) la rend sans
 * écran de fin
 */
export function startTurboArcade() {
  openBoardGameScreen('multiturbo');
  const operator = UserState.getCurrentUserData().preferredOperator || '×';
  cleanupTurboGame();
  renderBoardGameScreen('multiturbo');
  const difficulty = gameState.difficulty || 'moyen';
  startBoardGameRound('multiturbo', getDifficultySettings(difficulty), cleanupTurboGame);
  _turboInstance = new TurboGame('multiturbo-canvas', { difficulty, operator });
  _turboInstance.start();
  showTurboInstructions(_turboInstance.canvas);
  eventBus.on('arcade:stop', cleanupTurboGame, { once: true });
}
