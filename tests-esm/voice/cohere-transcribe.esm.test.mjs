/**
 * @jest-environment node
 */
/* eslint-env jest, node */
/**
 * Seconde écoute par Cohere Transcribe 2 (scripts/voice/cohere_transcribe.py) : modèle chargé à
 * un commit fixé, sans code distant, hors ligne quand il est en cache ; USE_HUB_KERNELS=NO posé
 * avant l'import de transformers ; transcription mot pour mot dans la langue imposée ; seuls les
 * clips de la liste, sous le nom de l'écoute. Le script Python est rejoué avec de faux modules
 * (torch, transformers, huggingface_hub), sur le modèle de whisper-transcribe.esm.test.mjs.
 */
import { describe, test, expect } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const VOICE_DIR = path.resolve('scripts/voice');
const REVISION = '48365bd792a8542f8a833ee468c261106a9dc80d';

/** Lance un programme Python d'essai, qui reçoit le dossier des scripts de voix puis ses arguments */
function python(program, ...args) {
  // -B : aucun __pycache__ laissé dans scripts/voice ; le réglage du poste ne compte pas
  return spawnSync('python3', ['-I', '-B', '-c', program, VOICE_DIR, ...args], {
    encoding: 'utf8',
    env: { ...process.env, USE_HUB_KERNELS: 'YES' },
  });
}

function pythonJson(program, ...args) {
  const result = python(program, ...args);
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}

/**
 * Faux modules. Le faux transformers note la valeur de USE_HUB_KERNELS au moment où le script
 * vient y chercher ses classes : c'est à l'import que la vraie bibliothèque télécharge ses noyaux.
 */
const FAKES = `
import json, os, sys, tempfile, types
from pathlib import Path
calls = []
class Tensor:
    def __init__(self, rows): self.rows = rows
class Inputs(dict):
    def to(self, device, dtype=None):
        calls.append({"call": "to", "device": device, "dtype": dtype})
        return self
class Processor:
    @classmethod
    def from_pretrained(cls, repo, **options):
        calls.append({"call": "processor", "repo": repo, **options})
        return cls()
    def apply_transcription_request(self, sounds, **options):
        calls.append({"call": "request", "sizes": [len(sound) for sound in sounds], **options})
        if fail_above is not None and len(sounds) > fail_above:
            raise RuntimeError(failure)
        return Inputs(input_features=[len(sound) for sound in sounds], audio_chunk_index="morceaux")
    def decode(self, outputs, **options):
        calls.append({"call": "decode", **options})
        return [" entendu %d " % size for size in outputs]
class Model:
    device, dtype = "cpu", "float32"
    @classmethod
    def from_pretrained(cls, repo, **options):
        calls.append({"call": "model", "repo": repo, **options})
        return cls()
    def to(self, device): return self
    def eval(self): return self
    def generate(self, **inputs): return inputs["input_features"]
class NoGrad:
    def __enter__(self): return self
    def __exit__(self, *error): return False
CLASSES = {"CohereAsrV2Processor": Processor, "CohereAsrV2ForConditionalGeneration": Model}
class Transformers(types.ModuleType):
    def __getattr__(self, name):
        if name not in CLASSES:
            raise AttributeError(name)
        calls.append({"call": "import", "name": name, "kernels": os.environ.get("USE_HUB_KERNELS")})
        return CLASSES[name]
torch = types.ModuleType("torch")
torch.float16, torch.float32 = "float16", "float32"
torch.no_grad = NoGrad
torch.cuda = types.SimpleNamespace(is_available=lambda: False, empty_cache=lambda: calls.append({"call": "empty_cache"}))
hub = types.ModuleType("huggingface_hub")
hub.try_to_load_from_cache = lambda repo, name, revision=None: cached
sys.modules.update(torch=torch, transformers=Transformers("transformers"), huggingface_hub=hub)
sys.path.insert(0, sys.argv[1])
fail_above, failure, cached = None, "", "/cache/model.safetensors"
import cohere_transcribe as ct
`;

