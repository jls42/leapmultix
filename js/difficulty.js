// difficulty.js - Gestion centralisée des niveaux de difficulté (LeapMultix)
// Ce module fournit les paramètres pour chaque niveau, selon le plan validé.
// Toute modification doit être justifiée et documentée.
//
// Les nombres des questions suivent le niveau dans les quatre opérations : les tables en ×
// (tables), les plages facile, moyenne et difficile des opérations en +, − et ÷
// (questionDifficulty, lue par generateQuestion). Le niveau moyen garde les plages moyennes,
// celles de tous les niveaux avant octobre 2026.
//
// Durée d'une partie d'Arcade : timeSeconds (1 min, 1 min 30, 2 min : au-delà, un enfant
// décroche avant la fin, vu en novembre 2026) ; MultiMemory, où l'on retourne toute une grille,
// garde memorySeconds (2, 3 et 5 min, ses durées d'avant).
//
// Rythme de l'Arcade : une vague de MultiInvaders met waveSeconds à descendre jusqu'à la
// fusée, sur tous les écrans ; le serpent de MultiSnake avance d'une case toutes les
// snakeStepMs au départ (sur ordinateur) ; monstersUp monstres de MultiPop sortent ensemble et
// restent monsterSeconds, puis de moins en moins à chaque bonne réponse, jusqu'à monsterFastest
// fois ce temps ; personne de tapé à temps, monsterRetry dit ce qui revient (même sortie, mêmes
// monstres dans d'autres terriers, ou sortie neuve : js/multipop-engine.js). Débutant plus lent
// et plus stable depuis décembre 2026 (un adulte trouvait que les monstres changeaient de tête
// et de nombre trop vite) ; la cage de MultiGoal porte goalTargets cibles et son gardien avance
// de keeperSpeed largeurs de cage par seconde ; une rangée de portes de MultiTurbo met
// laneSeconds à descendre jusqu'à la voiture (plus long que les monstres de MultiPop : il faut
// lire trois nombres puis déplacer la voiture, et le turbo évite l'attente à qui a trouvé).
// Les monstres de MultiMiam suivent le niveau dans js/multimiam-engine.js (ghostsOfLevel).

const DIFFICULTY_SETTINGS = {
  debutant: {
    label: 'Débutant',
    timeSeconds: 60, // 1 min
    memorySeconds: 120, // 2 min
    penalty: 50,
    waveSeconds: 60,
    snakeStepMs: 500,
    monstersUp: 3,
    monsterSeconds: 4,
    monsterFastest: 0.75,
    monsterRetry: 'same',
    goalTargets: 3,
    keeperSpeed: 0.22,
    laneSeconds: 6,
    tables: [2, 3, 4, 5],
    questionDifficulty: 'easy',
    distractorDistance: 'far',
    pairs: 4,
  },
  moyen: {
    label: 'Moyen',
    timeSeconds: 90, // 1 min 30
    memorySeconds: 180, // 3 min
    penalty: 75,
    waveSeconds: 40,
    snakeStepMs: 400,
    monstersUp: 4,
    monsterSeconds: 2.5,
    monsterFastest: 0.6,
    monsterRetry: 'move',
    goalTargets: 4,
    keeperSpeed: 0.35,
    laneSeconds: 4.5,
    tables: [2, 3, 4, 5, 6, 7, 8],
    questionDifficulty: 'medium',
    distractorDistance: 'medium',
    pairs: 6,
  },
  difficile: {
    label: 'Difficile',
    timeSeconds: 120, // 2 min
    memorySeconds: 300, // 5 min
    penalty: 100,
    waveSeconds: 25,
    snakeStepMs: 320,
    monstersUp: 5,
    monsterSeconds: 1.8,
    monsterFastest: 0.6,
    monsterRetry: 'fresh',
    goalTargets: 6,
    keeperSpeed: 0.5,
    laneSeconds: 3.5,
    tables: [2, 3, 4, 5, 6, 7, 8, 9, 10], // pondération à gérer plus tard
    questionDifficulty: 'hard',
    distractorDistance: 'close',
    pairs: 8,
  },
};

/**
 * Nom d'un niveau, alias compris : 'debutant', 'moyen' ou 'difficile' (Moyen si inconnu)
 * @param {string} level - 'debutant'/'facile'/'easy', 'moyen'/'medium', 'difficile'/'hard'
 * @returns {'debutant'|'moyen'|'difficile'}
 */
function difficultyKey(level) {
  const lvl = String(level ?? '')
    .toLowerCase()
    .trim();
  if (['debutant', 'facile', 'easy'].includes(lvl)) return 'debutant';
  if (['difficile', 'hard'].includes(lvl)) return 'difficile';
  return 'moyen';
}

/**
 * Récupère les paramètres pour un niveau donné, avec alias supportés.
 * @param {string} level - 'debutant'/'facile'/'easy', 'moyen'/'medium', 'difficile'/'hard'
 * @returns {object} Paramètres du niveau
 */
function getDifficultySettings(level) {
  return DIFFICULTY_SETTINGS[difficultyKey(level)];
}

export { difficultyKey, getDifficultySettings, DIFFICULTY_SETTINGS };
