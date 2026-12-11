// Montage de la vidéo de la fiche Play Store : un extrait par scène, coupé autour des moments
// marqués au tournage, mis bout à bout, puis le carton de fin.
//   node .claude/skills/filming-store-video/monter.mjs <langue>  (fr en es pt de it ja ko ar hi)
// Lit analysis/video-fiche/prises/<langue>/, écrit analysis/video-fiche/sorties/
// (PRISES=<dossier> et SORTIES=<dossier> pour d'autres endroits). Si le tournage a noté les
// sons du jeu (sons.json), la vidéo a leur piste : les extraits s'allongent alors de peu, pour
// ne pas couper une phrase de la voix (SANS_SON=1 : la vidéo muette, aux durées du plan).
// VOIX_OFF=<dossier> : une voix off posée là où le jeu ne parle pas, depuis
// <dossier>/<langue>/<scène>.wav (au début de l'extrait de la scène) et carton.wav.
// Google ne lit toute seule que les 30 premières secondes, sans le son : l'accueil et les jeux
// d'Arcade passent donc d'abord, le carton en dernier.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer';
import { APP_REPO, OUTPUTS, RACINE, REPO, TAKES } from './base.mjs';
import { describe, readVoiceOver, voiceOver, wholeSounds, writeTrack } from './son.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const [lang = 'fr'] = process.argv.slice(2);
const takes = join(TAKES, lang);

const first = (marks, name) => marks.find(m => m.name === name);
const last = (marks, name) => marks.findLast(m => m.name === name);
const firstSum = (marks, name) =>
  marks.find(m => m.name === name && m.kind === 'calcul') ?? first(marks, name);

/** Extrait autour d'une marque : `before` secondes avant, `after` secondes après. */
function around(name, before, after, pick = first) {
  return marks => {
    const mark = pick(marks, name);
    return mark ? { start: mark.t - before, end: mark.t + after } : null;
  };
}

/** Les sons d'une prise qui disent une faute ou une vie perdue, comme des marques `perd` */
function lostSounds(sounds = []) {
  return sounds
    .filter(sound => /(?:vie-perdue|erreur)\.wav$/.test(sound.game ?? ''))
    .map(sound => ({ name: 'perd', t: sound.t }));
}

/** Jeu d'Arcade : l'extrait qui montre le plus de bonnes réponses, sans faute ni ami. */
function bestWin(before, after) {
  return (marks, sounds) => {
    const within = (m, win) => m.t > win.t - before && m.t < win.t + after;
    const bad = [...marks.filter(m => ['perd', 'ami'].includes(m.name)), ...lostSounds(sounds)];
    const spoiled = win => bad.some(m => within(m, win));
    const wins = marks.filter(m => m.name === 'gagne' && m.t - before >= 0.15 && !spoiled(m));
    const count = win => marks.filter(m => m.name === 'gagne' && within(m, win)).length;
    const best = wins.toSorted((a, b) => count(b) - count(a))[0];
    return best ? { start: best.t - before, end: best.t + after } : null;
  };
}

/** MultiMemory : les deux cartes retournées d'une paire trouvée, puis le bravo. */
function pairFound(marks) {
  const pair = marks.find(m => m.name === 'paire' && m.voulue) ?? first(marks, 'paire');
  if (!pair) return null;
  const flips = marks.filter(m => m.name === 'carte' && m.t < pair.t).slice(-2);
  return { start: flips[0].t - 0.65, end: pair.t + 0.75 };
}

// L'ordre et les durées se règlent ici : la scène, puis les secondes avant et après son moment
const PLAN = [
  ['accueil', around('quiz', 2.4, 0.2)],
  ['quiz', around('bonne', 1.6, 0.8, firstSum)],
  ['decouverte', around('calcul', 1.1, 1.7)],
  ['arcade-menu', around('ouvre', 1.4, 1.0)],
  ['multipop', bestWin(1.9, 0.6)],
  ['multigoal', bestWin(1.9, 0.6)],
  ['multiturbo', bestWin(1.9, 0.6)],
  ['invasion', bestWin(1.9, 0.6)],
  ['multimiam', bestWin(2.0, 0.5)],
  ['multisnake', bestWin(1.9, 0.6)],
  ['multimemory', pairFound],
  ['defi', around('reponse', 1.3, 0.8)],
  ['chrono', around('valide', 1.5, 0.7)],
  ['aventure', around('niveau', 1.6, 0.9)],
  ['quiz', around('erreur', 1.2, 2.0, last)],
];
const CARD_SECONDS = 2.5;
const FPS = 30;

