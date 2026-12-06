/* ======================
   Mode Arcade (helpers communs) - ESM
   ====================== */
import {
  getTranslation,
  speak,
  isVoiceEnabled,
  saveArcadeScore,
  getArcadeScores,
  resetArcadeScores,
} from './utils-es6.js';
import { difficultyKey } from './difficulty.js';
import { cancelSpeech } from './speech.js';
// La question du bandeau lue à voix haute : le module s'abonne en se chargeant
import './arcade-voice.js';
import { spriteFor } from './arcade-sprites.js';
import { monsterSpec } from './arcade-sprite-catalog.js';
// showArcadeMessage import not needed here
import { gameState as globalGameState } from './game.js';
import { AudioManager } from './core/audio.js';
import { goToSlide } from './slides.js';
import { setGameMode } from './mode-orchestrator.js';
import { eventBus } from './core/eventBus.js';
import {
  openArcadeSession,
  closeArcadeSession,
  arcadeGameOf,
  arcadeMisses,
} from './arcade-session.js';
import { solvedCalculation } from './arcade-learning.js';
import { isArcadePaused, mountArcadePause, unmountArcadePause } from './arcade-time.js';
import { confirmDialog } from './components/confirm-dialog.js';

// =====================
// Fonction de lancement du mode Snake (coordination équipe Snake)
// moved to arcade-multisnake.js

// =====================
// Variables et fonctions de contrôle globales pour l'arcade
export const arcadeControls = {
  leftPressed: false,
  rightPressed: false,
};
// Arcade active state (ESM)
let _arcadeActive = false;
export function isArcadeActive() {
  return _arcadeActive;
}
export function setArcadeActive(v) {
  _arcadeActive = !!v;
}
// La fonction shoot sera définie plus bas, mais doit être accessible globalement
export function arcadeKeyDown(e) {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault(); // Empêcher le scroll de la page
  }
  if (e.key === 'ArrowLeft') arcadeControls.leftPressed = true;
  if (e.key === 'ArrowRight') arcadeControls.rightPressed = true;
}
export function arcadeKeyUp(e) {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault(); // Empêcher le scroll de la page
  }
  if (e.key === 'ArrowLeft') arcadeControls.leftPressed = false;
  if (e.key === 'ArrowRight') arcadeControls.rightPressed = false;
}

// Fonction standard pour afficher un message dans les jeux d'arcade
// showArcadeMessage moved to arcade-message.js and imported above
// =====================
// Jeu Invasion des Multiplications
// =====================

// La fonction startMultiplicationInvasion() est maintenant définie dans arcade-invasion.js

// =====================
// Fonctions de gestion des scores déplacées dans arcade-scores.js

// Fonction de lancement du mode Pac-Man
// La fonction startPacmanArcade() est maintenant définie dans arcade-multimiam.js

/**
 * Affiche l'écran de fin d'une partie d'arcade.
 * @param {number} score - Score de la partie
 * @param {{persist?: boolean}} [options] - persist: false pour réafficher l'écran
 *   (après une remise à zéro) sans réenregistrer le score ni le relire à voix haute
 */
/**
 * Phrase de fin : encouragement à zéro point, félicitations chiffrées sinon.
 * La voix ne dit pas le score : il reste affiché, et chaque score serait une phrase à
 * enregistrer à part.
 * @param {number} score
 * @returns {{key: string, text: string, spoken: string}}
 */
function gameOverMessage(score) {
  if (score === 0) {
    const text = getTranslation('arcade_try_again');
    return { key: 'arcade_try_again', text, spoken: text };
  }
  // Le score est dynamique : la phrase se compose, elle ne porte pas data-translate
  return {
    key: 'arcade_final_score_message',
    text: getTranslation('arcade_final_score', { score }),
    spoken: getTranslation('arcade_game_over_spoken'),
  };
}

