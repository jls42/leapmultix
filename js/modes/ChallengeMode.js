/**
 * Mode Défi refactorisé avec héritage de GameMode
 * Phase 5.3 - Refactorisation du mode Challenge
 *
 * Chrono calme : en fin de temps, la case du chrono change d'état (pastille
 * d'avertissement), sans clignotement. La bonne tuile est cochée après chaque choix.
 */

import { GameMode, GOOD_SOUND_MS } from '../core/GameMode.js';
import { askToLeave } from '../game-exit.js';
import {
  getTranslation,
  showCoinGainAnimation,
  updateCoinDisplay,
  playSound,
  showFeedback,
  speak,
} from '../utils-es6.js';
import { setSafeFeedback } from '../security-utils.js';
import {
  markAnswerOptions,
  tagAnswerOptions,
  markQuestionKind,
  formatCorrectCount,
  createResultsSummary,
  addResultsRewards,
  createResultsActions,
  singleActivation,
  createAvatarPortrait,
  mountResults,
} from '../ui-feedback.js';
import { goToSlide } from '../slides.js';
import { UserState } from '../core/userState.js';
import { appendProgressHistory, recordChallengeBest } from '../core/mode-stats.js';
import { checkAndUnlockBadge } from '../badges.js';
import { gameState, updateDailyChallengeProgress } from '../game.js';
import { TablePreferences } from '../core/tablePreferences.js';
import { UserManager } from '../userManager.js';
import { removedTables, tableBounds } from '../core/player-operations.js';
import { tablesUpTo } from '../core/table-limits.js';

/** Seuil (en secondes) à partir duquel le chrono passe en état « temps faible ». */
const LOW_TIME_SECONDS = 10;
/** Une série de bonnes réponses rend du temps toutes les TIME_BONUS_EVERY réponses de suite */
const TIME_BONUS_EVERY = 3;
/**
 * Secondes rendues par série, selon la difficulté. Toujours moins que le temps qu'une série
 * coûte : trois questions prennent au moins 3,6 s d'attente (nextQuestionDelay) plus les
 * réponses. Avant la v108, chaque bonne réponse rendait jusqu'à 5 s, dans toutes les
 * difficultés : un joueur rapide gagnait plus de temps qu'il n'en dépensait.
 */
const TIME_BONUS_SECONDS = new Map([
  ['easy', 5],
  ['medium', 4],
  ['hard', 3],
]);
/** La voix encourage tous les PRAISE_EVERY bonnes réponses de suite, pas à chacune */
const PRAISE_EVERY = 5;

export class ChallengeMode extends GameMode {
  /**
   * Fonction constructor
   */
  constructor() {
    super('challenge', {
      maxQuestions: 42, // Limite élevée (temps principal limitant)
      hasTimer: true,
      hasLives: false,
      hasStreaks: true,
      autoProgress: true,
      showScore: true,
      initialTime: 60, // Temps par défaut (modifié selon difficulté)
      // Après une erreur, la bonne réponse reste 5 s au moins, le temps de la lire même voix
      // coupée ; le décompte est arrêté pendant ce temps (onWrongAnswerPause)
      wrongAnswerDelay: 5000,
    });

    // État spécifique au Challenge
    this.difficulty = 'medium';
    this.bonusTimeEarned = 0;
    this.sessionBestStreak = 0;
    this.difficultyTimes = {
      easy: 90,
      medium: 60,
      hard: 30,
    };

    // Timer spécifique
    this.timerInterval = null;

    // Phases du challenge
    this.phase = 'selection'; // selection, playing, results
  }

  /**
   * HTML personnalisé pour le Challenge (sélection de difficulté)
   */
  async getCustomHTML() {
    if (this.phase === 'selection') {
      return `
                <div class="challenge-difficulty-selection">
                    <p data-translate="challenge_intro">${getTranslation('challenge_intro')}</p>

                    <div class="difficulty-selector" role="group" aria-labelledby="challenge-difficulty-title">
                        <h2 class="section-title" id="challenge-difficulty-title" data-translate="choose_difficulty">${getTranslation('choose_difficulty')}</h2>
                        <div class="difficulty-options">
                            <button type="button" class="difficulty-btn" data-difficulty="easy" data-translate="challenge_easy">${getTranslation('challenge_easy')}</button>
                            <button type="button" class="difficulty-btn" data-difficulty="medium" data-translate="challenge_medium">${getTranslation('challenge_medium')}</button>
                            <button type="button" class="difficulty-btn" data-difficulty="hard" data-translate="challenge_hard">${getTranslation('challenge_hard')}</button>
                        </div>
                    </div>

                    <p data-translate="challenge_bonus_info">${getTranslation('challenge_bonus_info')}</p>
                </div>
            `;
    } else {
      return `
                <div class="game-quit challenge-controls">
                    <button id="challenge-abandon" type="button" class="btn btn-quiet btn-danger" data-translate="abandon_challenge_button">${getTranslation('abandon_challenge_button')}</button>
                </div>
            `;
    }
  }

