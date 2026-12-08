/**
 * @jest-environment node
 */
/* eslint-env jest, node */
/**
 * Lecture littérale des clips (scripts/voice/literal_transcribe.py) : modèle chargé à un commit
 * fixé, sans conversion ni code distants ; décodage CTC par le vrai jeton blanc du modèle ;
 * silence mis autour de chaque clip ; trames du remplissage coupées ; lots repris en moitiés
 * quand la carte manque de mémoire ; reprise d'une sortie interrompue. Le script Python est rejoué avec de faux modules (torch,
 * transformers, huggingface_hub), sur le modèle de whisper-transcribe.esm.test.mjs.
 */
import { describe, test, expect } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const VOICE_DIR = path.resolve('scripts/voice');
const REVISION = '017225bb128a6b1c6de9d58391f891908d69bc7b';
const REPO = 'auteur/modele-ctc';

/**
 * Lance un programme Python d'essai, qui reçoit le dossier des scripts de voix puis ses arguments
 * @param {string} program
 * @param {...string} args
 * @returns {{status: number, stdout: string, stderr: string}}
 */
function python(program, ...args) {
  // -B : aucun __pycache__ laissé dans scripts/voice
  return spawnSync('python3', ['-I', '-B', '-c', program, VOICE_DIR, ...args], {
    encoding: 'utf8',
  });
}

/** Le même, qui doit réussir ; rend ce que le programme a imprimé, lu en JSON */
function pythonJson(program, ...args) {
  const result = python(program, ...args);
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}

/**
 * Faux Hub : chaque lecture note ses options. Le vocabulaire donne exprès l'identifiant 0 à une
 * vraie lettre (« お », comme le modèle japonais) et le dernier au blanc « [PAD] ».
 */
const FAKE_HUB = `
import json, os, sys, tempfile, types
calls = []
vocab_file = os.path.join(tempfile.mkdtemp(), "vocab.json")
with open(vocab_file, "w", encoding="utf-8") as handle:
    json.dump({"お": 0, "に": 1, "|": 2, "[UNK]": 3, "[PAD]": 4, "だ": 5}, handle)
hub = types.ModuleType("huggingface_hub")
def hf_hub_download(repo, filename, **options):
    calls.append({"call": "vocab", "repo": repo, "file": filename, **options})
    return vocab_file
hub.hf_hub_download = hf_hub_download
class Extractor:
    @classmethod
    def from_pretrained(cls, repo, **options):
        calls.append({"call": "extractor", "repo": repo, **options})
        return cls()
class Model:
    config = types.SimpleNamespace(pad_token_id=4, conv_kernel=[10, 3], conv_stride=[5, 2])
    @classmethod
    def from_pretrained(cls, repo, **options):
        calls.append({"call": "model", "repo": repo, **options})
        return cls()
    def to(self, device):
        calls.append({"call": "to", "device": device})
        return self
    def eval(self):
        return self
transformers = types.ModuleType("transformers")
transformers.Wav2Vec2FeatureExtractor = Extractor
transformers.Wav2Vec2ForCTC = Model
torch = types.ModuleType("torch")
torch.cuda = types.SimpleNamespace(is_available=lambda: False, empty_cache=lambda: calls.append({"call": "empty_cache"}))
numpy = types.ModuleType("numpy")
numpy.float32 = "float32"
numpy.zeros = lambda size, dtype=None: [0.0] * size
numpy.concatenate = lambda parts: [value for part in parts for value in part]
sys.modules.update(huggingface_hub=hub, transformers=transformers, torch=torch, numpy=numpy)
sys.path.insert(0, sys.argv[1])
import literal_transcribe as lt
`;

