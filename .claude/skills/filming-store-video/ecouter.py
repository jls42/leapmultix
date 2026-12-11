"""Ce que Whisper entend dans des phrases de voix off ou dans la piste d'une vidéo montée.

La session ne peut pas écouter : c'est un contrôle des mots et de leur place (secondes), pas de
la qualité de la voix. Sur une vidéo, la voix off de l'accueil doit s'entendre dès le début.

  <python du venv de Whisper> .claude/skills/filming-store-video/ecouter.py <langue> <fichiers…>

Le venv est celui de voice:review (scripts/voice/requirements-whisper.txt, chaque paquet
vérifié par son empreinte) ; le modèle est celui de scripts/voice/whisper_transcribe.py, au
commit qu'il fixe.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts" / "voice"))
from whisper_transcribe import load_model  # noqa: E402 -- chemin du dépôt ajouté juste avant

LANGS = ("fr", "en", "es", "pt", "de", "it", "ja", "ko", "ar", "hi")


def read_args(argv):
    """La langue et les fichiers à écouter ; quitte avec un message si l'appel est faux."""
    if len(argv) < 3 or argv[1] not in LANGS:
        sys.exit(f"usage : ecouter.py <langue> <fichiers…> ; langues : {' '.join(LANGS)}")
    files = [Path(name) for name in argv[2:]]
    missing = [str(path) for path in files if not path.is_file()]
    if missing:
        sys.exit(f"fichier absent : {', '.join(missing)}")
    return argv[1], files


def print_heard(model, lang, path):
    """Une ligne par segment entendu : langue, fichier, début-fin en secondes, texte."""
    segments, _ = model.transcribe(str(path), language=lang, beam_size=5, vad_filter=False)
    for segment in segments:
        print(f"{lang} {path.name} {segment.start:6.2f}-{segment.end:6.2f} {segment.text.strip()}")


def main():
    lang, files = read_args(sys.argv)
    model = load_model("large-v3-turbo", "auto")
    for path in files:
        print_heard(model, lang, path)


if __name__ == "__main__":
    main()
