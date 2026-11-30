/* eslint-env jest, node */
/**
 * Lancement de MultiTurbo depuis le menu de l'Arcade (startTurboArcade) : écran du jeu,
 * minuteur du niveau, partie dans l'opération du joueur, consigne selon l'appareil, rangée
 * qui attend le premier geste, « Abandonner » (écran de fin avec le score), Accueil (partie
 * rendue sans écran de fin), relance (l'ancienne partie rendue d'abord). La partie est la
 * vraie : elle se joue ici au clavier, et sa voie se lit dans l'annonce de la route.
 */
import { describe, test, expect, jest } from '@jest/globals';
import {
  FR,
  showArcadeGameOver,
  launchBench,
  commonLaunchTests,
} from './helpers/board-game-launch.mjs';

const { startTurboArcade, TurboGame, GATE_POINTS } = await import('../js/arcade-multiturbo.js');

const bench = launchBench('multiturbo');
const { board, press, instructions } = bench;
// Niveau Difficile : une rangée met 3,5 s ; avec le retour d'une rangée ratée et le calcul
// complet, chaque essai est fini en 6 s
const TRY_MS = 6000;

describe('MultiTurbo : lancement depuis le menu de l’Arcade', () => {
  commonLaunchTests({
    mode: 'multiturbo',
    start: startTurboArcade,
    Game: TurboGame,
    bench,
    touchKey: 'arcade_turbo_instructions_touch',
    // La rangée est prête dès le lancement
    ready: () => undefined,
    // Trois voies à tous les niveaux : la flèche droite envoie la voiture dans la troisième
    second: () => /^Voie 3\s: \d+/,
  });

  test('la consigne à la souris, au milieu de la route ; trois portes prêtes tout de suite', () => {
    startTurboArcade();
    expect(instructions()).toBe(FR.arcade_turbo_instructions_desktop);
    expect(document.querySelector('.game-instructions').dataset.placement).toBe('middle');
    expect(board().dataset.turboGates.split(',')).toHaveLength(3);
    expect(board().dataset.turboLane).toBe('1');
  });

  test('la rangée attend le premier geste : rien n’arrive tant que le joueur ne fait rien', () => {
    const right = jest.spyOn(TurboGame.prototype, 'onRight');
    const wrong = jest.spyOn(TurboGame.prototype, 'onWrong');
    startTurboArcade();
    const gates = board().dataset.turboGates;
    jest.advanceTimersByTime(20000);
    expect(right).not.toHaveBeenCalled();
    expect(wrong).not.toHaveBeenCalled();
    expect(board().dataset.turboGates).toBe(gates);
  });

  test('la boucle du jeu fait descendre la rangée, image après image', () => {
    const step = jest.spyOn(TurboGame.prototype, 'step');
    const arrived = jest.spyOn(TurboGame.prototype, 'publish');
    startTurboArcade();
    press('ArrowLeft');
    arrived.mockClear();
    jest.advanceTimersByTime(400);
    expect(step.mock.calls.length).toBeGreaterThan(5);
    expect(step.mock.calls.reduce((total, [dt]) => total + dt, 0)).toBeGreaterThan(200);
    // La rangée arrive toute seule, au bout du temps du niveau
    expect(arrived).not.toHaveBeenCalled();
    jest.advanceTimersByTime(TRY_MS);
    expect(arrived).toHaveBeenCalled();
  });

  test('« Abandonner » : la partie est rendue, l’écran de fin montre son score', () => {
    const right = jest.spyOn(TurboGame.prototype, 'onRight');
    startTurboArcade();
    // Une voie après l'autre, turbo quand il existe : la bonne porte finit par passer (deux
    // mauvaises au plus, qui ne coûtent rien à zéro point)
    for (let attempt = 0; attempt < 9 && right.mock.calls.length === 0; attempt++) {
      press('ArrowLeft');
      press('ArrowLeft');
      for (let lane = 0; lane < attempt % 3; lane++) press('ArrowRight');
      press('ArrowUp');
      // Jusqu'à la bonne porte, pas plus loin : la rangée suivante descendrait toute seule
      for (let time = 0; time < TRY_MS && right.mock.calls.length === 0; time += 50) {
        jest.advanceTimersByTime(50);
      }
    }
    expect(right).toHaveBeenCalledTimes(1);
    expect(document.getElementById('multiturbo-info-score').textContent).toBe('100');
    const cleanup = jest.spyOn(TurboGame.prototype, 'cleanup');
    document.getElementById('multiturbo-abandon-btn').click();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(showArcadeGameOver).toHaveBeenCalledWith(GATE_POINTS);
  });
});
