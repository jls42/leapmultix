// Captures d'écran de la fiche Google Play : Chrome sans fenêtre ouvre le jeu que l'appli
// embarque, va à chaque écran et le photographie, en portrait, aux trois formats de la fiche.
//   node .claude/skills/capturing-store-screenshots/capturer.mjs <sortie> <fr|en|es> [nom…]
// Un nom est un format (telephone, tablette-7, tablette-10) ou un écran (01-accueil…
// 13-multiturbo) ; sans nom, tout est pris. Sorties : <sortie>/<langue>/<format>/<écran>.png.
// Le site capturé, le joueur et la langue viennent de base.mjs du skill filming-store-video
// (RACINE=<dossier> pour un autre site ; il range les clips de voix que le jeu joue dans son
// dossier de prises, PRISES=<dossier> pour un autre). TURBO_MS : attente avant la capture de
// MultiTurbo.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import {
  BOARD,
  PLAYERS,
  RACINE,
  REPO,
  arcadeQuestion,
  boardBox,
  clickNow,
  home,
  launchArcade,
  open,
  wait,
} from '../filming-store-video/base.mjs';
import { explained } from '../filming-store-video/modes.mjs';

const require = createRequire(import.meta.url);
const { inSequence } = require(join(REPO, 'scripts/lib/in-sequence.cjs'));

/** Fenêtre en points et densité : l'image fait largeur × densité sur hauteur × densité */
const FORMATS = new Map([
  ['telephone', { width: 432, height: 768, dpr: 2.5 }], // 1080 × 1920 (9:16)
  ['tablette-7', { width: 600, height: 960, dpr: 2 }], // 1200 × 1920
  ['tablette-10', { width: 800, height: 1280, dpr: 2 }], // 1600 × 2560
]);

/** Le temps qu'un écran finisse de se poser avant la photo */
const SETTLE_MS = 700;
/** Un jeu d'Arcade se photographie 2,5 s après son lancement, sans y avoir joué */
const GAME_MS = 2500;
/** MultiTurbo : après le geste, le temps que les portes arrivent à mi-route */
const TURBO_MS = Number(process.env.TURBO_MS || 2600);
const TURBO_BOARD = '#multiturbo-canvas';
const ACTIVE = '.slide.active-slide';

/** L'accueil du joueur : aucun mode à ouvrir */
async function modeless(page, url) {
  await home(page, url);
  await wait(SETTLE_MS);
}

/** Un mode ouvert depuis l'accueil, puis ce qu'il reste à faire pour arriver à l'écran */
function modeScreen(mode, after) {
  return async (page, url) => {
    await home(page, url);
    await clickNow(page, `.mode-btn[data-mode="${mode}"]`);
    await wait(900);
    await after?.(page);
    await wait(SETTLE_MS);
  };
}

/** Un jeu d'Arcade lancé depuis l'accueil, puis le geste à montrer s'il y en a un */
function gameScreen(game, after) {
  return async (page, url) => {
    await home(page, url);
    await launchArcade(page, game);
    await wait(GAME_MS);
    await after?.(page);
  };
}

/** Quiz : répond jusqu'à se tromper, pour montrer l'explication de l'erreur */
async function untilMistake(page, left = 12) {
  if (left === 0) throw new Error('aucune erreur en douze réponses');
  await clickNow(page, `${ACTIVE} .option:not(:disabled)`);
  await wait(500);
  if (await explained(page)) return;
  await wait(1600);
  await untilMistake(page, left - 1);
}

async function openFirstTable(page) {
  await clickNow(page, `${ACTIVE} .discovery-container button`);
  await wait(800);
}

/** Défi : le premier niveau, puis le compte à rebours du départ */
async function startChallenge(page) {
  await clickNow(page, '.difficulty-options button');
  await wait(4500);
}

/** Ce que MultiTurbo publie sur son plateau : le nombre de chaque porte, la voie de la voiture */
function turboRoad(page) {
  return page.$eval(TURBO_BOARD, canvas => ({
    gates: (canvas.dataset.turboGates ?? '').split(',').map(text => text.trim()),
    car: Number(canvas.dataset.turboLane),
  }));
}

/**
 * MultiTurbo : la voiture va dans la voie de la bonne réponse (le premier geste fait partir la
 * rangée de portes), puis on attend que les portes soient à mi-route.
 */
async function driveToAnswer(page) {
  const question = await arcadeQuestion(page);
  const road = await turboRoad(page);
  const lane = road.gates.indexOf(String(question.answer));
  if (lane < 0) throw new Error(`aucune porte ne porte la réponse de « ${question.text} »`);
  const box = await boardBox(page, TURBO_BOARD);
  const tapLane = at =>
    page.touchscreen.tap(box.left + (box.width * (at + 0.5)) / 3, box.top + box.height / 2);
  // Un toucher sur la voie où la voiture est déjà lancerait le turbo : passer par une voisine
  if (road.car === lane) {
    await tapLane(lane === 0 ? 1 : lane - 1);
    await wait(200);
  }
  await tapLane(lane);
  await wait(TURBO_MS);
}

