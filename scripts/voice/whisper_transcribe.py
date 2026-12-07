#!/usr/bin/env python3
"""Transcrit les clips d'une voix avec Whisper, en local (faster-whisper), pour contrôle.

Usage :
  python3 scripts/voice/whisper_transcribe.py --manifest <dépôt>/manifests/fr/<version>.json \\
      --clips <dépôt>/clips/fr/<version> --lang fr --out transcripts-fr.jsonl

Écrit une ligne JSON par clip : {"key": ..., "sha256": ..., "heard": ...}, que lit
`node scripts/voice/check.mjs --transcripts`. Reprend là où il s'est arrêté : un clip déjà
transcrit dans le fichier de sortie (ou dans ceux de --also-done) est sauté, sauf si son
contenu a changé depuis (sha256 du manifeste différent, clip refait par --redo).

Plusieurs processus se partagent un GPU avec --shard K/N (clips dont le rang modulo N vaut
K), chacun avec son fichier de sortie ; concaténer les fichiers pour check.mjs.

Seconde écoute (voice:review la lance sur les clips signalés) : --keys <fichier.txt> ne
transcrit que ces empreintes, --listen <nom> marque les lignes écrites ({"listen": nom}) pour
qu'elles s'ajoutent à la première écoute sans la remplacer, --lead-silence <secondes> met du
silence autour du son (Whisper avale parfois le premier mot d'un clip qui démarre net) et
--prompt <texte> lui donne le vocabulaire de la langue avant l'écoute, jamais la phrase attendue.

Un agent lance ce script (skill generating-voice-clips) : chaque chemin est résolu, liens
compris, avant tout accès au disque. Il est refusé s'il sort du dossier courant, du dossier
personnel et du dossier temporaire, ou s'il n'a pas le type attendu : manifeste .json,
dossier des clips, fichiers de transcriptions .jsonl (ceux de --also-done existent déjà).

Installation (une fois), chaque paquet vérifié par son empreinte :
  python3 -m venv .venv-whisper
  .venv-whisper/bin/pip install --require-hashes --only-binary :all: \\
      -r scripts/voice/requirements-whisper.txt
Le modèle (large-v3-turbo, ~1,6 Go) se télécharge au premier lancement, au commit fixé par
MODEL_REVISIONS ; sur GPU NVIDIA, compter une dizaine de minutes pour 7 500 clips, bien plus
sur CPU.
"""

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path

