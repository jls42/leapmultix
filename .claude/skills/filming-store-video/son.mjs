// Le son de la vidéo de la fiche : Chrome sans fenêtre ne s'enregistre pas, mais le tournage
// note chaque son que le jeu joue (sons.json : fichier, instant, volume, arrêt). La piste se
// refait de ce relevé : les mêmes fichiers, aux mêmes instants, au même volume, coupés là où
// le jeu les a coupés. Rien d'autre n'est ajouté, sauf la voix off que le propriétaire demande
// (VOIX_OFF de monter.mjs), posée là où le jeu ne parle pas.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, parse } from 'node:path';

/** De combien un extrait peut s'allonger pour ne pas couper une phrase ou un bruitage (s) */
// Une phrase se rattrape plus loin après l'extrait (le bravo qui suit la réponse) qu'avant (la
// question qui la précède) : remonter de plus ferait entrer la phrase du coup d'avant
const REACH = { before: 1.3, after: 2, effect: 0.45 };
/** Silence gardé avant et après un son rattrapé */
const MARGIN = 0.06;
/** Sous cette durée, un bout de son coupé par un bord ne s'entend que comme un claquement */
const TOO_SHORT = 0.15;
const CUT_FADE = 0.04;
const STOP_FADE = 0.015;

const endOf = sound => sound.t + sound.seconds;
const reachOf = (sound, side) => (sound.clip ? REACH[side] : REACH.effect);

/** Ce qui s'entend vraiment : un fichier connu, du volume, plus qu'un déblocage muet */
export function audible(sounds = []) {
  return sounds.filter(
    sound => (sound.clip || sound.game) && sound.volume > 0 && sound.seconds > 0.05
  );
}

/**
 * L'extrait, élargi jusqu'au début et à la fin des sons que ses bords couperaient, quand il
 * suffit de peu ; un son trop long pour être rattrapé (une boucle, une longue phrase) reste
 * coupé, avec un fondu.
 * @param {{scene: string, start: number, seconds: number}} cut
 * @param {Object[]} sounds - Sons de la scène
 * @param {number} takeEnd - Fin de la prise, en secondes
 */
export function wholeSounds(cut, sounds, takeEnd) {
  const heard = audible(sounds);
  const end = cut.start + cut.seconds;
  const starts = heard
    .filter(s => s.t < cut.start && endOf(s) > cut.start + TOO_SHORT)
    .filter(s => cut.start - s.t + MARGIN <= reachOf(s, 'before'))
    .map(s => s.t - MARGIN);
  const ends = heard
    .filter(s => s.t < end - TOO_SHORT && endOf(s) > end)
    .filter(s => endOf(s) - end + MARGIN <= reachOf(s, 'after'))
    .map(s => endOf(s) + MARGIN);
  const start = Math.max(Math.min(cut.start, ...starts), 0.1);
  const stop = Math.min(Math.max(end, ...ends), takeEnd - 0.05);
  return { ...cut, start, seconds: Math.round((stop - start) * 100) / 100 };
}

/** Ce qu'un extrait garde d'un son : son début et sa fin dans la prise, et les bords qui le coupent */
function partOf(sound, cut) {
  const from = Math.max(sound.t, cut.start);
  const to = Math.min(endOf(sound), cut.start + cut.seconds);
  const cutIn = from > sound.t + 0.01;
  const cutOut = to < endOf(sound) - 0.01;
  return { from, to, cutIn, cutOut };
}

/** Ce morceau ne s'entend pas : hors de l'extrait, trop court, ou phrase coupée par un bord */
function isDropped(sound, { from, to, cutIn, cutOut }) {
  const cutByEdge = cutIn || cutOut;
  if (to - from <= 0.02) return true;
  if (cutByEdge && to - from < TOO_SHORT) return true;
  // Un bout de phrase (« …saie encore ! ») est pire qu'un silence : une phrase que le bord de
  // l'extrait couperait, et qu'il n'a pas pu rattraper, ne s'entend pas du tout
  return cutByEdge && Boolean(sound.clip);
}

