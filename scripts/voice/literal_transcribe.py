#!/usr/bin/env python3
"""Écrit lettre à lettre ce que disent des clips (modèle wav2vec2 CTC), en local, pour contrôle.

Whisper comprend le sens et écrit le bon mot : « 36 » pour « trente-si » comme pour
« trente-sisse ». Un modèle CTC n'a pas de dictionnaire : il écrit les sons qu'il entend, dans
l'écriture de sa langue (hiragana, hangeul, lettres latines). C'est le second instrument de
contrôle ; `node scripts/voice/literal.mjs` le lance et juge ses écritures.

Usage :
  python3 scripts/voice/literal_transcribe.py --list clips.tsv --out literal-ja.jsonl \\
      --repo <dépôt Hugging Face> --revision <commit de 40 caractères> [--weights pickle]
      [--pad-seconds 0.5]

--list : une ligne par clip, « empreinte <tab> sha256 du clip <tab> fichier .mp3 ».
--out  : une ligne JSON par clip, {"key", "sha256", "model": "<dépôt>@<commit>", "pad",
         "heard"}.
Reprend là où il s'est arrêté : un clip déjà écrit par ce modèle, avec le même sha256 et le
même silence, est sauté.

--pad-seconds : silence mis avant et après chaque clip (défaut : 0,5 s). Un clip démarre
net ; sans silence, le modèle écrit de travers sa première syllabe (« み » pour « に ») ;
entre deux silences, il allonge parfois la dernière (« はちい »). literal.mjs fait donc les
deux lectures, 0 puis 0,5, et ne retient un clip que si les deux le font sortir (8/12/2026).

Le modèle se charge à un commit fixé, jamais à « main » : sans lui, le Hub donnerait le commit
du jour, donc d'autres écritures, sans relecture. Les trois lectures du Hub (vocabulaire,
extracteur, poids) portent ce commit. Aucun code du dépôt distant n'est exécuté. Les poids
sont lus en safetensors ; --weights pickle, pour un dépôt qui n'a que pytorch_model.bin, les
lit par le chargeur restreint de torch (weights_only), qui refuse tout objet hors des tenseurs.

Chaque chemin est résolu, liens compris, puis confiné comme ceux de whisper_transcribe.py
(dossiers courant, personnel et temporaire) et contrôlé par type.

Installation (une fois), chaque paquet vérifié par son empreinte :
  python3 -m venv .venv-literal
  .venv-literal/bin/pip install --require-hashes --only-binary :all: \\
      -r scripts/voice/requirements-literal.txt
Le son est décodé par ffmpeg (16 kHz, mono). Un modèle pèse 1,2 Go, téléchargé au premier
lancement ; sur GPU NVIDIA, 8 minutes pour 9 485 clips (8/12/2026), bien plus sur CPU.

Les clips sont lus par lots de durées voisines, et les trames que le modèle rend au-delà de la
fin d'un clip (remplissage du lot) sont coupées : il y écrivait des lettres répétées
(« ひひひひ », « 요요요요 ») qui ne sont pas dans le son.
"""

import argparse
import json
import os
import re
# Le seul programme lancé est ffmpeg, pour décoder un clip (decode) : liste d'arguments fixe,
# sans shell, et un chemin de clip absolu, résolu et confiné
import subprocess  # nosec B404
import sys
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

# L'import du module voisin ne doit laisser aucun __pycache__ dans scripts/voice
sys.dont_write_bytecode = True

# Mêmes contrôles de chemins que la transcription de Whisper : une seule règle pour les deux
from whisper_transcribe import existing_file, output_file

RATE = 16000
# Clips décodés ensemble : borne la mémoire vive (240 clips de 4 s, silences compris : 61 Mo)
WINDOW = 240
REPO = re.compile(r"[A-Za-z0-9][\w.-]*/[\w.-]+")
REVISION = re.compile(r"[0-9a-f]{40}")
CLIP_KEY = re.compile(r"[0-9a-z]{1,11}")
SHA256 = re.compile(r"[0-9a-f]{64}")
# Jetons de service d'un vocabulaire : [PAD], [UNK], <pad>, <s>, </s>, <unk>
SERVICE_TOKEN = re.compile(r"\[[A-Z]+\]|</?[a-z]+>")
WORD_BREAK = "|"


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--list", required=True, help="clips à lire : empreinte, sha256, fichier")
    parser.add_argument("--out", required=True)
    parser.add_argument("--repo", required=True, help="dépôt Hugging Face du modèle")
    parser.add_argument("--revision", required=True, help="commit du dépôt, 40 caractères")
    parser.add_argument("--weights", default="safetensors", choices=["safetensors", "pickle"])
    parser.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    parser.add_argument("--batch", type=int, default=12, help="clips par lot (défaut : 12)")
    parser.add_argument("--pad-seconds", type=float, default=0.5,
                        help="secondes de silence avant et après chaque clip (défaut : 0,5)")
    args = parser.parse_args(argv)
    if not REPO.fullmatch(args.repo):
        raise SystemExit(f"--repo {args.repo} : « auteur/modèle » attendu")
    if not REVISION.fullmatch(args.revision):
        raise SystemExit("--revision : commit complet attendu (40 caractères), jamais une branche")
    if not 1 <= args.batch <= 64:
        raise SystemExit("--batch : de 1 à 64 clips")
    if not 0 <= args.pad_seconds <= 5:
        raise SystemExit("--pad-seconds : de 0 à 5 secondes")
    # Aucun chemin ne sert tel que tapé : chacun est remplacé par sa version vérifiée
    args.list = existing_file("--list", args.list, ".tsv")
    args.out = output_file("--out", args.out)
    return args