# Commit du modèle sur le Hub : sans lui, chaque chargement demande le commit de « main » et
# prend le nouveau s'il a bougé, donc d'autres transcriptions, sans relecture. Pour en changer :
# mettre le nouveau commit ici, puis comparer les transcriptions avant et après.
MODEL_REVISIONS = {"large-v3-turbo": "0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf"}


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--clips", required=True)
    parser.add_argument("--lang", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--model", default="large-v3-turbo")
    parser.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    parser.add_argument("--shard", default="0/1", help="part K/N des clips (défaut : tous)")
    parser.add_argument("--also-done", action="append", default=[],
                        help="autre fichier de transcriptions dont les clips sont sautés")
    parser.add_argument("--keys", help="fichier .txt d'empreintes : seuls ces clips sont écoutés")
    parser.add_argument("--listen", default=None,
                        help="nom de cette écoute, écrit dans chaque ligne (seconde écoute)")
    parser.add_argument("--lead-silence", type=float, default=0.0,
                        help="secondes de silence ajoutées avant et après le son")
    parser.add_argument("--prompt", default=None,
                        help="vocabulaire donné à Whisper avant l'écoute")
    args = parser.parse_args()
    if not 0 <= args.lead_silence <= 5:
        raise SystemExit("--lead-silence : de 0 à 5 secondes")
    # Aucun chemin ne sert tel que tapé : chacun est remplacé par sa version vérifiée
    args.manifest = existing_file("--manifest", args.manifest, ".json")
    args.clips = existing_dir("--clips", args.clips)
    args.out = output_file("--out", args.out)
    args.also_done = [existing_file("--also-done", extra, ".jsonl") for extra in args.also_done]
    args.keys = existing_file("--keys", args.keys, ".txt") if args.keys else None
    return args


def allowed_roots():
    """Arborescences où le script lit et écrit : dossiers courant, personnel et temporaire"""
    return {os.path.realpath(root) for root in (os.getcwd(), Path.home(), tempfile.gettempdir())}


# Les accès au disque qui suivent sont marqués pour SonarCloud (pythonsecurity:S8707) :
# chaque chemin y arrive résolu, confiné à ces arborescences et contrôlé par type (fonctions
# ci-dessous), une validation que son analyse de flux ne suit pas.
def resolved(flag, value):
    """Chemin réel d'un argument, liens résolus, refusé hors des arborescences permises"""
    path = os.path.realpath(value)
    for root in allowed_roots():
        if os.path.commonpath([root, path]) == root:
            return path
    raise SystemExit(f"{flag} {value} : hors des dossiers courant, personnel et temporaire")


def existing_file(flag, value, suffix):
    path = resolved(flag, value)
    if not (path.endswith(suffix) and os.path.isfile(path)):
        raise SystemExit(f"{flag} {value} : fichier {suffix} introuvable")
    return Path(path)


def existing_dir(flag, value):
    path = resolved(flag, value)
    if not os.path.isdir(path):
        raise SystemExit(f"{flag} {value} : dossier introuvable")
    return Path(path)


def output_file(flag, value):
    """Transcriptions .jsonl : fichier existant (reprise) ou à créer dans un dossier existant"""
    path = resolved(flag, value)
    if not path.endswith(".jsonl"):
        raise SystemExit(f"{flag} {value} : fichier .jsonl attendu")
    creatable = not os.path.exists(path) and os.path.isdir(os.path.dirname(path))
    if not (os.path.isfile(path) or creatable):
        raise SystemExit(f"{flag} {value} : ni un fichier, ni à créer dans un dossier existant")
    return Path(path)


def load_model(name, device):
    import ctranslate2
    from faster_whisper import WhisperModel

    if device == "auto":
        device = "cuda" if ctranslate2.get_cuda_device_count() > 0 else "cpu"
    compute = "float16" if device == "cuda" else "int8"
    revision = MODEL_REVISIONS.get(name)
    pinned = f"commit {revision[:12]}" if revision else "sans commit fixé"
    print(f"Modèle {name} ({pinned}) sur {device} ({compute})", file=sys.stderr)
    return WhisperModel(name, device=device, compute_type=compute, revision=revision)


def done_pairs(out, listen=None):
    """Clips déjà transcrits par cette écoute : (empreinte, sha256) ; sha256 vaut None pour une
    ligne ancienne. Une ligne sans nom d'écoute est de la première écoute."""
    if not out.exists():
        return set()
    with out.open(encoding="utf-8") as handle:  # NOSONAR - chemin validé (resolved)
        lines = [json.loads(line) for line in handle if line.strip()]
    return {(line["key"], line.get("sha256")) for line in lines if line.get("listen") == listen}


def wanted_keys(path):
    """Empreintes d'un fichier --keys, une par ligne ; None sans fichier : tous les clips"""
    if path is None:
        return None
    with path.open(encoding="utf-8") as handle:  # NOSONAR - chemin validé (resolved)
        return {line.strip() for line in handle if line.strip()}


def is_done(key, sha256, already):
    """Transcrit dans l'état actuel du clip, ou par une ligne ancienne sans sha256"""
    return (key, sha256) in already or (key, None) in already


def pending(clips, already, shard, only=None):
    """Clips de la part K/N (--shard) qui restent à transcrire, parmi ceux de --keys s'il y en a"""
    part, parts = (int(n) for n in shard.split("/"))
    return [key for index, key in enumerate(sorted(clips))
            if index % parts == part
            and (only is None or key in only)
            and not is_done(key, clips[key].get("sha256"), already)]


def sound_of(path, lead_silence):
    """Ce que Whisper écoute : le fichier tel quel, ou son contenu entre deux silences"""
    if lead_silence <= 0:
        return str(path)
    import numpy
    from faster_whisper.audio import decode_audio

    rate = 16000
    silence = numpy.zeros(int(lead_silence * rate), dtype=numpy.float32)
    return numpy.concatenate([silence, decode_audio(str(path), sampling_rate=rate), silence])


def transcribe_all(model, args, clips, todo):
    """Ajoute au fichier de sortie une ligne par clip transcrit"""
    with args.out.open("a", encoding="utf-8") as out:  # NOSONAR - chemin validé (resolved)
        for index, key in enumerate(todo, 1):
            segments, _ = model.transcribe(
                sound_of(args.clips / f"{key}.mp3", args.lead_silence),
                language=args.lang,
                beam_size=5,
                temperature=0.0,
                vad_filter=False,
                condition_on_previous_text=False,
                without_timestamps=True,
                initial_prompt=args.prompt,
            )
            heard = "".join(segment.text for segment in segments).strip()
            line = {"key": key, "sha256": clips[key].get("sha256"), "heard": heard}
            if args.listen:
                line["listen"] = args.listen
            out.write(json.dumps(line, ensure_ascii=False) + "\n")
            if index % 250 == 0:
                out.flush()
                print(f"  {index}/{len(todo)}", file=sys.stderr)


def main():
    args = parse_args()
    clips = json.loads(args.manifest.read_text(encoding="utf-8"))["clips"]  # NOSONAR - validé
    already = done_pairs(args.out, args.listen)
    for extra in args.also_done:
        already |= done_pairs(extra, args.listen)
    todo = pending(clips, already, args.shard, wanted_keys(args.keys))
    print(f"{len(todo)} clips à transcrire ({len(already)} déjà faits)", file=sys.stderr)
    if todo:
        transcribe_all(load_model(args.model, args.device), args, clips, todo)


if __name__ == "__main__":
    main()
