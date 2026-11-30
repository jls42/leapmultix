/**
 * MultiTurbo, le moteur : la course à voies, sans dessin ni DOM.
 *
 * La voiture du joueur roule sur une route à plusieurs voies. Une rangée de portes descend
 * vers elle, une porte par voie, chacune avec un nombre ; une seule porte la bonne réponse au
 * calcul du bandeau. Ce qui compte, c'est la voie de la voiture quand la rangée arrive :
 *
 * | Voie de la voiture à l'arrivée | Effet                                                     |
 * | Porte de la bonne réponse      | gagné : calcul suivant, rangée suivante un peu plus rapide |
 * | Porte d'une mauvaise réponse   | raté : la porte tombe, le même calcul revient              |
 * | Voie sans porte                | rien ne compte, la rangée revient                          |
 *
 * Le turbo fait arriver la rangée tout de suite et verrouille la voie. Il n'existe plus pour
 * un calcul déjà raté : deviner coûte alors une rangée entière, pas seulement des points.
 * La première rangée d'une partie attend le premier geste du joueur : la voiture étant
 * toujours dans une voie, ne rien faire répondrait à sa place.
 *
 * L'avancée de la rangée va de 0 (en haut de la route) à 1 (sur la voiture) : le jeu est le
 * même sur tous les écrans. Le temps est celui du jeu (tick) : la pause de l'Arcade l'arrête.
 */

/** Trajet de la rangée lancée par le turbo, d'où qu'elle parte */
export const BOOST_MS = 350;
/** Temps d'une rangée ratée, ou passée à vide, avant qu'elle revienne en haut de la route */
export const RETURN_MS = 800;
/** Chaque bonne réponse raccourcit d'autant le trajet de la rangée suivante… */
export const SPEED_UP = 0.95;
/** …jusqu'à cette part du temps du niveau ; chaque erreur rend un cran */
export const FASTEST = 0.6;

// Phases où le joueur peut encore lancer le turbo : la rangée attend ou descend
const BOOSTABLE = new Set(['ready', 'approach']);
// Phases où rien n'avance : pas de calcul, ou la première rangée qui attend le premier geste
const STILL = new Set(['waiting', 'ready']);

/**
 * Rythme du niveau : le temps que met une rangée pour atteindre la voiture
 * @param {{laneSeconds: number}} settings - réglages de difficulty.js
 * @returns {{rowMs: number}}
 */
export function raceRhythm(settings) {
  return { rowMs: settings.laneSeconds * 1000 };
}

/**
 * @typedef {Object} Gate
 * @property {number} lane - sa voie, de gauche à droite à partir de 0
 * @property {number} value - nombre de la porte
 * @property {boolean} correct - la bonne réponse
 * @property {boolean} out - tombée après une erreur : sa voie est vide
 */

/** Une course : la voiture, sa voie, et la rangée de portes du calcul en cours */
export class Race {
  /**
   * @param {{lanes: number, rowMs: number, solvedMs: number}} options - voies de la route,
   *   trajet d'une rangée au rythme du niveau, temps du calcul complet après une bonne porte
   */
  constructor({ lanes, rowMs, solvedMs }) {
    this.lanes = lanes;
    this.rowMs = rowMs;
    this.solvedMs = solvedMs;
    /** Voie de la voiture : celle du milieu au départ */
    this.lane = Math.floor((lanes - 1) / 2);
    /** Part du temps du niveau que met la rangée : 1 au départ, FASTEST au plus vite */
    this.pace = 1;
    /**
     * waiting (pas de calcul), ready (la première rangée attend le premier geste), approach
     * (la rangée descend), boost (turbo), solved (bonne porte), missed (mauvaise porte),
     * passed (voie vide)
     */
    this.phase = 'waiting';
    this.elapsed = 0;
    this.progress = 0;
    this.boostFrom = 0;
    /** @type {Gate[]} */
    this.gates = [];
    /** Porte que la voiture vient de franchir, bonne ou mauvaise, le temps de la montrer */
    this.hit = null;
    /** Le calcul en cours a déjà été raté : plus de turbo pour lui */
    this.missed = false;
    /** Le joueur a fait son premier geste de la partie */
    this.started = false;
  }

  /**
   * Un nouveau calcul : une porte par voie, la rangée repart du haut de la route
   * @param {number} correct - la bonne réponse
   * @param {number[]} values - un nombre par voie, la bonne réponse comprise
   */
  ask(correct, values) {
    this.gates = values.map((value, lane) => ({
      lane,
      value,
      correct: value === correct,
      out: false,
    }));
    this.missed = false;
    this.launchRow();
  }