/** load_reader(dépôt, commit, poids) : appels reçus par le faux Hub, et ce que le lecteur en tire */
function loadReader(weights) {
  const program = `${FAKE_HUB}
os.environ.pop("DISABLE_SAFETENSORS_CONVERSION", None)
reader = lt.load_reader(sys.argv[2], sys.argv[3], sys.argv[4], "auto")
print(json.dumps({
    "calls": calls,
    "blank": reader.blank,
    "device": reader.device,
    "written": lt.written([0, 0, 4, 0, 2, 2, 1, 3, 4, 4, 1], reader),
    "conversion": os.environ.get("DISABLE_SAFETENSORS_CONVERSION"),
}))
`;
  return pythonJson(program, REPO, REVISION, weights);
}

describe('Chargement du modèle littéral', () => {
  const safe = loadReader('safetensors');
  const pickled = loadReader('pickle');
  const callNamed = (run, name) => run.calls.find(call => call.call === name);

  test('vocabulaire, extracteur et poids : les trois lectures du Hub portent le commit fixé', () => {
    for (const name of ['vocab', 'extractor', 'model']) {
      expect(callNamed(safe, name)).toMatchObject({ repo: REPO, revision: REVISION });
    }
    expect(callNamed(safe, 'vocab').file).toBe('vocab.json');
  });

  test('aucun code distant, aucun dépickleur libre, aucune conversion faite ailleurs', () => {
    for (const run of [safe, pickled]) {
      for (const call of run.calls) expect(call).not.toHaveProperty('trust_remote_code');
      expect(callNamed(run, 'model').weights_only).toBe(true);
      expect(run.conversion).toBe('1');
    }
  });

  test('safetensors exigé, sans repli silencieux ; --weights pickle lit le .bin du commit', () => {
    expect(callNamed(safe, 'model').use_safetensors).toBe(true);
    expect(callNamed(pickled, 'model').use_safetensors).toBe(false);
  });

  test('le blanc du CTC est le jeton de remplissage du modèle, pas l’identifiant 0', () => {
    // Identifiants : お 0, に 1, | 2, [UNK] 3, [PAD] 4. Le prototype cherchait « <pad> » par
    // son nom et retombait sur 0 : « お » n'était jamais écrit en japonais.
    expect(safe.blank).toBe(4);
    expect(safe.written).toBe('おお にに');
    expect(safe.device).toBe('cpu');
  });
});

/** parse_args avec de vrais fichiers ; rend le code de sortie et le message */
function parseArgs(work, overrides = {}) {
  const options = {
    '--list': path.join(work, 'clips.tsv'),
    '--out': path.join(work, 'literal.jsonl'),
    '--repo': REPO,
    '--revision': REVISION,
    ...overrides,
  };
  const program = `
import json, sys
sys.path.insert(0, sys.argv[1])
import literal_transcribe as lt
args = lt.parse_args(sys.argv[2:])
print(json.dumps({
    "rows": [[key, sha, str(file)] for key, sha, file in lt.read_list(args.list)],
    "pad": args.pad_seconds,
}))
`;
  return python(program, ...Object.entries(options).flat());
}

