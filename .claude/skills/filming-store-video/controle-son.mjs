// Contrôle de la piste son d'une vidéo montée, avant toute publication : chaque son attendu
// (piste-<langue>.json, écrit par le montage) s'entend-il à sa place, le reste est-il du
// silence, et la vidéo a-t-elle sa voix off, dont celle de l'accueil, qui la fait commencer en
// parlant ? Sortie « CONFORME » (code 0) ou « ÉCHEC » et la liste des écarts (code 1).
//   node .claude/skills/filming-store-video/controle-son.mjs <vidéo.mp4> <piste.json> [décalage en s]
// Le décalage sert à prouver le contrôle : une piste décalée d'une seconde doit le faire échouer.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from 'node:path';

const [video, plan, shift = '0'] = process.argv.slice(2);
if (!video || !plan)
  throw new Error('usage : controle-son.mjs <vidéo.mp4> <piste.json> [décalage]');
const RATE = 16000;
const probe = stream =>
  execFileSync('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    stream,
    '-show_entries',
    'stream=codec_name,duration',
    '-of',
    'csv=p=0',
    video,
  ])
    .toString()
    .trim();
const pcm = [
  '-loglevel',
  'error',
  '-i',
  video,
  '-ac',
  '1',
  '-ar',
  String(RATE),
  '-f',
  's16le',
  '-',
];
const raw = execFileSync('ffmpeg', pcm, { maxBuffer: 256 << 20 });
const samples = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
const { seconds, pieces } = JSON.parse(readFileSync(plan, 'utf8'));
const offset = Number(shift);

/** Niveau moyen entre deux instants, en dB */
const db = (from, to) => {
  const a = Math.max(0, Math.round((from + offset) * RATE));
  const b = Math.min(samples.length, Math.round((to + offset) * RATE));
  if (b <= a) return -Infinity;
  let sum = 0;
  for (const value of samples.subarray(a, b)) sum += (value / 32768) ** 2;
  return 10 * Math.log10(sum / (b - a) + 1e-12);
};

let peak = 0;
for (const value of samples) peak = Math.max(peak, Math.abs(value));
const [vCodec, vSeconds] = probe('v:0').split(',');
const [aCodec, aSeconds] = probe('a:0').split(',');
console.log(
  `image ${vCodec} ${Number(vSeconds).toFixed(2)} s ; son ${aCodec} ${Number(aSeconds).toFixed(2)} s ; ` +
    `prévu ${seconds.toFixed(2)} s ; crête ${(20 * Math.log10(peak / 32768)).toFixed(1)} dB`
);

const problems = [];
if (Math.abs(Number(vSeconds) - Number(aSeconds)) > 0.08)
  problems.push('durées image et son différentes');
if (peak >= 32760) problems.push('saturation');

// 0. La voix off est là : toute vidéo de la fiche en a une, et commence par celle de l'accueil
const overs = pieces.filter(piece => piece.over).map(piece => parse(piece.file).name);
if (!overs.length) problems.push('aucune voix off (VOIX_OFF au montage)');
else if (!overs.includes('accueil')) problems.push('pas de voix off sur l’accueil');
console.log(`voix off : ${overs.join(', ') || 'aucune'}`);

// 1. Chaque morceau attendu s'entend
for (const piece of pieces) {
  const level = db(piece.at + 0.01, piece.at + piece.seconds);
  if (level < -50)
    problems.push(`muet : ${piece.file} attendu à ${piece.at} s (${level.toFixed(0)} dB)`);
}
// 2. L'attaque de chaque morceau isolé tombe à l'instant prévu : silence juste avant, son juste après
const sorted = pieces.toSorted((a, b) => a.at - b.at);
let attacks = 0;
for (const [i, piece] of sorted.entries()) {
  const quietBefore = sorted.slice(0, i).every(other => other.at + other.seconds < piece.at - 0.2);
  if (!quietBefore || piece.cutIn || piece.at < 0.25) continue;
  attacks++;
  const before = db(piece.at - 0.18, piece.at - 0.03);
  // Un clip de voix commence par 0,15 s de silence (réglage des voix) : fenêtre plus longue
  const after = db(piece.at, piece.at + (piece.clip || piece.over ? 0.45 : 0.15));
  if (before > -55)
    problems.push(`du son avant ${piece.file} à ${piece.at} s (${before.toFixed(0)} dB)`);
  if (after < -50)
    problems.push(`attaque absente : ${piece.file} à ${piece.at} s (${after.toFixed(0)} dB)`);
}
// 3. Les silences prévus (plus de 0,3 s sans aucun morceau) sont des silences
let cursor = 0;
let silences = 0;
for (const piece of [...sorted, { at: seconds, seconds: 0 }]) {
  if (piece.at - cursor > 0.3) {
    silences++;
    const level = db(cursor + 0.1, piece.at - 0.05);
    if (level > -60) {
      problems.push(
        `son imprévu entre ${cursor.toFixed(2)} et ${piece.at.toFixed(2)} s (${level.toFixed(0)} dB)`
      );
    }
  }
  cursor = Math.max(cursor, piece.at + piece.seconds);
}
const voices = pieces.filter(piece => piece.clip).length;
console.log(
  `${pieces.length} morceaux (${voices} de voix), ${attacks} attaques contrôlées, ${silences} silences contrôlés`
);
console.log(
  problems.length
    ? `ÉCHEC : ${problems.length}\n  ${problems.slice(0, 12).join('\n  ')}`
    : 'CONFORME'
);
process.exitCode = problems.length ? 1 : 0;
