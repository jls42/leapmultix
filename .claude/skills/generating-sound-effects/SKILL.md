---
name: generating-sound-effects
description: >-
  Fabrique des bruitages pour LeapMultix par le code (synthese.py, sans service payant ni licence
  tierce), les fait écouter et choisir au propriétaire sur une page publiée en artifact privé (le
  choix reste dans le stockage de la page, que Claude relit), puis installe le son choisi dans le
  jeu. ElevenLabs et Google Flow restent possibles pour un son que le code ne sait pas faire. À
  utiliser quand on
  crée du contenu qui a besoin d'un son : un coup, un clic, une récompense, un effet de jeu
  d'Arcade (« un effet sonore », « un bruit quand… », « générer des sons »). Pas pour les
  phrases lues à voix haute : c'est le skill generating-voice-clips, et rien de neuf n'y est
  dit sans réenregistrement payant.
---

# Bruitages

## D'abord par le code

Depuis le 31/12/2026, les treize sons les plus courants du jeu sont fabriqués par `synthese.py` :
sinus et bruit filtré, aucun fichier son en entrée. Le propriétaire les a choisis à l'écoute. Un
bruitage de jeu est souvent une note qui glisse ou un petit choc, pas un bruit d'objet : une vraie
carte ou un vrai ballon enregistrés ont été refusés 13 fois sur 15.

```bash
python3 -I .claude/skills/generating-sound-effects/synthese.py verifier
python3 -I .claude/skills/generating-sound-effects/synthese.py ecrire <scratchpad>/sons [son…]
```

- **Partir du besoin** : ce que l'enfant fait, ce que le son doit lui dire, et le son qu'il
  remplace. Quand un son plaît déjà, rester au plus près : onze choix sur treize ont été la prise
  la plus proche de l'ancien son.
- **Une recette par son**, avec trois ou quatre variantes nommées (« plus grave », « plus court »)
  sur la page d'écoute, à côté du son actuel.
- **Mesurer avant de montrer** : durée, courbe de hauteur, volume par bande et spectrogramme. Caler
  sur le sommet du son et non sur son début, sinon un tic très court paraît faux.
- **Après le choix**, ne garder que la recette choisie ; `verifier` doit dire « conforme » partout.
- **Trois sons viennent de Google Flow** (`miam`, `tir-laser`, `etoile`), découpés dans des vidéos
  de 8 s en 360p où le même bruit revient quatre fois.
- **Pas d'ElevenLabs dans l'appli F-Droid** : ses conditions interdisent les fichiers isolés et la
  sous-licence.

La suite vaut pour un son généré par ElevenLabs.

## Repères

Premier lot : le maillet de MultiPop (16/11/2026), six sons de 0,5 s pour 36 crédits, « pop-2 »
choisi. Le lot `lots/tir-aventure-2.json` sert de modèle (consignes selon le guide d'ElevenLabs,
durée libre, modèle v3) ; `lots/maillet.json` montre un son qui part avec un son du jeu
(`reference`).

## Règles

- **Le propriétaire choisit** sur la page d'écoute ; rien n'entre dans le jeu avant. Il a donné
  son accord pour générer (« si besoin génère des sons via ElevenLabs ») : dire le coût avant et
  après, en crédits.
- **La clé** ELEVENLABS_API_KEY vient du fichier que donne `LEAPMULTIX_VOICES_ENV`, sinon du `.env`
  du dépôt des voix, lue sur sa seule ligne par `generate.py` ; jamais affichée, jamais cherchée
  ailleurs.
- **Pour des enfants de 6 à 12 ans** : doux, rigolo, jamais agressif ni effrayant.
- **Consignes selon le guide d'ElevenLabs** (elevenlabs.io/docs/overview/capabilities/sound-effects) :
  en anglais, courtes et concrètes, l'action et son cadre (« Retro arcade laser gun firing a
  single shot ») ; ni consigne négative (« no voice »), ni adjectif de style (« child
  friendly ») : au premier tour du tir de l'Aventure, ces consignes-là n'ont rien donné de bon.

## Procédure

```
- [ ] 1. Le lot : moment du jeu, consignes, plafond
- [ ] 2. Génération, puis mesure
- [ ] 3. Page d'écoute publiée, choix relu
- [ ] 4. Installation dans le jeu, tests, Chrome
```

### 1. Le lot