/** Le morceau d'un son qui tombe dans un extrait, placé dans la vidéo ; null s'il n'y est pas */
function pieceOf(sound, cut, offset) {
  const part = partOf(sound, cut);
  if (isDropped(sound, part)) return null;
  const { from, to, cutIn, cutOut } = part;
  return {
    scene: cut.scene,
    file: sound.clip ?? sound.game,
    clip: Boolean(sound.clip),
    at: Math.round((offset + from - cut.start) * 1000) / 1000,
    seconds: Math.round((to - from) * 1000) / 1000,
    skip: Math.round((sound.from + (from - sound.t) * (sound.rate ?? 1)) * 1000) / 1000,
    volume: sound.volume,
    loop: Boolean(sound.loop),
    cutIn,
    cutOut,
    // Arrêté par le jeu avant sa fin (la phrase suivante part, le joueur répond)
    stopped: !cutOut && sound.end !== 'fini',
  };
}

/**
 * Les morceaux de son de toute la vidéo, dans l'ordre des extraits.
 * @param {{scene: string, start: number, seconds: number}[]} cuts
 * @param {Map<string, {sounds: Object[]}>} heard - Par scène, ce que le tournage a entendu
 */
export function piecesOf(cuts, heard) {
  let offset = 0;
  return cuts.flatMap(cut => {
    const pieces = audible(heard.get(cut.scene)?.sounds)
      .map(sound => pieceOf(sound, cut, offset))
      .filter(Boolean);
    offset += cut.seconds;
    return pieces;
  });
}

/** Une ligne par extrait : ce qu'on y entend, et ce qu'un bord coupe */
export function describe(cuts, pieces) {
  return cuts.map((cut, i) => {
    const mine = pieces.filter(piece => !piece.over && pieceIn(piece, cuts, i));
    const voices = mine.filter(piece => piece.clip).length;
    const cutOnes = mine.filter(piece => piece.cutIn || piece.cutOut).length;
    const cutNote = cutOnes ? `, ${cutOnes} coupé(s) par un bord` : '';
    return `${mine.length - voices} sons, ${voices} voix${cutNote}`;
  });
}

function pieceIn(piece, cuts, index) {
  const before = cuts.slice(0, index).reduce((sum, cut) => sum + cut.seconds, 0);
  return piece.at >= before - 0.001 && piece.at < before + cuts[index].seconds;
}

/** Le filtre ffmpeg d'un morceau : volume du jeu, fondus aux coupes, place dans la vidéo */
function chainOf(piece, index) {
  const steps = [
    'aresample=48000',
    'aformat=sample_fmts=fltp:channel_layouts=stereo',
    `volume=${piece.volume}`,
  ];
  if (piece.cutIn) steps.push(`afade=t=in:st=0:d=${CUT_FADE}`);
  const fade = piece.cutOut ? CUT_FADE : STOP_FADE;
  if (piece.cutOut || piece.stopped) {
    steps.push(`afade=t=out:st=${Math.max(piece.seconds - fade, 0).toFixed(3)}:d=${fade}`);
  }
  steps.push(`adelay=${Math.round(piece.at * 1000)}:all=1`);
  return `[${index + 1}:a]${steps.join(',')}[a${index}]`;
}

/**
 * Écrit la piste (WAV, 48 kHz, stéréo) de la durée de la vidéo.
 * @param {Object[]} pieces - Morceaux de piecesOf
 * @param {(piece: Object) => string} pathOf - Chemin du fichier d'un morceau
 * @param {number} seconds - Durée de la vidéo
 * @param {string} output
 */