export function showArcadeGameOver(score, { persist = true } = {}) {
  // La partie se ferme avant l'arrêt du jeu : sinon stopArcadeMode la compterait comme
  // quittée. Une fin réaffichée (persist: false, après « Remettre à zéro ») ne compte pas
  const played = persist ? closeArcadeSession() : null;
  // Arrêter le sous-jeu en même temps que le chronomètre : boucles, minuteries et
  // écouteurs (arcade:stop). Sinon, à la fin du temps, la partie continuait sans être
  // vue : messages sur l'écran de fin, second enregistrement du score, touches avalées.
  stopArcadeMode();
  // L'écran de fin ne parle pas par-dessus la partie
  cancelSpeech();

  // Scores du profil : une partie jouée (au moins un coup) compte avec son score
  const mode = globalGameState?.gameMode ?? 'arcade';
  // Record : comparé aux scores d'avant celui-ci, jamais sur un écran réaffiché
  const isRecord = beatsBestScore(played, mode, score);
  if (played) saveScoreForMode(played.game, score, played.operator);
  const arcadeScores = getScoresForMode(mode);
  const { key: endMessageKey, text: endMessage, spoken } = gameOverMessage(score);

  renderGameOverScreen({ mode, score, endMessageKey, endMessage, arcadeScores, persist });
  addLearningRecap(isRecord);
  if (persist && isVoiceEnabled()) speak(spoken);
}

/**
 * Remplace l'écran de jeu par l'écran de fin et rebranche ses boutons.
 * @param {{mode: string, score: number, endMessageKey: string, endMessage: string,
 *          arcadeScores: Array, persist: boolean}} params
 */
function renderGameOverScreen({ mode, score, endMessageKey, endMessage, arcadeScores, persist }) {
  const gameScreen = document.getElementById('game');
  if (!gameScreen) return;
  while (gameScreen.firstChild) gameScreen.firstChild.remove();
  const wrapper = buildGameOverWrapper(mode, score, endMessageKey, endMessage, arcadeScores);
  gameScreen.appendChild(wrapper);
  // Actions liées aux boutons de CET écran : un second affichage rapproché
  // ne peut plus doubler les écouteurs (ni les relances, ni les confirmations)
  bindGameOverActions(wrapper, mode, score);
  // Le canevas qui avait le focus a disparu : le focus va sur le titre de l'écran de
  // fin (pas sur « Rejouer », qu'une barre d'espace encore enfoncée relancerait)
  if (persist) focusGameOverTitle(wrapper);
}

function focusGameOverTitle(wrapper) {
  const title = wrapper.querySelector('h1');
  if (!title) return;
  title.setAttribute('tabindex', '-1');
  try {
    title.focus({ preventScroll: true });
  } catch {
    title.focus();
  }
}

async function restartArcadeGame(mode) {
  try {
    if (mode === 'multisnake') {
      const mod = await import('./arcade-multisnake.js');
      return mod.startSnakeArcade?.();
    } else if (mode === 'multimiam') {
      const mod = await import('./arcade-multimiam.js');
      return mod.startPacmanArcade?.();
    } else if (mode === 'multimemory') {
      const mod = await import('./arcade-multimemory.js');
      return mod.startMemoryArcade?.();
    } else if (mode === 'multipop') {
      const mod = await import('./arcade-multipop.js');
      return mod.startPopArcade?.();
    } else if (mode === 'multigoal') {
      const mod = await import('./arcade-multigoal.js');
      return mod.startGoalArcade?.();
    } else if (mode === 'multiturbo') {
      const mod = await import('./arcade-multiturbo.js');
      return mod.startTurboArcade?.();
    }
    const mod = await import('./arcade-invasion.js');
    return mod.startMultiplicationInvasion?.();
  } catch (e) {
    console.error('Unable to restart arcade subgame:', e);
  }
}

async function returnToArcadeMenu(button) {
  if (button.dataset.clicked) return; // prevent double-trigger
  button.dataset.clicked = 'true';
  try {
    await setGameMode('arcade');
  } catch {
    try {
      const mod = await import('./modes/ArcadeMode.js');
      mod.startArcadeMode?.();
    } catch (err) {
      console.error('Unable to start arcade menu:', err);
    }
  }
}