function run(command, args) {
  return execFileSync(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
}

/** L'image du carton : l'en-tête de la fiche dans le dépôt de l'appli, sinon la carte du site */
function cardArt() {
  const header = join(APP_REPO, 'store/entete-source-3840x2160.png');
  return existsSync(header) ? header : join(REPO, 'assets/social/leapmultix-social-card.webp');
}

/** Photographie le carton de fin dans la langue (carton.html). */
async function shootCard(file) {
  const address = new URL(pathToFileURL(join(HERE, 'carton.html')));
  address.searchParams.set('lang', lang);
  address.searchParams.set('image', pathToFileURL(cardArt()).href);
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--allow-file-access-from-files'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
    await page.goto(address.href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const ready = await page.evaluate(
      () =>
        document.getElementById('art').naturalWidth > 0 && document.fonts.check('700 62px Baloo2')
    );
    if (!ready) throw new Error("carton : l'image ou la police n'est pas arrivée");
    await page.screenshot({ path: file });
  } finally {
    await browser.close();
  }
}

/**
 * Les extraits du plan, bornés à leur prise : scène, début et durée en secondes. Avec les sons
 * du tournage, un extrait va jusqu'au bout des sons que son bord couperait de peu.
 */
function cutsOf(journal, heard) {
  return PLAN.map(([scene, pick]) => {
    const marks = journal.get(scene);
    const picked = marks && pick(marks, heard?.get(scene)?.sounds);
    if (!picked) throw new Error(`pas d'extrait pour ${scene} : refilmer la scène`);
    const takeEnd = marks.at(-1).t;
    const start = Math.max(picked.start, 0.1);
    const end = Math.min(picked.end, takeEnd - 0.05);
    const planned = { scene, start, seconds: Math.round((end - start) * 100) / 100 };
    const cut = heard ? wholeSounds(planned, heard.get(scene)?.sounds, takeEnd) : planned;
    // Un nombre entier d'images : la durée de l'image est alors celle que suit la piste son
    return { ...cut, seconds: Math.round(cut.seconds * FPS) / FPS };
  });
}

/** Ce que le tournage a entendu, par scène ; null sans relevé (ancien tournage) ou sur demande */
function readHeard() {
  const file = join(takes, 'sons.json');
  if (process.env.SANS_SON || !existsSync(file)) return null;
  return new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8'))));
}

/** Crête d'un fichier son, en dB (0 : le plus fort possible sans saturer) */
function peakOf(file) {
  // ffmpeg écrit sa mesure sur la sortie d'erreur
  const { stderr } = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'],
    { encoding: 'utf8' }
  );
  const peak = /max_volume: (-?[\d.]+) dB/.exec(stderr);
  if (!peak) throw new Error(`crête illisible : ${file}`);
  return Number(peak[1]);
}

/**
 * Pose la piste des sons du jeu sur la vidéo muette (image recopiée telle quelle). Toute la
 * piste monte du même nombre de dB, jusqu'à une crête de -1,5 dB : les sons gardent entre eux
 * les volumes du jeu, et la vidéo n'est pas plus faible que ses voisines.
 */
function addSound(output, pieces, seconds) {
  const track = join(OUTPUTS, `piste-${lang}.wav`);
  const pathOf = piece => (piece.over ? piece.file : join(piece.clip ? takes : RACINE, piece.file));
  writeTrack(pieces, pathOf, seconds, track);
  writeFileSync(join(OUTPUTS, `piste-${lang}.json`), JSON.stringify({ seconds, pieces }, null, 1));
  const silent = join(OUTPUTS, `muette-${lang}.mp4`);
  renameSync(output, silent);
  const gain = Math.max(0, -1.5 - peakOf(track));
  const audio = `-af volume=${gain.toFixed(1)}dB -c:v copy -c:a aac -b:a 192k -movflags +faststart`;
  run('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-i',
    silent,
    '-i',
    track,
    ...audio.split(' '),
    output,
  ]);
  console.log(`son : ${pieces.length} morceaux, piste montée de ${gain.toFixed(1)} dB`);
}

