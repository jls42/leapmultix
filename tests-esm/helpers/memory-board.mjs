/**
 * Tests de bout en bout : le plateau de MultiMemory joué au clavier. Le jeu dit chaque geste à
 * sa zone d'annonce (la place visée, la carte retournée, la paire trouvée ou non) : le test
 * attend ces mots, jamais une durée.
 */
import fs from 'node:fs';
import { inSequence } from '../../scripts/lib/in-sequence.cjs';

const TEXTS = JSON.parse(fs.readFileSync('assets/translations/fr.json', 'utf8')).arcade.multiMemory;
const OUTCOMES = [TEXTS.match, TEXTS.mismatch];
const PLACE = /^Ligne (\d+), colonne (\d+)/;
// Bien au-delà de la seconde où deux cartes restent visibles : une machine chargée attend, elle
// n'échoue pas
const PATIENCE = { timeout: 15000 };

/** Relève tout ce que dit le jeu, dans globalThis.heard */
async function listen(page) {
  await page.evaluate(() => {
    const announcer = document.querySelector('.multimemory-announcer');
    globalThis.heard = [];
    new MutationObserver(records => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) globalThis.heard.push(node.textContent);
      }
    }).observe(announcer, { childList: true });
  });
}

/** Appuie sur une touche, et rend la première annonce qui suit */
async function pressAndHear(page, key) {
  const before = await page.evaluate(() => globalThis.heard.length);
  await page.keyboard.press(key);
  const said = await page.waitForFunction(n => globalThis.heard[n], PATIENCE, before);
  return said.jsonValue();
}

/** Déplace le curseur d'une carte, et rend la place annoncée (la même au bord du plateau) */
async function move(page, key) {
  const [, row, col] = PLACE.exec(await pressAndHear(page, key)).map(Number);
  return { row, col };
}

/** Va au bout du plateau dans une direction, et rend la place atteinte */
async function moveToEdge(page, key) {
  const from = await move(page, key);
  const to = await move(page, key);
  return from.row === to.row && from.col === to.col ? to : moveToEdge(page, key);
}

/**
 * Avance vers une carte jamais visitée : le long de la rangée, puis sur celle du dessus, en sens
 * inverse
 * @param {{row: number, col: number, key: string}} place - key : sens de la marche
 * @returns {Promise<{row: number, col: number, key: string}>}
 */
async function moveOn(page, { col, key }) {
  const next = await move(page, key);
  if (next.col !== col) return { ...next, key };
  const back = key === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
  return { ...(await move(page, 'ArrowUp')), key: back };
}

/**
 * Retourne des cartes toutes différentes, depuis le coin du bas, une rangée après l'autre
 * @param {import('puppeteer').Page} page - Partie de MultiMemory lancée, en français
 * @param {number} count - Nombre de cartes à retourner
 * @returns {Promise<{size: number, places: string[], contents: string[]}>} size : cartes du
 *   plateau ; places : « rangée,colonne » de chaque carte ; contents : ce que chacune porte
 */
export async function flipCards(page, count) {
  await page.focus('#multimemory-canvas');
  await listen(page);
  await moveToEdge(page, 'ArrowRight');
  const corner = await moveToEdge(page, 'ArrowDown');
  let place = { ...corner, key: 'ArrowLeft' };
  const places = [];
  const contents = [];
  await inSequence(
    Array.from({ length: count }, (_, i) => i),
    async i => {
      if (i > 0) place = await moveOn(page, place);
      places.push(`${place.row},${place.col}`);
      const said = await pressAndHear(page, 'Enter');
      // Une carte déjà visible ne se retourne pas : le jeu redit sa place
      if (!PLACE.test(said)) contents.push(said);
      // La seconde carte d'un essai : le plateau attend le verdict avant d'en accepter une autre
      if (i % 2 === 1) {
        await page.waitForFunction(
          outcomes => outcomes.includes(globalThis.heard.at(-1)),
          PATIENCE,
          OUTCOMES
        );
      }
    }
  );
  // Vrai pour une grille pleine, comme celle de 12 cartes : une dernière rangée incomplète ferait
  // échouer le test, jamais passer à tort
  return { size: corner.row * corner.col, places, contents };
}