  /**
   * Initialisation spécifique du Challenge
   */
  async onStart() {
    // Commencer par la sélection de difficulté
    this.phase = 'selection';

    // Pas de question générée automatiquement
    // L'utilisateur doit d'abord choisir la difficulté
  }

  /**
   * Réinitialisation (nouvelle partie)
   */
  resetState() {
    super.resetState();
    this.sessionBestStreak = 0;
    this._abandoned = false;
  }

  /** Le Défi compte ses parties au tableau de bord, dès la première réponse */
  countsGames() {
    return true;
  }

  /**
   * Configuration post-UI pour le Challenge
   */
  async initializeUI() {
    await super.initializeUI();

    if (this.phase === 'selection') {
      this.setupDifficultySelection();
    } else {
      this.placeActionsAfterAnswers('.challenge-controls');
      this.setupGameControls();
    }
  }

  /**
   * Configurer la sélection de difficulté
   */
  setupDifficultySelection() {
    const difficultyBtns = document.querySelectorAll('.difficulty-btn');
    difficultyBtns.forEach(btn => {
      // Une seule activation : Entrée déclenchait deux départs (chrono deux fois plus rapide)
      btn.onclick = singleActivation(() => this.selectDifficulty(btn.dataset.difficulty));
    });
  }

  /**
   * Configurer les contrôles de jeu
   */
  setupGameControls() {
    const abandonBtn = document.getElementById('challenge-abandon');
    if (abandonBtn) {
      abandonBtn.onclick = singleActivation(() => void this.confirmAbandon());
    }
  }

  /**
   * Sélectionner la difficulté et démarrer le jeu
   */
  async selectDifficulty(difficulty) {
    if (this.phase !== 'selection') return;

    this.difficulty = difficulty;

    this.state.timeLeft = this.difficultyTimes[difficulty];
    this.config.initialTime = this.state.timeLeft;

    console.log(`🎯 Difficulté sélectionnée: ${difficulty} (${this.state.timeLeft}s)`);

    // Passer en phase de jeu
    this.phase = 'playing';

    // Réinitialiser complètement l'UI pour la phase de jeu
    await this.initializeUI();

    // Démarrer le timer
    this.startTimer();

    // Générer la première question
    this.generateQuestion();
  }

  /**
   * Tuiles de réponse : nombres en police de titre, mots en police de lecture
   */
  displayOptions() {
    this.optionsElement?.classList.remove('is-answered');
    super.displayOptions();
    tagAnswerOptions(this.optionsElement);
  }

  /**
   * Après génération : calcul en grand, puis la question lue à voix haute
   * (sans jamais révéler la réponse)
   */
  onQuestionGenerated() {
    if (!this.state.currentQuestion) return;
    markQuestionKind(this.questionElement, this.state.currentQuestion);
    this.speakQuestion();
  }

