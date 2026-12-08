#!/usr/bin/env python3
"""Seconde écoute des clips signalés, par Cohere Transcribe 2 (poids ouverts, en local).

Un modèle de transcription « à mots », comme Whisper, mais d'une autre famille : quand Whisper
signale un clip et que ce modèle l'entend juste, le clip est confirmé (voice:review --cohere).
Il ne voit pas une voyelle déformée ni un nombre dit dans une autre langue : il écrit
« ventitré » pour « vonti », « 11 » pour un « eleven » dit en japonais. Ce cas-là reste à
la lecture littérale (literal.mjs).

Usage, comme whisper_transcribe.py en seconde écoute :
  python3 scripts/voice/cohere_transcribe.py --manifest <dépôt>/manifests/it/<version>.json \\
      --clips <dépôt>/clips/it/<version> --lang it --out transcripts-it.jsonl \\
      --keys a-reecouter.txt [--listen cohere]

Ajoute au fichier de sortie une ligne JSON par clip de --keys :
{"key", "sha256", "heard", "listen": "cohere"}, que lit `node scripts/voice/check.mjs`. Un clip
déjà transcrit par cette écoute dans l'état actuel de son contenu est sauté.

Le modèle se charge à un commit fixé (MODEL_REVISION), sans code du dépôt distant, en
safetensors, et hors ligne dès qu'il est dans le cache du poste. USE_HUB_KERNELS=NO est posé ici,
avant l'import de transformers : sans cela la bibliothèque télécharge des noyaux compilés au
chargement (mesuré le 8/12/2026). La transcription est demandée mot pour mot (verbatim), dans la
langue donnée : le modèle ne devine pas la langue.

Chaque chemin est résolu puis confiné comme ceux de whisper_transcribe.py.

Installation, provisoire (scripts/voice/requirements-cohere.in dit pourquoi) :
  python3 -m venv .venv-cohere
  .venv-cohere/bin/pip install -r scripts/voice/requirements-cohere.in
Le son est décodé par ffmpeg (16 kHz, mono). Le modèle pèse 4 Go, téléchargé au premier
lancement.
"""

import argparse
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

# Avant tout import de transformers : aucun noyau compilé téléchargé depuis le Hub
os.environ["USE_HUB_KERNELS"] = "NO"
# Les imports des modules voisins ne laissent aucun __pycache__ dans scripts/voice
sys.dont_write_bytecode = True

from literal_transcribe import CLIP_KEY, decode, is_out_of_memory
from whisper_transcribe import (
    done_pairs,
    existing_dir,
    existing_file,
    output_file,
    pending,
    wanted_keys,
)

MODEL = "CohereLabs/cohere-transcribe-2.0"
# Commit du modèle sur le Hub : sans lui, chaque chargement prendrait le commit du jour. Pour en
# changer : mettre le nouveau commit ici, puis comparer les transcriptions avant et après.
MODEL_REVISION = "48365bd792a8542f8a833ee468c261106a9dc80d"
# Langues que le modèle transcrit (LANGUAGES de son processeur)
LANGUAGES = frozenset(
    ["ar", "de", "el", "en", "es", "fr", "it", "ja", "ko", "nl", "pl", "pt", "vi", "zh"]
)


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--clips", required=True)
    parser.add_argument("--lang", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--keys", required=True,
                        help="fichier .txt d'empreintes : les clips à écouter")
    parser.add_argument("--listen", default="cohere",
                        help="nom de cette écoute, écrit dans chaque ligne (défaut : cohere)")
    parser.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    parser.add_argument("--batch", type=int, default=8, help="clips par lot (défaut : 8)")
    args = parser.parse_args(argv)
    if args.lang not in LANGUAGES:
        raise SystemExit(f"--lang {args.lang} : langue que ce modèle ne transcrit pas")
    if not args.listen:
        raise SystemExit("--listen : un nom d'écoute est attendu")
    if not 1 <= args.batch <= 64:
        raise SystemExit("--batch : de 1 à 64 clips")
    # Aucun chemin ne sert tel que tapé : chacun est remplacé par sa version vérifiée
    args.manifest = existing_file("--manifest", args.manifest, ".json")
    args.clips = existing_dir("--clips", args.clips)
    args.out = output_file("--out", args.out)
    args.keys = existing_file("--keys", args.keys, ".txt")
    return args


def in_cache(revision):
    """Le modèle est-il déjà dans le cache du poste, à ce commit ?"""
    from huggingface_hub import try_to_load_from_cache

    return isinstance(try_to_load_from_cache(MODEL, "model.safetensors", revision=revision), str)