  enter(phase) {
    this.phase = phase;
    this.elapsed = 0;
  }

  // La rangée en haut de la route ; tant que le joueur n'a rien fait, elle attend
  launchRow() {
    this.progress = 0;
    this.hit = null;
    this.enter(this.started ? 'approach' : 'ready');
  }

  /** Premier geste de la partie : la rangée qui attendait se met à descendre */
  begin() {
    this.started = true;
    if (this.phase === 'ready') this.enter('approach');
  }

  /**
   * Temps que met la rangée du moment pour descendre toute la route
   * @returns {number} millisecondes de jeu
   */
  rowDuration() {
    return this.rowMs * this.pace;
  }

  /**
   * Avance l'horloge du jeu
   * @param {number} dt - millisecondes de jeu écoulées
   * @returns {'right'|'wrong'|'empty'|'again'|'done'|null} ce qui vient de se passer : la
   *   rangée arrive (bonne porte, mauvaise porte, voie vide), elle revient en haut de la
   *   route, ou la bonne réponse a été fêtée
   */
  tick(dt) {
    if (STILL.has(this.phase)) return null;
    this.elapsed += dt;
    if (this.phase === 'approach') return this.advance(dt);
    if (this.phase === 'boost') return this.rush();
    if (this.phase === 'solved') return this.elapsed >= this.solvedMs ? this.finish() : null;
    return this.elapsed >= RETURN_MS ? this.comeBack() : null;
  }

  // La rangée descend au rythme du moment
  advance(dt) {
    this.progress += dt / this.rowDuration();
    return this.progress >= 1 ? this.arrive() : null;
  }

  // Turbo : ce qui restait de route est avalé en BOOST_MS
  rush() {
    const part = Math.min(1, this.elapsed / BOOST_MS);
    this.progress = this.boostFrom + (1 - this.boostFrom) * part;
    return part >= 1 ? this.arrive() : null;
  }

  // La rangée est sur la voiture : tout se décide sur sa voie
  arrive() {
    this.progress = 1;
    const gate = this.gateAhead();
    this.hit = gate;
    if (!gate) {
      this.enter('passed');
      return 'empty';
    }
    if (!gate.correct) return this.miss(gate);
    this.pace = Math.max(FASTEST, this.pace * SPEED_UP);
    this.enter('solved');
    return 'right';
  }

  // Mauvaise porte : elle tombe, plus de turbo pour ce calcul, et la route rend un cran
  miss(gate) {
    gate.out = true;
    this.missed = true;
    this.pace = Math.min(1, this.pace / SPEED_UP);
    this.enter('missed');
    return 'wrong';
  }

  // Même calcul : les portes qui restent reviennent en haut de la route
  comeBack() {
    this.launchRow();
    return 'again';
  }

  finish() {
    this.gates = [];
    this.hit = null;
    this.enter('waiting');
    return 'done';
  }

  /**
   * Porte devant la voiture, dans sa voie
   * @returns {Gate|null} null si la voie est vide
   */
  gateAhead() {
    return this.gates.find(gate => gate.lane === this.lane && !gate.out) ?? null;
  }

  /**
   * Portes encore debout
   * @returns {Gate[]}
   */
  openGates() {
    return this.gates.filter(gate => !gate.out);
  }

  /**
   * Envoie la voiture dans une voie (ramenée au bord de la route si elle en sort). Tout
   * geste lance la première rangée, même s'il ne change pas de voie ; rien pendant un
   * turbo, qui verrouille la voie
   * @param {number} lane
   * @returns {boolean} la voiture a changé de voie
   */
  steer(lane) {
    if (this.phase === 'boost') return false;
    this.begin();
    const next = Math.min(this.lanes - 1, Math.max(0, lane));
    if (next === this.lane) return false;
    this.lane = next;
    return true;
  }

  /**
   * Le turbo est-il possible ? Tant que la rangée attend ou descend, sauf pour un calcul
   * déjà raté
   * @returns {boolean}
   */
  canBoost() {
    return !this.missed && BOOSTABLE.has(this.phase);
  }

  /**
   * Turbo : la rangée arrive en BOOST_MS et la voie ne change plus
   * @returns {boolean} le turbo est parti
   */
  boost() {
    if (!this.canBoost()) return false;
    this.started = true;
    this.boostFrom = this.progress;
    this.enter('boost');
    return true;
  }
}
