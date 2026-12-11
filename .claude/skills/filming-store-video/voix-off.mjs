// Voix off des vidéos de la fiche, là où le jeu ne parle pas : l'accueil, le menu Arcade et le
// carton de fin. Toute vidéo de la fiche en a une (SKILL.md). Même voix que le jeu dans chaque
// langue (scripts/voice/voices.json). Appel payant : accord du propriétaire et plafond.
//   node --env-file=<.env des voix> .claude/skills/filming-store-video/voix-off.mjs <langue> --max-total-chars <n>
//   … voix-off.mjs <langue> --dry-run              (sans appel : phrases et caractères à payer)
//   … voix-off.mjs <langue> --seulement accueil     (ces phrases seules, séparées par des virgules)
//   … voix-off.mjs <langue> --dossier <dossier>     (ailleurs que analysis/video-fiche/voix-off)
// Le brut va dans <dossier>/<langue>/, le coût dans son journal.jsonl. Un brut déjà là n'est pas
// refait : le déplacer (par exemple dans <dossier>/avant-<langue>-1/) pour le refaire. Chaque
// brut est ensuite préparé pour le montage dans <dossier>/pret/<langue>/<phrase>.wav : silences
// du bord retirés, 48 kHz mono, niveau moyen ramené à -19 dB (les voix du jeu sont vers -20,6
// dB). Montage : VOIX_OFF=<dossier>/pret.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { createElevenLabs } from '../../../scripts/voice/providers/elevenlabs.mjs';
import { createGoogle } from '../../../scripts/voice/providers/google.mjs';

const REPO = resolve(import.meta.dirname, '../../..');
const VOICES = new Map(
  Object.entries(JSON.parse(readFileSync(join(REPO, 'scripts/voice/voices.json'), 'utf8')))
);

// Une phrase par moment sans parole. Ni « meilleur », ni « gratuit », ni invitation à installer
// (règles de Google pour la vidéo). Le nom du jeu s'écrit dans l'alphabet de la langue quand la
// voix le lit mal en lettres latines : Whisper le dit (hindi : लीपमल्टिक्स).
export const LINES = new Map([
  [
    'fr',
    [
      ['accueil', 'Bienvenue dans LeapMultix !'],
      ['arcade-menu', 'Sept jeux d’arcade pour s’entraîner en s’amusant !'],
      ['carton', 'LeapMultix : les tables et le calcul mental, de six à douze ans.'],
    ],
  ],
  [
    'en',
    [
      ['accueil', 'Welcome to LeapMultix!'],
      ['arcade-menu', 'Seven arcade games to practise while having fun!'],
      ['carton', 'LeapMultix: times tables and mental maths, for ages six to twelve.'],
    ],
  ],
  [
    'es',
    [
      ['accueil', '¡Te damos la bienvenida a LeapMultix!'],
      ['arcade-menu', '¡Siete juegos de arcade para practicar divirtiéndote!'],
      ['carton', 'LeapMultix: tablas y cálculo mental, de seis a doce años.'],
    ],
  ],
  [
    'pt',
    [
      ['accueil', 'Boas-vindas ao LeapMultix!'],
      ['arcade-menu', 'Sete jogos de arcade para praticar se divertindo!'],
      ['carton', 'LeapMultix: tabuadas e cálculo mental, de seis a doze anos.'],
    ],
  ],
  [
    'de',
    [
      ['accueil', 'Willkommen bei LeapMultix!'],
      ['arcade-menu', 'Sieben Arcade-Spiele, um spielerisch zu üben!'],
      ['carton', 'LeapMultix: Einmaleins und Kopfrechnen für Sechs- bis Zwölfjährige.'],
    ],
  ],
  [
    'it',
    [
      ['accueil', 'Benvenuti in LeapMultix!'],
      ['arcade-menu', 'Sette giochi arcade per allenarsi divertendosi!'],
      ['carton', 'LeapMultix: tabelline e calcolo mentale, dai sei ai dodici anni.'],
    ],
  ],
  [
    'ja',
    [
      ['accueil', 'LeapMultixへようこそ！'],
      ['arcade-menu', 'たのしく練習できるアーケードゲームが七つ！'],
      ['carton', 'LeapMultix：六歳から十二歳の九九と暗算。'],
    ],
  ],
  [
    'ko',
    [
      ['accueil', 'LeapMultix에 오신 것을 환영해요!'],
      ['arcade-menu', '재미있게 연습하는 아케이드 게임 일곱 가지!'],
      ['carton', 'LeapMultix: 여섯 살부터 열두 살까지, 구구단과 암산.'],
    ],
  ],
  [
    'ar',
    [
      ['accueil', 'مَرْحَبًا بِكُمْ فِي LeapMultix!'],
      ['arcade-menu', 'سَبْعُ أَلْعَابِ أَرْكِيد لِلتَّدَرُّبِ مَعَ الْمَرَح!'],
      [
        'carton',
        'LeapMultix: جَدْوَلُ الضَّرْبِ وَالْحِسَابُ الذِّهْنِيُّ، مِنْ سِنِّ السَّادِسَةِ إِلَى الثَّانِيَةَ عَشْرَةَ.',
      ],
    ],
  ],
  [
    'hi',
    [
      ['accueil', 'लीपमल्टिक्स में आपका स्वागत है!'],
      ['arcade-menu', 'मज़े-मज़े में अभ्यास करने के लिए सात आर्केड गेम!'],
      ['carton', 'LeapMultix: छह से बारह साल के बच्चों के लिए पहाड़े और मानसिक गणित।'],
    ],
  ],
]);