// Nom de chaque jeu (clé de traduction, repli), pour dire quels scores seront effacés
const GAME_TITLES = new Map([
  ['multisnake', ['arcade_snake_title', 'MultiSnake']],
  ['multimiam', ['arcade_pacman_title', 'MultiMiam']],
  ['multimemory', ['arcade.multiMemory.title', 'MultiMemory']],
  ['multipop', ['arcade_pop_title', 'MultiPop']],
  ['multigoal', ['arcade_goal_title', 'MultiGoal']],
  ['multiturbo', ['arcade_turbo_title', 'MultiTurbo']],
  ['invasion', ['arcade_invasion_title', 'MultiInvaders']],
]);

function getGameTitle(mode) {
  const [key, fallback] = GAME_TITLES.get(mode) || GAME_TITLES.get('invasion');
  return translated(key, fallback);
}

/**
 * « Remettre à zéro » : les meilleurs scores de CE jeu et ses compteurs du tableau de bord
 * (parties, score moyen), dans toutes les opérations, sont effacés ; la fenêtre du jeu le
 * dit d'abord (la question en titre, ce qui sera effacé en texte)
 * @param {string} mode
 * @param {number} score
 * @param {HTMLElement} origin - Le bouton pressé : refusé, le focus y revient
 * @returns {Promise<void>}
 */
async function confirmAndResetScores(mode, score, origin) {
  const confirmed = await confirmDialog({
    title: getTranslation('reset_scores_confirm', { game: getGameTitle(mode) }),
    message: getTranslation('reset_scores_confirm_detail'),
    confirmLabel: getTranslation('reset_scores_dialog_confirm'),
    cancelLabel: getTranslation('reset_scores_dialog_cancel'),
    returnFocusTo: origin,
  });
  if (!confirmed) return;
  resetScoresForMode(mode);
  // Même partie, même score affiché : seule la liste des meilleurs scores se vide
  showArcadeGameOver(score, { persist: false });
  // Le bouton de remise à zéro a disparu avec la liste : le focus va sur « Rejouer »
  const retry = document.getElementById('arcade-retry-btn');
  try {
    retry?.focus({ preventScroll: true });
  } catch {
    retry?.focus();
  }
}

function bindGameOverActions(wrapper, mode, score) {
  wrapper
    .querySelector('#arcade-retry-btn')
    ?.addEventListener('click', () => restartArcadeGame(mode));
  const backBtn = wrapper.querySelector('#arcade-back-btn');
  backBtn?.addEventListener('click', () => returnToArcadeMenu(backBtn));
  wrapper.querySelector('#arcade-home-btn')?.addEventListener('click', () => goToSlide(1));
  wrapper.querySelector('#arcade-reset-btn')?.addEventListener('click', event => {
    confirmAndResetScores(mode, score, event.currentTarget).catch(error =>
      console.error('Remise à zéro des scores impossible', error)
    );
  });
}

// --- Helpers (réduisent la complexité de showArcadeGameOver) ---
// Niveau de la partie (choisi dans le menu de l'Arcade) : chacun a ses meilleurs scores
const playedLevel = () => difficultyKey(globalGameState?.difficulty);

function saveScoreForMode(mode, score, operator) {
  saveArcadeScore(score, arcadeGameOf(mode), operator, playedLevel());
}

/** Score affiché par le jeu en cours (barre d'infos), comme le lit la fin du temps */
function displayedArcadeScore() {
  const scoreEl =
    document.getElementById('arcade-info-score') || document.querySelector('[id$="-info-score"]');
  const score = scoreEl ? Number.parseInt(scoreEl.textContent, 10) : 0;
  return Number.isFinite(score) ? score : 0;
}

function getScoresForMode(mode) {
  return getArcadeScores(arcadeGameOf(mode), playedLevel());
}

// « Remettre à zéro » : les scores du jeu, à tous les niveaux
function resetScoresForMode(mode) {
  resetArcadeScores(arcadeGameOf(mode));
}

/**
 * Traduction avec texte de repli si la clé manque (getTranslation renvoie « [clé] »).
 * @param {string} key - Clé de traduction
 * @param {string} fallback - Texte de repli (français)
 * @returns {string}
 */
function translated(key, fallback) {
  const value = getTranslation(key);
  if (typeof value !== 'string' || !value || /^\[[^\]]+\]$/.test(value)) return fallback;
  return value;
}