export function writeTrack(pieces, pathOf, seconds, output) {
  const silence = ['-f', 'lavfi', '-t', seconds.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo'];
  const inputs = pieces.flatMap(piece => [
    ...(piece.loop ? ['-stream_loop', '-1'] : []),
    '-ss',
    piece.skip.toFixed(3),
    '-t',
    piece.seconds.toFixed(3),
    '-i',
    pathOf(piece),
  ]);
  const chains = pieces.map(chainOf);
  const labels = pieces.map((_, i) => `[a${i}]`).join('');
  // normalize=0 : chaque son garde son volume ; le limiteur ne sert que si plusieurs se cumulent
  const mix = `[0:a]${labels}amix=inputs=${pieces.length + 1}:normalize=0:duration=first,alimiter=limit=0.97[out]`;
  const graph = [...chains, mix].join(';');
  execFileSync(
    'ffmpeg',
    ['-loglevel', 'error', '-y', ...silence, ...inputs, '-filter_complex', graph].concat([
      '-map',
      '[out]',
      '-c:a',
      'pcm_s16le',
      output,
    ]),
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );
}

/* --- Voix off --- */

/** Silence avant la voix off d'un extrait, et entre elle et la voix du jeu qui suit (s) */
const OVER_LEAD = 0.15;
const OVER_GAP = 0.2;
const FRAME = 1 / 30;

/**
 * Les phrases de voix off d'une langue : `<dossier>/<langue>/<scène>.wav` (ou .mp3), et
 * `carton` pour le carton de fin. Rend, par nom, le fichier et sa durée.
 * @param {string|null|undefined|false} dir
 * @param {string} lang
 */
export function readVoiceOver(dir, lang) {
  const folder = dir ? join(dir, lang) : null;
  const overs = new Map();
  if (!folder || !existsSync(folder)) return overs;
  for (const name of readdirSync(folder).filter(file => /\.(?:wav|mp3)$/.test(file))) {
    const file = join(folder, name);
    const probe = ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file];
    overs.set(parse(name).name, { file, seconds: Number(execFileSync('ffprobe', probe)) });
  }
  return overs;
}

const overPiece = (over, at) => ({
  scene: 'voix off',
  file: over.file,
  over: true,
  clip: false,
  at: Math.round(at * 1000) / 1000,
  seconds: Math.round(over.seconds * 1000) / 1000,
  skip: 0,
  volume: 1,
  loop: false,
  cutIn: false,
  cutOut: false,
  stopped: false,
});

/**
 * Pose la voix off : chaque phrase au début de l'extrait de sa scène. Si la voix du jeu
 * reprendrait avant la fin de la phrase, l'extrait commence plus tôt dans sa prise.
 * @param {Object[]} cuts - Extraits du montage
 * @param {Map<string, {sounds: Object[]}>|null} heard - Sons du tournage ; null : vidéo muette
 * @param {Map<string, {file: string, seconds: number}>} overs - Phrases de readVoiceOver
 * @returns {{cuts: Object[], pieces: Object[], cardSeconds: number, notes: string[]}}
 */
export function voiceOver(cuts, heard, overs) {
  if (!heard) return { cuts, pieces: [], cardSeconds: 0, notes: [] };
  const placed = cuts.map(cut => ({ ...cut }));
  const notes = [];
  const offsetOf = index => placed.slice(0, index).reduce((sum, cut) => sum + cut.seconds, 0);
  const anchors = [...overs.keys()]
    .map(name => [name, placed.findIndex(cut => cut.scene === name)])
    .filter(([, index]) => index >= 0);
  for (const [name, index] of anchors) {
    const start = offsetOf(index) + OVER_LEAD;
    const next = piecesOf(placed, heard).find(piece => piece.clip && piece.at >= offsetOf(index));
    const missing = next ? start + overs.get(name).seconds + OVER_GAP - next.at : 0;
    if (missing <= 0) continue;
    const cut = placed.at(index);
    const added = Math.min(Math.ceil(missing / FRAME) * FRAME, Math.max(cut.start - 0.1, 0));
    cut.start -= added;
    cut.seconds = Math.round((cut.seconds + added) / FRAME) * FRAME;
    if (added < missing)
      notes.push(`voix off « ${name} » : ${(missing - added).toFixed(2)} s sur la voix du jeu`);
  }
  const gamePieces = piecesOf(placed, heard);
  const overPieces = anchors.map(([name, index]) =>
    overPiece(overs.get(name), offsetOf(index) + OVER_LEAD)
  );
  const card = overs.get('carton');
  if (card) overPieces.push(overPiece(card, offsetOf(placed.length) + 0.3));
  return {
    cuts: placed,
    pieces: [...gamePieces, ...overPieces],
    cardSeconds: card ? card.seconds + 0.8 : 0,
    notes,
  };
}