  /**
   * Démarrer le timer
   */
  startTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.intervals.delete(this.timerInterval);
    }

    this.updateTimerDisplay();

    this.timerInterval = setInterval(() => {
      this.state.timeLeft--;
      this.updateTimerDisplay();
      // Les dernières secondes : un tic-tac léger, une fois par seconde
      if (this.state.timeLeft > 0 && this.state.timeLeft <= LOW_TIME_SECONDS) playSound('tick');

      if (this.state.timeLeft <= 0) {
        this.finish();
      }
    }, 1000);

    this.intervals.add(this.timerInterval);
  }

  /**
   * Mettre à jour l'affichage du timer. Temps faible : la case du chrono passe
   * en état d'avertissement (classe is-low, css/timer.css), sans clignotement.
   */
  updateTimerDisplay() {
    this.updateInfoBar();

    const timeItem = document.getElementById('info-time')?.closest('.info-item');
    if (timeItem) {
      const isLow = this.state.timeLeft > 0 && this.state.timeLeft <= LOW_TIME_SECONDS;
      timeItem.classList.toggle('is-low', isLow);
    }
  }

  /**
   * Demander confirmation d'abandon (game-exit.js) ; la partie a pu finir pendant la question
   * @returns {Promise<void>}
   */
  async confirmAbandon() {
    if (!(await askToLeave(this)) || !this.state.isActive) return;
    this.recordAbandon();
    this.finish();
  }

  /** Le décompte attend la réponse à la question de sortie : la lire ne coûte pas de temps */
  beforeAsking() {
    this._askingToLeave = true;
    if (this.timerInterval) this._countdownHeld = true;
    this.onWrongAnswerPause();
  }

  /**
   * Partie continuée : le décompte repart s'il tournait, ou si l'explication d'une erreur
   * s'est finie pendant la question
   * @param {boolean} leaving
   */
  afterAsking(leaving) {
    this._askingToLeave = false;
    if (this._countdownHeld && !leaving) this.onWrongAnswerResume();
    this._countdownHeld = false;
  }

  /** Partie en cours (game-exit.js) : la difficulté choisie, jusqu'à l'enregistrement */
  isGameInProgress() {
    return this.state.isActive && this.phase === 'playing' && !this._resultsSaved;
  }

  abandonQuestion() {
    return getTranslation('confirm_abandon_challenge');
  }

  /** Un défi abandonné reste compté, mais son score n'est pas un record */
  recordAbandon() {
    this._abandoned = true;
    this.saveResultsOnce();
  }

  /**
   * Options de génération spécifiques au Challenge
   * Applique l'exclusion globale de tables
   */
  getQuestionOptions() {
    const currentUser = UserManager.getCurrentUser();

    // L'opération de l'accueil, ou la suivante du mélange
    const operator = this.nextOperator();

    // Pour multiplication: filtrage tables
    if (operator === '×') {
      const excluded = TablePreferences.isGlobalEnabled(currentUser)
        ? TablePreferences.getActiveExclusions(currentUser)
        : [];

      const bounds = tableBounds();
      const allowed = tablesUpTo(bounds.maxTable).filter(t => !excluded.includes(t));

      return {
        operator,
        type: 'mcq', // Toujours QCM pour la rapidité
        tables: allowed,
        excludeTables: excluded,
        minTable: 1,
        minNum: 1,
        ...bounds,
      };
    } else {
      // Autres opérations : les tables retirées ne valent que pour une division mêlée à la
      // multiplication
      return {
        operator,
        type: 'mcq', // Toujours QCM
        difficulty: 'medium',
        excludeTables: removedTables(operator),
        ...tableBounds(),
      };
    }
  }

  /**
   * Calculer les points avec bonus de difficulté
   */
  calculatePoints() {
    let points = 10; // Points de base

    // Bonus de série
    if (this.state.streak >= 5) points = 20;
    else if (this.state.streak >= 3) points = 15;

    // Bonus de difficulté
    const difficultyMultiplier = {
      easy: 1.0,
      medium: 1.2,
      hard: 1.5,
    };

    points = Math.round(points * difficultyMultiplier[this.difficulty]);

    return points;
  }

  /**
   * Logique spécifique après soumission de réponse
   * (la statistique de l'opération est déjà enregistrée par GameMode.recordAnswer)
   */
  onAnswerSubmitted(isCorrect, userAnswer) {
    const { operator, a, b, table, num } = this.state.currentQuestion;

    if (isCorrect) {
      // Gestion des pièces avec bonus de série
      let coinsEarned = 1; // 1 coin de base
      if (this.state.streak >= 5) coinsEarned += 1; // Bonus pour série >= 5
      if (this.state.streak >= 3) coinsEarned += 1; // Bonus pour série >= 3 (cumulatif)

      const userData = UserState.getCurrentUserData();
      userData.coins = (userData.coins || 0) + coinsEarned;
      updateCoinDisplay();

      const coinIcon = document.querySelector('.coin-count');
      if (coinIcon) showCoinGainAnimation(coinIcon);

      // Une série de bonnes réponses rend du temps
      const timeBonus = this.timeBonus();
      if (timeBonus > 0) {
        this.state.timeLeft += timeBonus;
        this.bonusTimeEarned += timeBonus;
      }

      // Mettre à jour le défi quotidien (seulement pour multiplication)
      if (operator === '×' && table !== undefined && num !== undefined) {
        updateDailyChallengeProgress(table, num);
      }
    }

    // Enregistrer dans l'historique utilisateur (borné : les compteurs portent le reste)
    const userData = UserState.getCurrentUserData();
    appendProgressHistory(userData, {
      question: `${a} ${operator} ${b} = ?`,
      correct: isCorrect,
      timestamp: Date.now(),
      mode: 'challenge',
      difficulty: this.difficulty,
      operator,
      userAnswer: userAnswer,
      correctAnswer: this.state.currentQuestion.answer,
    });

    // Sauvegarder immédiatement
    UserState.updateUserData(userData);
  }

  /**
   * Barre d'infos : score, série et chrono. Aucune barre pendant le choix de la
   * difficulté (le temps n'est pas encore connu). Le temps gagné s'ajoute au chrono
   * et s'annonce dans le retour : pas de case à part qui décalerait les tuiles.
   */
  getInfoBarData() {
    if (this.phase === 'selection') return null;
    return super.getInfoBarData();
  }

  /**
   * Feedback spécialisé pour le Challenge
   * @param {boolean} isCorrect
   * @param {*} userAnswer - Réponse choisie (fournie par GameMode.handleAnswer)
   */
  showAnswerFeedback(isCorrect, userAnswer) {
    if (!this.feedbackElement) return;

    const correctAnswer = this.state.currentQuestion.answer;

    // La bonne tuile est cochée, le choix de l'enfant reste enfoncé
    markAnswerOptions(this.optionsElement, correctAnswer, userAnswer);

    if (isCorrect) {
      this.sessionBestStreak = Math.max(this.sessionBestStreak, this.state.streak);
      this.showCorrectFeedback();
    } else {
      this.showIncorrectFeedback();
    }
  }

  /**
   * Temps rendu par la bonne réponse qui vient d'être donnée : rien, sauf quand elle
   * complète une série de TIME_BONUS_EVERY (3, 6, 9… de suite)
   * @returns {number} secondes
   */
  timeBonus() {
    const { streak } = this.state;
    if (streak <= 0 || streak % TIME_BONUS_EVERY !== 0) return 0;
    return TIME_BONUS_SECONDS.get(this.difficulty) ?? 0;
  }

  /**
   * Réponse juste : points (et temps gagné quand elle complète une série)
   */
  showCorrectFeedback() {
    const points = this.calculatePoints();
    const timeBonus = this.timeBonus();

    const message =
      timeBonus > 0
        ? getTranslation('challenge_feedback_correct_bonus', { points, timeBonus })
        : getTranslation('challenge_feedback_correct', { points });

    // Le retour s'affiche sans être lu. Le bip à chaque bonne réponse ; la voix n'encourage
    // qu'aux paliers d'une série (5, 10, 15… de suite) : un « Bravo » à chaque réponse, puis
    // la question suivante, faisait deux phrases par question dans un mode de vitesse
    this.displayFeedback(message, 'success', false);
    playSound('good');
    const { streak } = this.state;
    if (streak > 0 && streak % PRAISE_EVERY === 0) {
      this.addTimer(() => speak(getTranslation('correct')), GOOD_SOUND_MS);
    }
  }

  /**
   * Phrase dite après une erreur, affichée telle quelle : « Raté ! La bonne réponse
   * est 8. » (GameMode.speakQuestion la charge d'avance)
   * @returns {string|null}
   */
  spokenErrorText() {
    const question = this.state.currentQuestion;
    if (!question) return null;
    let message;
    if (question.type === 'true_false') {
      message =
        question.answer === true
          ? getTranslation('incorrect_answer_was_true')
          : getTranslation('incorrect_answer_was_false');
    } else {
      message = getTranslation('challenge_feedback_incorrect', { correctAnswer: question.answer });
    }
    return `${getTranslation('incorrect')} ${message}`;
  }

  /**
   * Réponse fausse : ton calme ; la bonne tuile est déjà cochée, la phrase entière est lue
   */
  showIncorrectFeedback() {
    const spoken = this.spokenErrorText();
    // Voix éteinte : le son doux d'erreur à sa place, jamais les deux
    this.playErrorSoundUnlessSpoken(spoken);
    this.displayFeedback(spoken, 'error', true);
  }

  /**
   * Affiche un retour (texte seul, sans HTML)
   * @param {string} message
   * @param {'success'|'error'} type
   * @param {boolean} [speakIt=true] - Lire le message à voix haute
   */
  displayFeedback(message, type, speakIt = true) {
    try {
      showFeedback(this.feedbackElement.id, message, type, speakIt);
    } catch {
      // Fallback sécurisé sans innerHTML
      if (setSafeFeedback !== undefined) {
        setSafeFeedback(this.feedbackElement, message, type);
      } else {
        this.feedbackElement.textContent = message;
        this.feedbackElement.className = `feedback-${type}`;
      }
    }
  }

  /** Tableau de bord : le meilleur score d'un défi terminé, dans sa difficulté et son opération */
  recordDashboardBest(userData) {
    if (!this._abandoned && this.state.questionCount > 0) {
      recordChallengeBest(userData, {
        operator: this._statsOperator ?? '×',
        difficulty: this.difficulty,
        score: this.state.score,
      });
    }
  }

  /**
   * Sauvegarder les résultats du Challenge
   */
  saveResults() {
    const userData = UserState.getCurrentUserData();
    const successRate =
      this.state.questionCount > 0
        ? Math.round((this.state.correctAnswers / this.state.questionCount) * 100)
        : 0;

    // Sauvegarder les statistiques du challenge
    if (!userData.challengeStats) userData.challengeStats = {};
    if (!userData.challengeStats[this.difficulty]) {
      userData.challengeStats[this.difficulty] = {
        bestScore: 0,
        totalPlayed: 0,
        totalCorrect: 0,
        totalQuestions: 0,
        history: [],
      };
    }

    const stats = userData.challengeStats[this.difficulty];
    stats.bestScore = Math.max(stats.bestScore, this.state.score);
    stats.totalPlayed++;
    stats.totalCorrect += this.state.correctAnswers;
    stats.totalQuestions += this.state.questionCount;

    // Ajouter la session au journal
    if (!Array.isArray(stats.history)) stats.history = [];
    stats.history.push({
      score: this.state.score,
      correct: this.state.correctAnswers,
      total: this.state.questionCount,
      successRate: successRate,
      maxStreak: this.state.streak,
      bonusTime: this.bonusTimeEarned,
      date: Date.now(),
    });

    // Conserver uniquement le Top 10 par score décroissant
    stats.history = stats.history.sort((a, b) => b.score - a.score).slice(0, 10);

    // Mettre à jour la meilleure série globale
    userData.bestStreak = Math.max(userData.bestStreak || 0, this.state.streak);

    this.recordDashboardBest(userData);

    // Sauvegarder AVANT les badges : checkAndUnlockBadge enregistre sa propre copie des
    // données ; réécrire ensuite cette copie-ci effacerait le badge tout juste gagné
    UserState.updateUserData(userData);

    // Vérifier les badges : un défi sans aucune réponse ne rapporte pas de badge
    if (this.state.questionCount > 0) {
      checkAndUnlockBadge('challenge_accepted');
    }
    if (this.state.score >= 150) {
      checkAndUnlockBadge('high_scorer');
    }

    console.log('💾 Résultats Challenge sauvegardés:', {
      difficulty: this.difficulty,
      score: this.state.score,
      successRate: successRate,
      bonusTime: this.bonusTimeEarned,
    });
  }

  /**
   * Encouragement de fin de partie selon le score
   * @param {number} [score]
   * @returns {string}
   */
  getResultMessage(score = this.state.score) {
    if (score >= 150) return getTranslation('challenge_result_message_extraordinary');
    if (score >= 100) return getTranslation('challenge_result_message_excellent');
    if (score >= 50) return getTranslation('challenge_result_message_good');
    return getTranslation('challenge_result_message_keep_practicing');
  }

  /**
   * Afficher les résultats du Challenge (slide 5). Le focus va sur la phrase
   * principale une fois l'écran affiché ; l'écran suit un changement de langue.
   */
  showResults() {
    const shown = goToSlide(5);

    const resultsScreen = document.getElementById('results');
    if (!resultsScreen) return;

    const result = {
      correct: this.state.correctAnswers,
      total: this.state.questionCount,
      score: this.state.score,
      difficulty: this.difficulty,
      bestStreak: this.sessionBestStreak,
      bonusTime: this.bonusTimeEarned,
      avatar: gameState?.avatar,
      ...this.sessionRewards(),
    };
    mountResults(resultsScreen, () => this.renderResults(result), { ready: shown });
  }

  /**
   * Écran de fin : une phrase « 7 bonnes réponses sur 10 », un encouragement, puis
   * difficulté, score, meilleure série et temps gagné. Construit à partir d'un
   * instantané : il peut être reconstruit dans une autre langue.
   * @param {Object} result
   * @returns {HTMLElement}
   */
  renderResults(result) {
    const container = document.createElement('section');
    container.className = 'results-container content-card game-results';
    container.setAttribute('aria-label', getTranslation('challenge_results_title'));

    const avatar = createAvatarPortrait(result.avatar);
    if (avatar) container.appendChild(avatar);

    container.appendChild(
      createResultsSummary({
        lead: formatCorrectCount(result.correct, result.total),
        message: this.getResultMessage(result.score),
        details: [
          getTranslation(`challenge_${result.difficulty}`),
          getTranslation('results_score', { score: result.score }),
          result.bestStreak > 0
            ? getTranslation('results_best_streak', { streak: result.bestStreak })
            : '',
          result.bonusTime > 0
            ? getTranslation('results_time_bonus', { seconds: result.bonusTime })
            : '',
        ],
      })
    );

    // Ce que la partie a rapporté : pièces, badges, défi du jour terminé
    addResultsRewards(container, result);

    container.appendChild(
      createResultsActions([
        {
          label: getTranslation('play_again'),
          action: 'play-again',
          primary: true,
          onActivate: async () => {
            try {
              const mod = await import('../mode-orchestrator.js');
              await mod.setGameMode?.('challenge');
            } catch (err) {
              console.error('Unable to restart Challenge via orchestrator:', err);
            }
          },
        },
        {
          label: getTranslation('back_to_home'),
          action: 'back-to-home',
          onActivate: () => goToSlide(1),
        },
        ...this.badgesButtons(result.badges),
      ])
    );

    return container;
  }

  /**
   * Lire la bonne réponse ne coûte pas de temps : le décompte s'arrête après une erreur,
   * le temps que l'explication soit dite en entier, puis repart avec la question suivante
   * (onWrongAnswerResume).
   */
  onWrongAnswerPause() {
    if (!this.timerInterval) return;
    clearInterval(this.timerInterval);
    this.intervals.delete(this.timerInterval);
    this.timerInterval = null;
  }

  /** Question suivante après une erreur : le décompte repart, sauf pendant la question de sortie */
  onWrongAnswerResume() {
    if (this._askingToLeave) {
      this._countdownHeld = true;
      return;
    }
    if (this.state.isActive && this.state.timeLeft > 0 && !this.timerInterval) this.startTimer();
  }

  /**
   * Nettoyage spécifique au Challenge
   */
  cleanup() {
    super.cleanup();

    // Nettoyer le timer spécifique
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  /**
   * Arrêt spécifique
   */
  onStop() {
    // Nettoyer le timer
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  /**
   * Vérification personnalisée pour continuer
   */
  shouldContinue() {
    // Le temps est le principal limitant
    if (this.state.timeLeft <= 0) {
      return false;
    }

    // Limite de questions très élevée (rarement atteinte)
    if (this.state.questionCount >= this.config.maxQuestions) {
      return false;
    }

    return this.state.isActive;
  }
}

// Export ES6 pur
export default ChallengeMode;
// Start/stop wrappers to manage a single instance (for orchestrator/slide stops)
let _challengeModeInstance = null;
export function startChallengeMode() {
  if (_challengeModeInstance) _challengeModeInstance.stop();
  _challengeModeInstance = new ChallengeMode();
  // start() rattrape et signale ses propres erreurs
  void _challengeModeInstance.start();
}
export function stopChallengeMode() {
  if (_challengeModeInstance) {
    _challengeModeInstance.stop();
    _challengeModeInstance = null;
  }
}
export function refreshChallengeTexts() {
  _challengeModeInstance?.refreshTexts?.();
}