/**
 * Bouton traduit (le texte suit aussi les changements de langue via data-translate).
 * @param {{id: string, className: string, key: string, fallback: string}} options
 * @returns {HTMLButtonElement}
 */
function createTranslatedButton({ id, className, key, fallback, back = false }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = id;
  button.className = className;
  // Le retour du téléphone presse ce bouton (back-navigation.js)
  if (back) button.dataset.back = '';
  button.dataset.translate = key;
  button.textContent = translated(key, fallback);
  return button;
}

/**
 * Phrase de résultat : le score est dans la phrase, mis en valeur, pas dans une tuile.
 * @returns {HTMLParagraphElement}
 */
function buildResultSentence(score, endMessageKey, endMessage) {
  const result = document.createElement('p');
  result.className = 'arcade-final-score arcade-end-message';
  if (score === 0) {
    result.dataset.translate = endMessageKey;
    result.textContent = endMessage;
    return result;
  }
  // La phrase entière vient de la traduction (chaque langue place le nombre où elle veut) ;
  // elle est coupée autour du nombre pour le mettre en valeur
  const sentence = getTranslation('arcade_final_score', { score });
  const digits = String(score);
  const at = sentence.indexOf(digits);
  const strong = document.createElement('strong');
  strong.textContent = digits;
  // Traduction pas encore chargée : le score seul, plutôt qu'une phrase sans son nombre
  if (at === -1) result.append(strong);
  else result.append(sentence.slice(0, at), strong, sentence.slice(at + digits.length));
  return result;
}

/**
 * Une partie jouée bat-elle tous les scores gardés jusque-là ? (0 point : jamais)
 * @param {Object|null} played - partie fermée et jouée, null sinon
 * @param {string} mode
 * @param {number} score
 */
function beatsBestScore(played, mode, score) {
  if (!played) return false;
  const scores = getScoresForMode(mode);
  const values = Array.isArray(scores) ? scores.map(Number).filter(Number.isFinite) : [];
  return score > Math.max(0, ...values);
}

/**
 * Ce que la partie apprend, posé sur l'écran de fin : « Nouveau record ! » sous le score, et
 * les calculs ratés avec leur réponse avant les boutons (rien de neuf n'est lu à voix haute)
 * @param {boolean} isRecord
 */
function addLearningRecap(isRecord) {
  const wrapper = document.querySelector('#game .arcade-gameover');
  if (!wrapper) return;
  if (isRecord) {
    wrapper.querySelector('.arcade-final-score')?.after(buildRecordBadge());
    AudioManager.playSound('record');
  }
  const review = buildMissedCalculations(arcadeMisses());
  if (review) wrapper.querySelector('.arcade-gameover-actions')?.before(review);
}

function buildRecordBadge() {
  const badge = document.createElement('p');
  badge.className = 'arcade-new-record';
  badge.dataset.translate = 'arcade_new_record';
  badge.textContent = translated('arcade_new_record', 'Nouveau record !');
  return badge;
}

/**
 * Calculs ratés de la partie, chacun avec sa réponse
 * @param {Array<{operator: string, a: number, b: number}>} misses
 * @returns {HTMLElement|null} null sans calcul raté
 */
function buildMissedCalculations(misses) {
  if (misses.length === 0) return null;
  const section = document.createElement('section');
  section.className = 'arcade-review';
  const title = document.createElement('h2');
  title.dataset.translate = 'arcade_review_title';
  title.textContent = translated('arcade_review_title', 'Calculs à revoir');
  const list = document.createElement('ul');
  for (const miss of misses) {
    const item = document.createElement('li');
    item.textContent = solvedCalculation(miss);
    list.appendChild(item);
  }
  section.append(title, list);
  return section;
}

// Nom de chaque niveau sous « Meilleurs scores » (clé de traduction, repli)
const LEVEL_NAMES = new Map([
  ['debutant', ['difficulty_beginner', 'Débutant']],
  ['moyen', ['difficulty_medium', 'Moyen']],
  ['difficile', ['difficulty_hard', 'Difficile']],
]);