def clip_row(line, number):
    """Une ligne de --list, vérifiée : (empreinte, sha256, fichier .mp3 résolu et confiné)"""
    parts = line.rstrip("\n").split("\t")
    if len(parts) != 3:
        raise SystemExit(f"--list, ligne {number} : empreinte, sha256 et fichier attendus")
    key, sha256, file = parts
    if not (CLIP_KEY.fullmatch(key) and SHA256.fullmatch(sha256)):
        raise SystemExit(f"--list, ligne {number} : empreinte ou sha256 mal formé")
    return key, sha256, existing_file(f"--list, ligne {number} :", file, ".mp3")


def read_list(path):
    """Clips de --list, dans l'ordre du fichier"""
    with path.open(encoding="utf-8") as handle:  # NOSONAR - chemin validé (existing_file)
        lines = [(number, line) for number, line in enumerate(handle, 1) if line.strip()]
    return [clip_row(line, number) for number, line in lines]


def done_pairs(out, model, pad):
    """Clips déjà écrits par ce modèle, avec ce silence : (empreinte, sha256). Une écriture
    d'un autre modèle, ou faite avec un autre silence, ne compte pas."""
    if not out.exists():
        return set()
    with out.open(encoding="utf-8") as handle:  # NOSONAR - chemin validé (output_file)
        lines = [json.loads(line) for line in handle if line.strip()]
    return {(line["key"], line.get("sha256")) for line in lines
            if line.get("model") == model and line.get("pad") == pad}


def pending(rows, already):
    """Clips qui restent à lire, les plus légers d'abord : à 64 kb/s constants, le poids du
    fichier suit sa durée, et des clips de même longueur dans un lot prennent moins de mémoire"""
    todo = [row for row in rows if (row[0], row[1]) not in already]
    return sorted(todo, key=lambda row: (os.path.getsize(row[2]), row[0]))  # NOSONAR - validé


def pick_device(torch, device):
    if device != "auto":
        return device
    return "cuda" if torch.cuda.is_available() else "cpu"


def load_reader(repo, revision, weights, device):
    """Modèle, extracteur et vocabulaire au commit fixé, sans code distant"""
    import torch
    from huggingface_hub import hf_hub_download
    from transformers import Wav2Vec2FeatureExtractor, Wav2Vec2ForCTC

    device = pick_device(torch, device)
    print(f"Modèle {repo} (commit {revision[:12]}, poids {weights}) sur {device}", file=sys.stderr)
    with open(hf_hub_download(repo, "vocab.json", revision=revision), encoding="utf-8") as handle:
        vocab = json.load(handle)
    extractor = Wav2Vec2FeatureExtractor.from_pretrained(repo, revision=revision)
    # Devant un dépôt sans safetensors, transformers demande au Hub, en tâche de fond, une
    # conversion faite par un robot (un autre commit que celui fixé) : jamais ici
    os.environ["DISABLE_SAFETENSORS_CONVERSION"] = "1"
    # use_safetensors explicite : True refuse un dépôt sans safetensors au lieu de retomber en
    # silence sur le .bin ; False lit le .bin de ce commit, jamais une conversion faite ailleurs
    model = Wav2Vec2ForCTC.from_pretrained(
        repo, revision=revision, use_safetensors=weights == "safetensors", weights_only=True
    )
    return SimpleNamespace(
        torch=torch,
        extractor=extractor,
        model=model.to(device).eval(),
        device=device,
        tokens={index: token for token, index in vocab.items()},
        # Le blanc du CTC est le jeton de remplissage du modèle ([PAD] ou <pad> selon le dépôt),
        # lu dans sa configuration : le chercher par son nom en ferait taire un autre
        blank=model.config.pad_token_id,
    )


def decode(path):
    """Son d'un clip en 16 kHz mono (ffmpeg), nombres flottants. Le chemin doit être absolu :
    il vient d'existing_file ou d'existing_dir, qui le résolvent et le confinent, et un nom
    relatif commençant par « - » serait pris par ffmpeg pour une option."""
    import numpy

    if not os.path.isabs(path):
        raise ValueError(f"chemin de clip relatif refusé : {path}")
    command = ["ffmpeg", "-nostdin", "-loglevel", "error", "-i", str(path)]
    command += ["-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"]
    # Liste d'arguments, jamais de shell ; seul le chemin varie, et il est absolu (ci-dessus),
    # résolu et confiné par existing_file : rien de ce qu'il contient n'est interprété
    # nosemgrep: python.lang.security.audit.dangerous-subprocess-use-audit.dangerous-subprocess-use-audit
    raw = subprocess.run(command, capture_output=True, check=True).stdout  # nosec B603
    return numpy.frombuffer(raw, dtype=numpy.float32)