describe('Arguments et liste des clips', () => {
  const SHA = 'a'.repeat(64);
  let work;
  let clip;

  /** Dossier de travail neuf, avec un clip et la liste donnée */
  function workWith(lines) {
    work = fs.mkdtempSync(path.join(os.tmpdir(), 'literal-args-'));
    clip = path.join(work, 'abc123.mp3');
    fs.writeFileSync(clip, 'mp3');
    fs.writeFileSync(path.join(work, 'clips.tsv'), lines(clip).join('\n'));
    return work;
  }
  const valid = file => [`abc123\t${SHA}\t${file}`];

  test('une liste bien formée est lue, chemins résolus', () => {
    const result = parseArgs(workWith(valid));
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout).rows).toEqual([['abc123', SHA, fs.realpathSync(clip)]]);
    // Sans --pad-seconds : 0,5 s de silence de chaque côté
    expect(JSON.parse(result.stdout).pad).toBe(0.5);
  });

  test('une branche ou un commit abrégé est refusé : le modèle ne se charge qu’à un commit complet', () => {
    for (const revision of ['main', REVISION.slice(0, 12), 'refs/pr/2']) {
      const result = parseArgs(workWith(valid), { '--revision': revision });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('commit complet attendu');
    }
  });

  test('un silence démesuré est refusé', () => {
    for (const seconds of ['-1', '6']) {
      const result = parseArgs(workWith(valid), { '--pad-seconds': seconds });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('--pad-seconds : de 0 à 5 secondes');
    }
    expect(parseArgs(workWith(valid), { '--pad-seconds': '0' }).status).toBe(0);
  });

  test('un dépôt mal écrit est refusé', () => {
    const result = parseArgs(workWith(valid), { '--repo': '../ailleurs' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('« auteur/modèle » attendu');
  });

  test('un fichier de la liste hors des dossiers permis, ou qui n’est pas un .mp3, est refusé', () => {
    const outside = parseArgs(workWith(() => [`abc123\t${SHA}\t/usr/share/abc123.mp3`]));
    expect(outside.status).not.toBe(0);
    expect(outside.stderr).toContain('hors des dossiers');
    const other = parseArgs(workWith(file => [`abc123\t${SHA}\t${file.replace('.mp3', '.txt')}`]));
    expect(other.status).not.toBe(0);
    expect(other.stderr).toContain('fichier .mp3 introuvable');
  });

  test('une ligne mal formée arrête le script, avec son numéro', () => {
    const short = parseArgs(workWith(file => [...valid(file), `abc123\t${file}`]));
    expect(short.stderr).toContain('ligne 2 : empreinte, sha256 et fichier attendus');
    const badSha = parseArgs(workWith(file => [`abc123\tpas-un-sha\t${file}`]));
    expect(badSha.stderr).toContain('ligne 1 : empreinte ou sha256 mal formé');
    const badKey = parseArgs(workWith(file => [`../abc\t${SHA}\t${file}`]));
    expect(badKey.stderr).toContain('ligne 1 : empreinte ou sha256 mal formé');
  });
});

/**
 * Lecture rejouée avec un faux modèle : reprise, ordre des lots, trames du remplissage,
 * mémoire de la carte pleine. Le son d'un faux clip est une liste dont la longueur vient de
 * son nom (« a-40.mp3 » : 40 échantillons) ; le poids de son fichier, lui, ne suit pas
 * exactement sa durée, comme pour de vrais clips.
 */