/**
 * Meilleurs scores de ce jeu au niveau joué, avec la remise à zéro juste dessous (discrète).
 * @returns {HTMLElement|null} null s'il n'y a encore aucun score
 */
function buildTopScores(arcadeScores) {
  // Une partie à 0 point reste comptée (tableau de bord), mais n'est pas un « meilleur score »
  const bestScores = Array.isArray(arcadeScores)
    ? arcadeScores.map(Number).filter(s => Number.isFinite(s) && s > 0)
    : [];
  if (bestScores.length === 0) return null;
  const topWrap = document.createElement('section');
  topWrap.className = 'arcade-top-scores';
  const title = document.createElement('h2');
  title.dataset.translate = 'arcade_top_scores';
  title.textContent = translated('arcade_top_scores', 'Meilleurs scores');
  // Les scores du niveau joué : son nom sous le titre
  const [levelKey, levelName] = LEVEL_NAMES.get(playedLevel());
  const level = document.createElement('p');
  level.className = 'arcade-top-level';
  level.dataset.translate = levelKey;
  level.textContent = translated(levelKey, levelName);
  const ol = document.createElement('ol');
  bestScores.forEach(s => {
    const li = document.createElement('li');
    li.textContent = String(s);
    ol.appendChild(li);
  });
  const resetBtn = createTranslatedButton({
    id: 'arcade-reset-btn',
    className: 'btn btn-quiet btn-danger btn-sm',
    key: 'reset_scores_button',
    fallback: 'Remettre à zéro les scores',
  });
  topWrap.append(title, level, ol, resetBtn);
  return topWrap;
}

function buildGameOverWrapper(mode, score, endMessageKey, endMessage, arcadeScores) {
  // Une seule surface : la content-card commune
  const wrapper = document.createElement('div');
  wrapper.className = 'arcade-gameover content-card';

  // Titre de niveau 1 de l'écran de fin
  const title = document.createElement('h1');
  title.className = 'screen-title';
  title.dataset.translate = 'game_over';
  title.textContent = translated('game_over', 'Fin de partie !');
  wrapper.appendChild(title);

  wrapper.appendChild(buildResultSentence(score, endMessageKey, endMessage));

  // Rejouer d'abord (touche primaire), les retours en secondaire
  const actions = document.createElement('div');
  actions.className = 'arcade-gameover-actions';
  actions.append(
    createTranslatedButton({
      id: 'arcade-retry-btn',
      className: 'btn',
      key: 'retry_button',
      fallback: 'Rejouer',
    }),
    createTranslatedButton({
      id: 'arcade-back-btn',
      className: 'btn btn-secondary',
      key: 'back_to_arcade_menu',
      fallback: 'Retour au menu Arcade',
      back: true,
    }),
    createTranslatedButton({
      id: 'arcade-home-btn',
      className: 'btn btn-secondary',
      key: 'back_to_home',
      fallback: "Retour à l'accueil",
    })
  );
  wrapper.appendChild(actions);

  const topScores = buildTopScores(arcadeScores);
  if (topScores) wrapper.appendChild(topScores);
  return wrapper;
}

/**
 * Partie quittée (Accueil, autre écran) après au moins un coup : elle compte, avec le score
 * affiché ; l'Arcade garde son score à l'abandon
 */
function saveQuittedArcadeGame() {
  const quitted = closeArcadeSession();
  if (quitted) saveScoreForMode(quitted.game, displayedArcadeScore(), quitted.operator);
}

/** Prévient les sous-jeux (bus d'événements) et la page (événement de la fenêtre) */
function announceArcadeStop() {
  try {
    eventBus.emit('arcade:stop');
  } catch {
    /* ignoré volontairement */
  }
  try {
    globalThis.dispatchEvent?.(new Event('arcade:stop'));
  } catch {
    /* ignoré volontairement */
  }
}