def with_silence(sound, seconds):
    """Le son entre deux silences : le modèle entend mal un clip qui démarre net"""
    if seconds <= 0:
        return sound
    import numpy

    silence = numpy.zeros(int(seconds * RATE), dtype=numpy.float32)
    return numpy.concatenate([silence, sound, silence])


def frame_count(samples, config):
    """Trames que le modèle rend pour un son de cette longueur (ses couches de convolution)"""
    frames = samples
    for kernel, stride in zip(config.conv_kernel, config.conv_stride):
        frames = (frames - kernel) // stride + 1
    return max(frames, 0)


def frame_ids(reader, sounds):
    """Jeton le plus probable de chaque trame de chaque son. Les trames du remplissage (sons
    plus courts que le plus long du lot) sont coupées : elles ne viennent pas du clip."""
    torch = reader.torch
    inputs = reader.extractor(sounds, sampling_rate=RATE, return_tensors="pt", padding=True)
    with torch.no_grad():
        logits = reader.model(
            inputs.input_values.to(reader.device),
            attention_mask=inputs.attention_mask.to(reader.device),
        ).logits
    ids = logits.argmax(-1).cpu().tolist()
    config = reader.model.config
    return [row[: frame_count(len(sound), config)] for row, sound in zip(ids, sounds)]


def written(ids, reader):
    """Décodage CTC : une suite de trames identiques vaut un jeton, le blanc sépare deux mêmes
    jetons ; les jetons de service sont retirés, « | » sépare les mots"""
    said, last = [], None
    for index in ids:
        if index != last and index != reader.blank:
            said.append(reader.tokens[index])
        last = index
    letters = "".join(" " if token == WORD_BREAK else token
                      for token in said if not SERVICE_TOKEN.fullmatch(token))
    return " ".join(letters.split())


def is_out_of_memory(error):
    return "out of memory" in str(error).lower()


def read_batch(reader, sounds):
    """Écriture de chaque son d'un lot. À court de mémoire sur la carte (partagée avec d'autres
    passes), le lot est repris en deux moitiés plutôt que tout perdre ; un son seul qui ne
    passe pas arrête le script."""
    try:
        return [written(ids, reader) for ids in frame_ids(reader, sounds)]
    except RuntimeError as error:
        if not is_out_of_memory(error) or len(sounds) == 1:
            raise
    if reader.device == "cuda":
        reader.torch.cuda.empty_cache()
    half = len(sounds) // 2
    print(f"  mémoire de la carte pleine : lot de {len(sounds)} repris en deux", file=sys.stderr)
    return read_batch(reader, sounds[:half]) + read_batch(reader, sounds[half:])


def read_window(reader, rows, batch, pad):
    """Clips d'une fenêtre, décodés, mis entre deux silences, puis lus par lots de durées
    voisines : (ligne, écriture)"""
    with ThreadPoolExecutor(8) as pool:
        sounds = list(pool.map(decode, [file for _, _, file in rows]))
    sounds = [with_silence(sound, pad) for sound in sounds]
    order = sorted(range(len(rows)), key=lambda index: len(sounds[index]))
    pairs = []
    for start in range(0, len(order), batch):
        chosen = order[start:start + batch]
        heard = read_batch(reader, [sounds[index] for index in chosen])
        pairs += [(rows[index], text) for index, text in zip(chosen, heard)]
    return pairs


def transcribe_all(reader, args, todo, model):
    """Ajoute au fichier de sortie une ligne par clip lu, fenêtre après fenêtre"""
    pad = args.pad_seconds
    with args.out.open("a", encoding="utf-8") as out:  # NOSONAR - chemin validé (output_file)
        for start in range(0, len(todo), WINDOW):
            window = read_window(reader, todo[start:start + WINDOW], args.batch, pad)
            for (key, sha256, _), heard in window:
                line = {"key": key, "sha256": sha256, "model": model, "pad": pad, "heard": heard}
                out.write(json.dumps(line, ensure_ascii=False) + "\n")
            out.flush()
            print(f"  {min(start + WINDOW, len(todo))}/{len(todo)}", file=sys.stderr)


def main():
    args = parse_args()
    model = f"{args.repo}@{args.revision}"
    rows = read_list(args.list)
    todo = pending(rows, done_pairs(args.out, model, args.pad_seconds))
    print(f"{len(todo)} clips à lire ({len(rows) - len(todo)} déjà faits)", file=sys.stderr)
    if todo:
        reader = load_reader(args.repo, args.revision, args.weights, args.device)
        transcribe_all(reader, args, todo, model)


if __name__ == "__main__":
    main()