const TRIM =
  'silenceremove=start_periods=1:start_threshold=-40dB:start_silence=0.05,areverse,' +
  'silenceremove=start_periods=1:start_threshold=-40dB:start_silence=0.05,areverse';
const TARGET_DB = -19;

/** Valeur d'une option `--nom valeur`, ou null */
const option = name => {
  const at = process.argv.indexOf(name);
  return at === -1 ? null : (process.argv.at(at + 1) ?? null);
};

/** Niveau moyen d'un fichier, en dB (ffmpeg volumedetect) */
function meanVolume(file) {
  const args = ['-nostats', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'];
  const log = spawnSync('ffmpeg', args, { encoding: 'utf8' }).stderr;
  const found = /mean_volume: (-?[\d.]+) dB/.exec(log);
  if (!found) throw new Error(`niveau illisible : ${file}`);
  return Number(found[1]);
}

/** Brut → phrase prête pour le montage (bords sans silence, 48 kHz mono, -19 dB de moyenne) */
function prepare(source, target) {
  const trimmed = `${target}.tmp.wav`;
  const ffmpeg = args => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);
  ffmpeg(['-i', source, '-af', TRIM, '-ar', '48000', '-ac', '1', trimmed]);
  const mean = meanVolume(trimmed);
  const gain = (TARGET_DB - mean).toFixed(2);
  ffmpeg([
    '-i',
    trimmed,
    '-af',
    `volume=${gain}dB`,
    '-ar',
    '48000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    target,
  ]);
  rmSync(trimmed);
  return { mean, gain };
}

/** Synthèse des phrases manquantes, chacune notée dans le journal dès sa réception */
async function synthesizeAll(voice, todo, raw, ext) {
  const provider =
    voice.provider === 'elevenlabs'
      ? createElevenLabs({ apiKey: process.env.ELEVENLABS_API_KEY })
      : createGoogle({ apiKey: process.env.GOOGLE_TTS_API_KEY });
  for (const [id, text] of todo) {
    const { audio, cost } = await provider.synthesize({ text, voice });
    writeFileSync(join(raw, `${id}.${ext}`), audio);
    const line = JSON.stringify({
      id,
      text,
      cost,
      chars: text.length,
      at: new Date().toISOString(),
    });
    appendFileSync(join(raw, 'journal.jsonl'), `${line}\n`);
    console.log(`${id} : ${audio.length} octets${cost === null ? '' : `, ${cost} crédits`}`);
  }
}

const lang = process.argv.at(2);
const voice = VOICES.get(lang);
const lines = LINES.get(lang);
if (!voice || !lines) throw new Error(`langue : ${[...LINES.keys()].join(', ')}`);
const folder = resolve(option('--dossier') ?? join(REPO, 'analysis/video-fiche/voix-off'));
const raw = join(folder, lang);
const ready = join(folder, 'pret', lang);
const ext = voice.sourceFormat.startsWith('mp3') ? 'mp3' : 'wav';
const only = option('--seulement')?.split(',') ?? null;
const chosen = lines.filter(([id]) => !only || only.includes(id));
const todo = chosen.filter(([id]) => !existsSync(join(raw, `${id}.${ext}`)));
const chars = todo.reduce((sum, [, text]) => sum + text.length, 0);
console.log(
  `${lang} (${voice.version}, ${voice.provider}) : ${todo.length} phrases à payer, ${chars} caractères`
);
if (process.argv.includes('--dry-run')) process.exit(0);

if (todo.length) {
  const ceiling = Number(option('--max-total-chars'));
  if (!(ceiling > 0))
    throw new Error('appel payant : --max-total-chars <plafond accordé> obligatoire');
  if (chars > ceiling) throw new Error(`${chars} caractères, au-delà du plafond de ${ceiling}`);
  mkdirSync(raw, { recursive: true });
  await synthesizeAll(voice, todo, raw, ext);
}
mkdirSync(ready, { recursive: true });
for (const [id] of chosen) {
  const source = join(raw, `${id}.${ext}`);
  if (!existsSync(source)) continue;
  const { mean, gain } = prepare(source, join(ready, `${id}.wav`));
  console.log(`prête : ${join(ready, `${id}.wav`)} (moyenne ${mean} dB, gain ${gain} dB)`);
}