export function stopArcadeMode() {
  try {
    console.debug('[Arcade] stopArcadeMode called');
  } catch {
    /* ignoré volontairement */
  }
  saveQuittedArcadeGame();
  setArcadeActive(false);
  // Les sous-jeux gèrent leurs propres boucles ; l'Arcade retire ses écouteurs clavier, puis
  // les sous-jeux retirent les leurs (arcade:stop)
  document.removeEventListener('keydown', arcadeKeyDown);
  document.removeEventListener('keyup', arcadeKeyUp);
  // Une flèche tenue à l'arrêt ne sera plus relâchée pour le jeu : la partie suivante
  // partirait avec la fusée en train de dériver
  arcadeControls.leftPressed = false;
  arcadeControls.rightPressed = false;
  announceArcadeStop();
  // Autres nettoyages éventuels (sons, etc.)
  try {
    AudioManager.stopAll();
  } catch {
    /* ignoré volontairement */
  }
  stopArcadeTimer(); // arrêter le compte à rebours
}

// Plus d'export global: stopArcadeMode est importable depuis modes/ArcadeMode.js

// --- Monstres des cartes de MultiMemory (1 à 83, 146 à 155) : rien ne se charge à
// l'ouverture de l'Arcade, chaque carte charge le sien à sa taille (js/arcade-sprites.js) ---
const MEMORY_MONSTERS = [
  ...Array.from({ length: 83 }, (_, i) => i + 1),
  ...Array.from({ length: 10 }, (_, i) => i + 146),
];

/**
 * Monstres des cartes, demandés à chaque partie : ils portent le costume de la fête en cours
 * @returns {Array<Object>}
 */
export function memoryMonsterSprites() {
  return MEMORY_MONSTERS.map(number => spriteFor(monsterSpec(number)));
}

// ===== Timer de l'Arcade (compte à rebours) =====
let arcadeTimerIntervalId = null,
  arcadeTimerRemaining = 0;
/**
 * Lance le temps de la partie (et ouvre la partie pour le tableau de bord).
 * @param {number} durationSeconds - Durée du niveau ; Infinity : partie sans limite de temps
 */
export function startArcadeTimer(durationSeconds) {
  stopArcadeTimer();
  setArcadeActive(true);
  // Chaque jeu lance son minuteur une fois, au départ de la partie : la partie s'ouvre ici
  openArcadeSession(globalGameState?.gameMode);
  // Sans limite de temps (au choix dans MultiMemory) : ni compte à rebours, ni pause
  if (!Number.isFinite(durationSeconds)) {
    showUnlimitedTime();
    return;
  }
  arcadeTimerRemaining = durationSeconds;
  updateArcadeTimerDisplay();
  mountArcadePause(document.getElementById('arcade-info-timer'));
  arcadeTimerIntervalId = setInterval(tickArcadeTimer, 1000);
}

/** Une seconde de partie : en pause, le temps ne décompte plus ; à zéro, la fin */
function tickArcadeTimer() {
  if (isArcadePaused()) return;
  arcadeTimerRemaining--;
  if (arcadeTimerRemaining <= 0) {
    stopArcadeTimer();
    setArcadeActive(false);
    showArcadeGameOver(displayedArcadeScore());
  } else {
    updateArcadeTimerDisplay();
  }
}

/** Temps affiché d'une partie sans limite (retraduit avec la page) */
function showUnlimitedTime() {
  const el = document.getElementById('arcade-info-timer');
  if (!el) return;
  el.dataset.translate = 'arcade_no_time_limit_short';
  el.textContent = translated('arcade_no_time_limit_short', 'Sans limite');
}
function updateArcadeTimerDisplay() {
  const m = Math.floor(arcadeTimerRemaining / 60);
  const s = arcadeTimerRemaining % 60;
  const text = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  // Mise à jour du timer dans la zone arcade-mult-row
  const el = document.getElementById('arcade-info-timer');
  if (el) el.textContent = text;
}

// InfoBar updates are handled by subgames via InfoBar.update; no direct helpers here.

export function stopArcadeTimer() {
  if (arcadeTimerIntervalId) {
    clearInterval(arcadeTimerIntervalId);
    arcadeTimerIntervalId = null;
  }
  // La pause part avec le temps de la partie (bouton, voile, touche P)
  unmountArcadePause();
}
// Plus de ponts globaux: utiliser les import ESM dans les sous-jeux

// Removed window.updateInfoBar override; subgames use InfoBar.update directly