`lots/<nom>.json` : `lot`, `title` (titre de la page), `intro`, `ceiling` (crédits au plus),
`sounds` (nom, consigne, `variations`, `promptInfluence` : 0,7 suit mieux la consigne que le
0,5 par défaut) et, si le son part avec un son du jeu, `reference` (fichier, libellé du bouton,
son volume dans le jeu, celui du nouveau son, délai). Durée : sans `duration`, le modèle la
choisit, et c'est le conseil du guide (une durée imposée très courte tronque le son ; 0,5 s est
le minimum de l'API) ; le silence se coupe à l'installation. Modèle : `model` du son, sinon du
lot, sinon v2 ; prendre `eleven_text_to_sound_v3`, meilleur sur les sons musicaux et les
consignes à plusieurs éléments (v2 retiré le 01/03/2027). Deux ou trois variantes par consigne,
trois consignes de styles différents. `generate.py plan <lot>` donne la dépense au plus (prix
documenté : 40 crédits par seconde, 3 s comptées pour une durée libre ; facturé : 6 crédits
pour 0,5 s le 16/11, 55 par son en durée libre le 19/11).

### 2. Génération et mesure

```bash
python3 -I .claude/skills/generating-sound-effects/generate.py usage
python3 -I .claude/skills/generating-sound-effects/generate.py generate <lot>
```

Sons et fiches dans `analysis/sons/<lot>/` (non versionné : le lot versionné garde les
consignes, le choix va dans `chosen`). Un son déjà là n'est pas refait : le lot se reprend.

### 3. Page d'écoute

```bash
python3 -I .claude/skills/generating-sound-effects/page.py <lot> <scratchpad>/page-<lot>
```

Le script mesure chaque son (un ou plusieurs coups, attaque, crête), écarte un son presque muet,
ramène les autres à la même force et affiche le `file_path` et la table `files` à publier :
Artifact avec `capabilities: {"db": {}}`. Une description écrite après écoute des mesures se
met dans `notes` du lot (`{"pop-2": "…"}`) ; sinon la page montre les mesures. Le choix se relit
avec ArtifactData : collection `choix`, document `<lot>` (`{choix, note}` ; `aucun` : refaire).

Après deux tours sans choix, ne pas en lancer un troisième à l'aveugle : pour la bonne réponse,
quatre tours d'écoute n'ont rien donné, et une page de réglage en direct a suffi (zéro crédit).
Le propriétaire y règle lui-même un son synthétisé par la page (instrument, hauteur, écart
entre deux coups, longueur, douceur) et coche ce qui manque ; le réglage enregistré se rend à
l'identique en `.wav` (lot `bonne-reponse-5`, `chosen: "reglage"` et son `reglage`).

### 4. Installation

- **En `.wav`** dans `assets/sounds/` : la liste hors ligne (`scripts/precache-list.mjs`) ne
  prend pas les `.mp3`. Raccourcir au son utile, avec un fondu de 50 ms :
  `ffmpeg -i <page>/a/<id>.mp3 -t 0.3 -af "afade=t=out:st=0.25:d=0.05" -ac 1 -c:a pcm_s16le assets/sounds/<nom>.wav`
  (la version de la page est déjà à la bonne force).
- **Au catalogue** de `js/core/audio.js` (`sounds`, et `soundVolumes` si le son part avec un
  autre : 0,7 pour le maillet, sous la bonne réponse jouée à 0,4), puis
  `AudioManager.playSound('<nom>')` **dans le geste du joueur** (le gestionnaire de la tape ou
  de la touche), comme le son de la réponse : lancé plus tard par la boucle du jeu, Safari peut
  le refuser, et `playSound` se tait alors sans rien dire. Le maillet sonne donc à la tape, et
  touche le monstre 80 ms plus tard. `npm run precache:update`.
- **Test** : `jest.spyOn(AudioManager, 'playSound')`, compter les appels du son juste après le
  geste, et jamais quand il ne doit pas sonner ; le voir échouer en retirant l'appel.
- **Chrome** : avant le chargement, envelopper `window.Audio` (`initScript` qui note la source
  et l'heure de chaque son créé, et si `play()` a été accepté) pour mesurer quand il part et
  s'il part. Safari sur iPhone reste à essayer en vrai. En local, les modules du jeu sont
  chargés sans `?v=` : un script de mesure les importe sous la même adresse, sinon il obtient
  une autre copie du module (taille du plateau inconnue, points faux d'un facteur 3).