def load_listener(device):
    """Modèle et processeur au commit fixé, sans code distant ; hors ligne s'ils sont en cache"""
    import torch
    from transformers import CohereAsrV2ForConditionalGeneration, CohereAsrV2Processor

    if device == "auto":
        device = "cuda" if torch.cuda.is_available() else "cpu"
    offline = in_cache(MODEL_REVISION)
    where = "hors ligne" if offline else "téléchargé du Hub"
    print(f"Modèle {MODEL} (commit {MODEL_REVISION[:12]}, {where}) sur {device}", file=sys.stderr)
    processor = CohereAsrV2Processor.from_pretrained(
        MODEL, revision=MODEL_REVISION, local_files_only=offline
    )
    # Demi-précision sur la carte, comme à la mesure du 8/12/2026 ; pleine précision sur CPU
    dtype = torch.float16 if device == "cuda" else torch.float32
    model = CohereAsrV2ForConditionalGeneration.from_pretrained(
        MODEL, revision=MODEL_REVISION, local_files_only=offline, use_safetensors=True, dtype=dtype
    )
    return SimpleNamespace(torch=torch, processor=processor, model=model.to(device).eval(),
                           device=device)


def hear(listener, sounds, lang):
    """Transcription mot pour mot de chaque son d'un lot, dans la langue imposée"""
    inputs = listener.processor.apply_transcription_request(
        sounds, language=lang, transcript_mode="verbatim"
    ).to(listener.model.device, dtype=listener.model.dtype)
    with listener.torch.no_grad():
        outputs = listener.model.generate(**inputs)
    return listener.processor.decode(
        outputs, skip_special_tokens=True, audio_chunk_index=inputs["audio_chunk_index"]
    )


def hear_batch(listener, sounds, lang):
    """Transcriptions d'un lot. À court de mémoire sur la carte, le lot est repris en deux
    moitiés plutôt que tout perdre ; un son seul qui ne passe pas arrête le script."""
    try:
        return list(hear(listener, sounds, lang))
    except RuntimeError as error:
        if not is_out_of_memory(error) or len(sounds) == 1:
            raise
    if listener.device == "cuda":
        listener.torch.cuda.empty_cache()
    half = len(sounds) // 2
    print(f"  mémoire de la carte pleine : lot de {len(sounds)} repris en deux", file=sys.stderr)
    return hear_batch(listener, sounds[:half], lang) + hear_batch(listener, sounds[half:], lang)


def by_duration(keys, clips):
    """Clips du plus court au plus long (durée du manifeste) : des lots de durées voisines
    demandent moins de mémoire"""
    return sorted(keys, key=lambda key: (clips[key].get("duration", 0), key))


def clip_file(clips_dir, key):
    """Fichier d'un clip dans le dossier des clips (résolu et confiné par existing_dir). Une
    empreinte mal formée arrête le script : elle nomme un fichier, et le manifeste ne doit pas
    pouvoir faire sortir du dossier."""
    if not CLIP_KEY.fullmatch(key):
        raise SystemExit(f"empreinte mal formée dans le manifeste : {key}")
    return clips_dir / f"{key}.mp3"


def transcribe_all(listener, args, clips, todo):
    """Ajoute au fichier de sortie une ligne par clip écouté, lot après lot"""
    with args.out.open("a", encoding="utf-8") as out:  # NOSONAR - chemin validé (output_file)
        for start in range(0, len(todo), args.batch):
            keys = todo[start:start + args.batch]
            with ThreadPoolExecutor(8) as pool:
                sounds = list(pool.map(decode, [clip_file(args.clips, key) for key in keys]))
            for key, heard in zip(keys, hear_batch(listener, sounds, args.lang)):
                line = {"key": key, "sha256": clips[key].get("sha256"), "heard": heard.strip(),
                        "listen": args.listen}
                out.write(json.dumps(line, ensure_ascii=False) + "\n")
            out.flush()


def main():
    args = parse_args()
    clips = json.loads(args.manifest.read_text(encoding="utf-8"))["clips"]  # NOSONAR - validé
    already = done_pairs(args.out, args.listen)
    todo = by_duration(pending(clips, already, "0/1", wanted_keys(args.keys)), clips)
    print(f"{len(todo)} clips à écouter ({len(already)} déjà faits)", file=sys.stderr)
    if todo:
        transcribe_all(load_listener(args.device), args, clips, todo)


if __name__ == "__main__":
    main()