/** Les écrans, sous leur nom de fichier : comment y aller, et ce qui doit s'y voir */
const SCREENS = new Map([
  ['01-accueil', { reach: modeless, shows: '.mode-btn[data-mode="quiz"]' }],
  [
    '02-quiz-erreur',
    { reach: modeScreen('quiz', untilMistake), shows: `${ACTIVE} .feedback-explain` },
  ],
  ['03-aventure-menu', { reach: modeScreen('adventure'), shows: `${ACTIVE} .level-card` }],
  ['04-arcade-menu', { reach: modeScreen('arcade'), shows: '.arcade-game-card' }],
  ['05-multimiam', { reach: gameScreen('multimiam'), shows: BOARD }],
  ['06-multipop', { reach: gameScreen('multipop'), shows: BOARD }],
  ['07-multigoal', { reach: gameScreen('multigoal'), shows: BOARD }],
  ['08-multimemory', { reach: gameScreen('multimemory'), shows: BOARD }],
  [
    '09-decouverte-table',
    { reach: modeScreen('discovery', openFirstTable), shows: `${ACTIVE} .carousel-item` },
  ],
  [
    '10-defi-question',
    { reach: modeScreen('challenge', startChallenge), shows: `${ACTIVE} .option` },
  ],
  ['11-invasion', { reach: gameScreen('invasion'), shows: BOARD }],
  ['12-multisnake', { reach: gameScreen('multisnake'), shows: BOARD }],
  ['13-multiturbo', { reach: gameScreen('multiturbo', driveToAnswer), shows: TURBO_BOARD }],
]);

/** Refuse la photo d'un écran qui n'est pas celui attendu */
async function mustShow(page, selector) {
  const visible = await page.evaluate(
    sel => [...document.querySelectorAll(sel)].some(el => el.offsetParent !== null),
    selector
  );
  if (!visible) throw new Error(`écran attendu absent (${selector})`);
}

/** Une capture ; rend le nom de l'écran s'il a échoué, sinon null. */
async function capture(session, dir, [name, screen]) {
  try {
    await screen.reach(session.page, session.url);
    await mustShow(session.page, screen.shows);
    await session.page.screenshot({ path: join(dir, `${name}.png`) });
    console.log(name.padEnd(22), 'prise');
    return null;
  } catch (error) {
    // Un écran qui n'arrive pas ne doit pas arrêter les autres : il est compté et nommé à la fin
    console.log(name.padEnd(22), 'ÉCHEC', error.message.split('\n')[0]);
    return name;
  }
}

/** Les écrans demandés à un format, dans une fenêtre ouverte pour lui ; rend ce qui a échoué. */
async function captureFormat(out, lang, [format, view], screens) {
  const dir = join(out, lang, format);
  mkdirSync(dir, { recursive: true });
  console.log(`== ${lang} ${format} : ${view.width * view.dpr} × ${view.height * view.dpr}`);
  const session = await open(lang, view);
  try {
    const failed = await inSequence(screens, screen => capture(session, dir, screen));
    if (session.problems.length) console.log('erreurs de page :', session.problems.slice(0, 3));
    return failed.filter(Boolean).map(name => `${format}/${name}`);
  } finally {
    await session.close();
  }
}

/** Les entrées d'une liste que les noms demandés désignent ; toutes si aucun ne la vise. */
function chosen(all, names) {
  const picked = [...all].filter(([name]) => names.includes(name));
  return picked.length ? picked : [...all];
}

function usage(message) {
  console.error(message);
  console.error('capturer.mjs <sortie> <fr|en|es> [format ou écran…]');
  console.error(`formats : ${[...FORMATS.keys()].join(' ')}`);
  console.error(`écrans : ${[...SCREENS.keys()].join(' ')}`);
  process.exit(2);
}

const [out, lang, ...names] = process.argv.slice(2);
if (!out || !PLAYERS.has(lang)) usage('dossier de sortie et langue attendus');
const unknown = names.filter(name => !FORMATS.has(name) && !SCREENS.has(name));
if (unknown.length) usage(`nom inconnu : ${unknown.join(', ')}`);

console.log(`site capturé : ${RACINE}`);
const screens = chosen(SCREENS, names);
const failed = await inSequence(chosen(FORMATS, names), format =>
  captureFormat(resolve(out), lang, format, screens)
);
if (failed.flat().length) {
  console.log(`à refaire : ${failed.flat().join(', ')}`);
  process.exitCode = 1;
}