describe('Chargement de Cohere Transcribe 2', () => {
  const run = pythonJson(`${FAKES}
before = os.environ.get("USE_HUB_KERNELS")
ct.load_listener("auto")
in_cache = list(calls)
calls.clear()
cached = None
ct.load_listener("cpu")
print(json.dumps({"before": before, "inCache": in_cache, "absent": calls, "model": ct.MODEL, "revision": ct.MODEL_REVISION}))
`);
  const named = (calls, name) => calls.filter(call => call.call === name);

  test('USE_HUB_KERNELS=NO est posé par le script, avant l’import de transformers', () => {
    // Le poste dit YES : le script l'écrase dès son chargement, et c'est NO quand il importe
    expect(run.before).toBe('NO');
    const imports = named(run.inCache, 'import');
    expect(imports.map(call => call.name).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'CohereAsrV2ForConditionalGeneration',
      'CohereAsrV2Processor',
    ]);
    for (const call of imports) expect(call.kernels).toBe('NO');
  });

  test('modèle et processeur au commit fixé, en safetensors, sans code distant', () => {
    expect(run.model).toBe('CohereLabs/cohere-transcribe-2.0');
    expect(run.revision).toBe(REVISION);
    for (const name of ['processor', 'model']) {
      const [call] = named(run.inCache, name);
      expect(call).toMatchObject({ repo: run.model, revision: REVISION });
      expect(call).not.toHaveProperty('trust_remote_code');
    }
    expect(named(run.inCache, 'model')[0].use_safetensors).toBe(true);
    // Sur CPU : pleine précision
    expect(named(run.inCache, 'model')[0].dtype).toBe('float32');
  });

  test('hors ligne quand le modèle est en cache, en ligne sinon', () => {
    for (const name of ['processor', 'model']) {
      expect(named(run.inCache, name)[0].local_files_only).toBe(true);
      expect(named(run.absent, name)[0].local_files_only).toBe(false);
    }
  });
});

/** Seconde écoute rejouée : reprise, clips de la liste, ordre des lots, mémoire pleine */
const LISTENING = `${FAKES}
work = Path(tempfile.mkdtemp())
out = work / "transcripts.jsonl"
out.write_text(
    json.dumps({"key": "a", "sha256": "s-a", "heard": "première écoute"}) + "\\n"
    + json.dumps({"key": "b", "sha256": "s-b", "heard": "déjà", "listen": "cohere"}) + "\\n"
    + json.dumps({"key": "c", "sha256": "ancien", "heard": "périmée", "listen": "cohere"}) + "\\n"
)
keys = work / "keys.txt"
keys.write_text("a\\nb\\nc\\nd\\ne\\n")
durations = {"a": 3.0, "b": 1.0, "c": 2.5, "d": 1.5, "e": 2.0, "f": 0.5}
clips = {key: {"sha256": "s-" + key, "duration": duration} for key, duration in durations.items()}
ct.decode = lambda file: [0.0] * int(durations[Path(file).stem] * 10)
args = types.SimpleNamespace(out=out, clips=work, lang="it", listen="cohere", batch=2, keys=keys)
todo = ct.by_duration(ct.pending(clips, ct.done_pairs(out, "cohere"), "0/1", ct.wanted_keys(keys)), clips)
listener = types.SimpleNamespace(torch=torch, processor=Processor(), model=Model(), device="cuda")
ct.transcribe_all(listener, args, clips, todo)
plain = list(calls)

calls.clear()
fail_above, failure = 2, "CUDA out of memory. Tried to allocate 20.00 MiB"
split = ct.hear_batch(listener, [[0.0] * size for size in (30, 31, 32, 33, 34)], "it")
split_sizes = [len(call["sizes"]) for call in calls if call["call"] == "request"]
emptied = sum(1 for call in calls if call["call"] == "empty_cache")
def raised(action):
    try:
        action()
    except RuntimeError as error:
        return str(error)
    return None
fail_above, failure = 0, "autre panne"
calls.clear()
other = raised(lambda: ct.hear_batch(listener, [[0.0] * 30, [0.0] * 30], "it"))
def refused(key):
    try:
        ct.clip_file(work, key)
    except SystemExit as error:
        return str(error)
    return None
print(json.dumps({
    "todo": todo, "calls": plain,
    "written": [json.loads(line) for line in out.read_text().splitlines()][3:],
    "split": split, "splitSizes": split_sizes, "emptied": emptied,
    "other": other, "otherRequests": len(calls),
    "clipFile": str(ct.clip_file(work, "abc123")), "work": str(work),
    "badKeys": [refused("../ailleurs"), refused("-version"), refused("")],
}))
`;