const READING = `${FAKE_HUB}
from pathlib import Path
work = Path(tempfile.mkdtemp())
MODEL = "auteur/modele-ctc@" + "0" * 40
sha = lambda key: (key * 64)[:64]

# Reprise : une ligne du même modèle, du même sha256 et du même silence compte, pas les autres
out = work / "literal.jsonl"
line = lambda key, sha256, model, pad: json.dumps({"key": key, "sha256": sha256, "model": model, "pad": pad, "heard": "x"}) + "\\n"
out.write_text(
    line("a", sha("a"), MODEL, 0.5)
    + line("b", sha("b"), "autre@" + "1" * 40, 0.5)
    + line("c", "ancien", MODEL, 0.5)
    + line("d", sha("d"), MODEL, 0)
)
# Clé → (poids du fichier, échantillons) : « c » pèse moins que « d » mais dure plus
clips = {"a": (5, 40), "b": (3, 50), "c": (1, 30), "d": (2, 20), "e": (4, 60)}
rows = []
for key, (weight, samples) in clips.items():
    file = work / f"{key}-{samples}.mp3"
    file.write_bytes(b"x" * weight)
    rows.append((key, sha(key), file))
todo = lt.pending(rows, lt.done_pairs(out, MODEL, 0.5))

# Faux modèle : chaque trame vaut « に » ; au-delà du vrai son, il invente « だ » (remplissage)
class Tensor:
    def __init__(self, rows): self.rows = rows
    def to(self, device): return self
    def argmax(self, axis): return self
    def cpu(self): return self
    def tolist(self): return self.rows
class NoGrad:
    def __enter__(self): return self
    def __exit__(self, *error): return False
batches = []
def extractor(sounds, **options):
    return types.SimpleNamespace(input_values=Tensor([len(sound) for sound in sounds]), attention_mask=Tensor(None))
def model(values, attention_mask=None):
    lengths = values.rows
    batches.append(lengths)
    if fail_above is not None and len(lengths) > fail_above:
        raise RuntimeError(failure)
    frames = lt.frame_count(max(lengths), Model.config)
    return types.SimpleNamespace(logits=Tensor(
        [[1 if frame < lt.frame_count(length, Model.config) else 5 for frame in range(frames)] for length in lengths]
    ))
model.config = Model.config
torch.no_grad = NoGrad
reader = types.SimpleNamespace(torch=torch, extractor=extractor, model=model, device="cuda",
                               tokens={0: "お", 1: "に", 2: "|", 3: "[UNK]", 4: "[PAD]", 5: "だ"}, blank=4)
# Décodage : la commande donnée à ffmpeg, puis un chemin relatif, refusé avant tout lancement
launched = []
def fake_run(command, **options):
    launched.append({"command": [str(part) for part in command], **options})
    return types.SimpleNamespace(stdout=b"octets")
lt.subprocess.run = fake_run
numpy.frombuffer = lambda raw, dtype=None: [raw.decode(), dtype]
decoded = lt.decode(work / "clip.mp3")
def refused(path):
    try:
        lt.decode(path)
    except ValueError as error:
        return str(error)
    return None
relative = [refused("-version.mp3"), refused(Path("clips") / "a.mp3")]
lt.decode = lambda file: [0.0] * int(Path(file).stem.split("-")[1])

fail_above, failure = None, ""
# Silence de 2 échantillons de chaque côté (1/8000 s à 16 kHz) : les durées restent lisibles
args = types.SimpleNamespace(out=out, batch=2, pad_seconds=2 / lt.RATE)
lt.transcribe_all(reader, args, todo, MODEL)
plain_batches = list(batches)
half_second = lt.with_silence([1.0, 1.0], 0.5)
untouched = [1.0, 1.0]

# Carte pleine : tout lot de plus de deux sons échoue, les moitiés passent
batches.clear(); calls.clear()
fail_above, failure = 2, "CUDA out of memory. Tried to allocate 20.00 MiB"
split = lt.read_batch(reader, [[0.0] * size for size in (30, 31, 32, 33, 34)])
split_batches = [len(batch) for batch in batches]
emptied = sum(1 for call in calls if call["call"] == "empty_cache")

def raised(action):
    try:
        action()
    except RuntimeError as error:
        return str(error)
    return None
batches.clear()
fail_above, failure = 0, "CUDA out of memory"
alone = raised(lambda: lt.read_batch(reader, [[0.0] * 30]))
alone_batches = len(batches)
batches.clear()
fail_above, failure = 0, "autre panne"
other = raised(lambda: lt.read_batch(reader, [[0.0] * 30, [0.0] * 30]))
other_batches = len(batches)

print(json.dumps({
    "todo": [row[0] for row in todo],
    "frames": [lt.frame_count(size, Model.config) for size in (100, 50, 9)],
    "batches": plain_batches,
    "written": [json.loads(line) for line in out.read_text().splitlines()][4:],
    "pad": 2 / lt.RATE,
    "clip": str(work / "clip.mp3"), "launched": launched, "decoded": decoded, "relative": relative,
    "halfSecond": [len(half_second), half_second[:2], half_second[8000:8002], half_second[-1]],
    "noSilence": lt.with_silence(untouched, 0) is untouched,
    "split": split, "splitBatches": split_batches, "emptied": emptied,
    "alone": alone, "aloneBatches": alone_batches, "other": other, "otherBatches": other_batches,
}))
`;

