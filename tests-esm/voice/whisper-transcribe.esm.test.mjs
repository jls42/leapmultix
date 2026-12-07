/**
 * @jest-environment node
 */
/* eslint-env jest, node */
/**
 * Modèle de Whisper (scripts/voice/whisper_transcribe.py) : chargé à un commit fixé du Hub.
 * Sans ce commit, chaque chargement demande au Hub celui de « main » et prend le nouveau s'il a
 * bougé : d'autres transcriptions, donc d'autres clips jugés justes, sans relecture. Le test
 * remplace faster-whisper et ctranslate2 par des modules factices qui notent l'appel.
 */
import { describe, test, expect } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const VOICE_DIR = path.resolve('scripts/voice');

/**
 * Lance un programme Python d'essai, qui reçoit le dossier des scripts de voix puis ses arguments
 * @param {string} program
 * @param {...string} args
 * @returns {{stdout: string, stderr: string}}
 */
function runPython(program, ...args) {
  // -B : aucun __pycache__ laissé dans scripts/voice
  const result = spawnSync('python3', ['-I', '-B', '-c', program, VOICE_DIR, ...args], {
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error(result.stderr);
  return result;
}

/** load_model(name, 'cpu') avec des modules factices ; rend les options reçues par WhisperModel */
function loadModelOptions(name) {
  const program = `
import json, sys, types
received = {}
class WhisperModel:
    def __init__(self, name, **options):
        received.update(options, name=name)
fake = types.ModuleType("faster_whisper")
fake.WhisperModel = WhisperModel
ct2 = types.ModuleType("ctranslate2")
ct2.get_cuda_device_count = lambda: 0
sys.modules.update(faster_whisper=fake, ctranslate2=ct2)
sys.path.insert(0, sys.argv[1])
import whisper_transcribe
whisper_transcribe.load_model(sys.argv[2], "cpu")
print(json.dumps(received))
`;
  const result = runPython(program, name);
  return { options: JSON.parse(result.stdout), stderr: result.stderr };
}

describe('Modèle de Whisper', () => {
  test('large-v3-turbo, le modèle par défaut, se charge à son commit fixé', () => {
    const { options } = loadModelOptions('large-v3-turbo');
    expect(options.name).toBe('large-v3-turbo');
    expect(options.revision).toBe('0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf');
  });

  test('un autre modèle part sans commit fixé, et la sortie le dit', () => {
    const { options, stderr } = loadModelOptions('small');
    expect(options.revision ?? null).toBeNull();
    expect(stderr).toContain('sans commit fixé');
  });
});

/**
 * Seconde écoute : le script écoute les seuls clips d'une liste, sous un nom, entre deux
 * silences et avec un vocabulaire. Rejoué ici avec un faux modèle, qui rend ce qu'il a reçu.
 */
const SECOND_LISTENING = `
import json, sys, types, tempfile, os
from pathlib import Path
class FakeArray(list):
    pass
numpy = types.ModuleType("numpy")
numpy.float32 = "float32"
numpy.zeros = lambda size, dtype=None: FakeArray([0.0] * size)
numpy.concatenate = lambda parts: FakeArray([x for part in parts for x in part])
audio = types.ModuleType("faster_whisper.audio")
audio.decode_audio = lambda path, sampling_rate=16000: FakeArray([1.0, 1.0])
fake = types.ModuleType("faster_whisper")
fake.audio = audio
sys.modules.update({"numpy": numpy, "faster_whisper": fake, "faster_whisper.audio": audio})
sys.path.insert(0, sys.argv[1])
import whisper_transcribe as w

work = Path(tempfile.mkdtemp())
out = work / "transcripts.jsonl"
out.write_text(
    json.dumps({"key": "a", "sha256": "s-a", "heard": "un"}) + "\\n"
    + json.dumps({"key": "b", "sha256": "s-b", "heard": "deux", "listen": "silence"}) + "\\n"
)
keys = work / "keys.txt"
keys.write_text("b\\nc\\n\\n")
clips = {key: {"sha256": "s-" + key} for key in "abc"}
calls = []
class Segment:
    text = " entendu "
class Model:
    def transcribe(self, sound, **options):
        calls.append({"sound": sound if isinstance(sound, str) else len(sound), **options})
        return [Segment()], None
args = types.SimpleNamespace(out=out, clips=work, lang="ko", listen="silence", lead_silence=0.5, prompt="수학. 빼기")
todo = w.pending(clips, w.done_pairs(out, "silence"), "0/1", w.wanted_keys(keys))
w.transcribe_all(Model(), args, clips, todo)
print(json.dumps({
    "first": sorted(w.done_pairs(out, None)),
    "todoFirst": w.pending(clips, w.done_pairs(out, None), "0/1"),
    "todoSilence": todo,
    "everyKey": w.wanted_keys(None),
    "plain": w.sound_of(work / "a.mp3", 0),
    "calls": calls,
    "written": [json.loads(line) for line in out.read_text().splitlines()][2:],
}))
`;

describe('Seconde écoute', () => {
  const run = JSON.parse(runPython(SECOND_LISTENING).stdout);

  test('une seconde écoute ne compte pas pour la première, et inversement', () => {
    // Première écoute : « a » est fait, « b » ne l'est que par la seconde écoute
    expect(run.first).toEqual([['a', 's-a']]);
    expect(run.todoFirst).toEqual(['b', 'c']);
    expect(run.everyKey).toBeNull();
  });

  test('seuls les clips de la liste sont réécoutés, pas ceux que cette écoute a déjà faits', () => {
    expect(run.todoSilence).toEqual(['c']);
    expect(run.written).toEqual([{ key: 'c', sha256: 's-c', heard: 'entendu', listen: 'silence' }]);
  });

  test('le clip est écouté entre deux silences, avec le vocabulaire donné', () => {
    // 0,5 s de silence à 16 kHz de chaque côté des deux échantillons du faux clip
    expect(run.calls).toHaveLength(1);
    expect(run.calls[0].sound).toBe(8000 + 2 + 8000);
    expect(run.calls[0].initial_prompt).toBe('수학. 빼기');
    expect(run.calls[0].language).toBe('ko');
    // Sans silence demandé, Whisper reçoit le fichier lui-même
    expect(run.plain).toMatch(/a\.mp3$/);
  });
});