/** Met bout à bout les extraits et le carton : un seul encodage, 1920 × 1080 à 30 images/s. */
function assemble(cuts, card, cardSeconds, output) {
  // Chaque extrait fait exactement son nombre d'images (la dernière se répète s'il en manque
  // une) : sans cela, l'arrondi de chaque extrait décale peu à peu l'image de la piste son
  const inputs = cuts.flatMap(cut => [
    '-ss',
    cut.start.toFixed(3),
    '-t',
    (cut.seconds + 0.5).toFixed(3),
    '-i',
    join(takes, `${cut.scene}.webm`),
  ]);
  inputs.push('-loop', '1', '-framerate', String(FPS), '-t', cardSeconds.toFixed(3), '-i', card);
  const shape = 'scale=1920:1080:flags=lanczos,setsar=1,format=yuv420p';
  const exact = cut =>
    `fps=${FPS},tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${Math.round(cut.seconds * FPS)},setpts=PTS-STARTPTS`;
  const chains = cuts.map((cut, i) => `[${i}:v]${exact(cut)},${shape}[v${i}]`);
  chains.push(`[${cuts.length}:v]fps=${FPS},${shape},fade=t=in:st=0:d=0.3[v${cuts.length}]`);
  const labels = chains.map((_, i) => `[v${i}]`).join('');
  const graph = `${chains.join(';')};${labels}concat=n=${chains.length}:v=1:a=0[out]`;
  const encoding = '-c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p -r 30 -movflags +faststart';
  const graphArgs = ['-filter_complex', graph, '-map', '[out]'];
  run('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    ...inputs,
    ...graphArgs,
    ...encoding.split(' '),
    output,
  ]);
}

/** Les planches de contrôle : deux images par seconde, 32 par planche (lisible d'un regard). */
function contactSheets(output, seconds) {
  const sheets = Math.ceil((seconds * 2) / 32);
  return Array.from({ length: sheets }, (_, i) => {
    const sheet = join(OUTPUTS, `planche-${lang}-${i + 1}.jpg`);
    const frames = `select='between(n,${i * 32},${i * 32 + 31})'`;
    const filter = `fps=2,${frames},scale=480:-1,tile=8x4`;
    run(
      'ffmpeg',
      ['-loglevel', 'error', '-y', '-i', output, '-vf', filter].concat([
        '-frames:v',
        '1',
        '-q:v',
        '3',
        sheet,
      ])
    );
    return sheet;
  });
}

mkdirSync(OUTPUTS, { recursive: true });
const journal = new Map(
  Object.entries(JSON.parse(readFileSync(join(takes, 'journal.json'), 'utf8')))
);
const heard = readHeard();
const overs = readVoiceOver(heard && process.env.VOIX_OFF, lang);
const voiced = voiceOver(cutsOf(journal, heard), heard, overs);
const { cuts, pieces } = voiced;
const total = cuts.reduce((sum, cut) => sum + cut.seconds, 0);
// Le carton dure le temps de sa phrase, quand la voix off en a une
const cardSeconds = Math.round(Math.max(CARD_SECONDS, voiced.cardSeconds) * FPS) / FPS;
const heardLines = heard ? describe(cuts, pieces) : [];
let at = 0;
for (const [i, cut] of cuts.entries()) {
  const from = `de ${cut.start.toFixed(2)} s`.padEnd(13);
  const place = `à ${at.toFixed(1)} s`.padEnd(9);
  console.log(
    cut.scene.padEnd(12),
    from,
    `${cut.seconds.toFixed(2)} s`,
    place,
    heardLines.at(i) ?? ''
  );
  at += cut.seconds;
}
console.log(
  'carton'.padEnd(12),
  ''.padEnd(13),
  `${cardSeconds.toFixed(2)} s`,
  `à ${at.toFixed(1)} s`
);
for (const note of voiced.notes) console.log(note);
const card = join(OUTPUTS, `carton-${lang}.png`);
await shootCard(card);
const output = join(OUTPUTS, `leapmultix-${lang}.mp4`);
assemble(cuts, card, cardSeconds, output);
if (heard) addSound(output, pieces, total + cardSeconds);
const probe = run(
  'ffprobe',
  ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0'].concat(output)
);
console.log(
  `durée prévue ${(total + cardSeconds).toFixed(1)} s, mesurée ${Number(probe).toFixed(1)} s`
);
console.log(output);
for (const sheet of contactSheets(output, total + cardSeconds)) console.log(sheet);