describe('Seconde écoute par Cohere', () => {
  const run = pythonJson(LISTENING);
  const requests = run.calls.filter(call => call.call === 'request');

  test('seuls les clips de la liste, sauf ceux que cette écoute a déjà faits dans leur état actuel', () => {
    // « b » est déjà fait par cette écoute ; « a » ne l'est que par la première ; « c » a
    // changé depuis ; « f » n'est pas dans la liste
    expect(run.todo.toSorted((a, b) => a.localeCompare(b))).toEqual(['a', 'c', 'd', 'e']);
  });

  test('les clips sont écoutés du plus court au plus long, par lots', () => {
    expect(run.todo).toEqual(['d', 'e', 'c', 'a']);
    expect(requests.map(call => call.sizes)).toEqual([
      [15, 20],
      [25, 30],
    ]);
  });

  test('transcription mot pour mot, dans la langue imposée', () => {
    for (const call of requests) {
      expect(call.language).toBe('it');
      expect(call.transcript_mode).toBe('verbatim');
    }
    const [decoded] = run.calls.filter(call => call.call === 'decode');
    expect(decoded).toMatchObject({ skip_special_tokens: true, audio_chunk_index: 'morceaux' });
  });

  test('chaque ligne porte l’empreinte, le sha256 du clip, la transcription et le nom de l’écoute', () => {
    expect(run.written).toEqual([
      { key: 'd', sha256: 's-d', heard: 'entendu 15', listen: 'cohere' },
      { key: 'e', sha256: 's-e', heard: 'entendu 20', listen: 'cohere' },
      { key: 'c', sha256: 's-c', heard: 'entendu 25', listen: 'cohere' },
      { key: 'a', sha256: 's-a', heard: 'entendu 30', listen: 'cohere' },
    ]);
  });

  test('le fichier d’un clip reste dans le dossier des clips : une empreinte mal formée arrête', () => {
    expect(run.clipFile).toBe(`${run.work}/abc123.mp3`);
    expect(run.badKeys).toEqual([
      'empreinte mal formée dans le manifeste : ../ailleurs',
      'empreinte mal formée dans le manifeste : -version',
      'empreinte mal formée dans le manifeste : ',
    ]);
  });

  test('carte pleine : le lot est repris en moitiés, dans l’ordre ; une autre panne arrête', () => {
    expect(run.splitSizes).toEqual([5, 2, 3, 1, 2]);
    expect(run.split).toEqual([30, 31, 32, 33, 34].map(size => ` entendu ${size} `));
    expect(run.emptied).toBe(2);
    expect(run.other).toBe('autre panne');
    expect(run.otherRequests).toBe(1);
  });
});

describe('Arguments', () => {
  const parse = (...args) =>
    python(
      `
import sys
sys.path.insert(0, sys.argv[1])
import cohere_transcribe as ct
ct.parse_args(sys.argv[2:])
`,
      ...args
    );

  test('une langue que le modèle ne transcrit pas est refusée avant tout accès au disque', () => {
    const result = parse(
      '--manifest',
      'm.json',
      '--clips',
      '.',
      '--lang',
      'hi',
      '--out',
      'o.jsonl',
      '--keys',
      'k.txt'
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('--lang hi : langue que ce modèle ne transcrit pas');
  });

  test('--keys est obligatoire : cette écoute ne passe que sur des clips signalés', () => {
    const result = parse(
      '--manifest',
      'm.json',
      '--clips',
      '.',
      '--lang',
      'it',
      '--out',
      'o.jsonl'
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('--keys');
  });
});