describe('Lecture des clips', () => {
  const run = pythonJson(READING);
  const sha = key => key.repeat(64).slice(0, 64);
  const MODEL = `auteur/modele-ctc@${'0'.repeat(40)}`;

  test('reprise : un clip déjà écrit par ce modèle, même sha256 et même silence, est sauté', () => {
    // « a » est fait ; « b » ne l'est que par un autre modèle ; « c » a changé depuis ; « d » a
    // été écrit sans silence
    expect(run.todo.toSorted((a, b) => a.localeCompare(b))).toEqual(['b', 'c', 'd', 'e']);
  });

  test('ffmpeg reçoit une liste d’arguments, sans shell, et le chemin absolu du clip', () => {
    expect(run.launched).toEqual([
      {
        command: ['ffmpeg', '-nostdin', '-loglevel', 'error', '-i', run.clip].concat([
          '-ac',
          '1',
          '-ar',
          '16000',
          '-f',
          'f32le',
          '-',
        ]),
        capture_output: true,
        check: true,
      },
    ]);
    expect(run.clip.startsWith('/')).toBe(true);
    expect(run.decoded).toEqual(['octets', 'float32']);
  });

  test('un chemin de clip relatif est refusé avant tout lancement : « -x » serait pris pour une option', () => {
    expect(run.relative).toEqual([
      'chemin de clip relatif refusé : -version.mp3',
      'chemin de clip relatif refusé : clips/a.mp3',
    ]);
    // Seul le clip au chemin absolu a été donné à ffmpeg
    expect(run.launched).toHaveLength(1);
  });

  test('chaque clip est lu entre deux silences ; sans silence demandé, le son reste tel quel', () => {
    // 0,5 s à 16 kHz de chaque côté des deux échantillons d'un faux clip
    expect(run.halfSecond).toEqual([8000 + 2 + 8000, [0, 0], [1, 1], 0]);
    expect(run.noSilence).toBe(true);
  });

  test('les clips sont pris du plus léger au plus lourd, puis lus par lots de durées voisines', () => {
    // Poids des fichiers : c, d, b, e. Dans la fenêtre, les durées font foi : d (20), c (30)
    expect(run.todo).toEqual(['c', 'd', 'b', 'e']);
    // Chaque durée compte ses deux silences (2 échantillons de chaque côté)
    expect(run.batches).toEqual([
      [24, 34],
      [54, 64],
    ]);
  });

  test('trames rendues par le modèle pour un son : ses couches de convolution', () => {
    // Noyaux 10 puis 3, pas 5 puis 2 : 100 → 19 → 9 ; 50 → 9 → 4 ; trop court → 0
    expect(run.frames).toEqual([9, 4, 0]);
  });

  test('chaque ligne écrite porte l’empreinte, le sha256 du clip, le modèle et l’écriture', () => {
    expect(run.written.map(line => line.key)).toEqual(['d', 'c', 'b', 'e']);
    for (const line of run.written) {
      const { key } = line;
      expect(line).toEqual({ key, sha256: sha(key), model: MODEL, pad: run.pad, heard: 'に' });
    }
  });

  test('les trames du remplissage ne sont pas écrites', () => {
    // Le faux modèle rend « だ » sur chaque trame au-delà du vrai son : sans la coupe, « d »
    // (20 échantillons, lu avec « c », 30) s'écrirait « にだ »
    expect(run.written.find(line => line.key === 'd').heard).toBe('に');
    expect(run.written.every(line => !line.heard.includes('だ'))).toBe(true);
  });

  test('carte pleine : le lot est repris en moitiés, dans l’ordre, sans rien perdre', () => {
    expect(run.splitBatches).toEqual([5, 2, 3, 1, 2]);
    expect(run.split).toEqual(['に', 'に', 'に', 'に', 'に']);
    expect(run.emptied).toBe(2);
  });

  test('un son seul qui ne passe pas, ou une autre panne, arrête le script', () => {
    expect(run.alone).toContain('out of memory');
    expect(run.aloneBatches).toBe(1);
    // Une panne qui n'est pas un manque de mémoire n'est pas réessayée
    expect(run.other).toBe('autre panne');
    expect(run.otherBatches).toBe(1);
  });
});
