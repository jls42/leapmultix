---
name: capturing-store-screenshots
description: >-
  Refait les captures d'écran de la fiche Google Play de l'appli LeapMultix : Chrome sans
  fenêtre photographie le jeu que l'appli embarque, treize écrans par langue (fr, en, es) et
  par format (téléphone, tablettes de 7 et 10 pouces) ; les images se regardent une à une, se
  convertissent en JPEG et se rangent dans le dépôt de l'appli, et huit d'entre elles vont sur
  la fiche. À utiliser quand le propriétaire dit « refais les captures de la fiche », « mets à
  jour les screenshots du Play Store », « il manque la capture du nouveau jeu », après un
  changement d'écran ou un nouveau jeu, ou pour les « captures du README ». Pas pour la vidéo
  de la fiche : c'est le skill filming-store-video. Pas pour téléverser dans la Play Console
  ni publier : c'est le skill publishing-on-google-play du dépôt de l'appli.
---

# Captures de la fiche : prendre, regarder, ranger

Un seul script ici, `capturer.mjs`. Il ouvre le jeu avec `base.mjs` et `modes.mjs` du skill
voisin `filming-store-video` (site capturé, joueur de la langue, langue choisie dans le menu).
Il faut le Chrome de Puppeteer (`npm install`) et ImageMagick. Les images brutes vont dans
`analysis/`, que git ignore ; les JPEG finis dans le dépôt voisin, `../leapmultix-android`.

## Règles

- **De vraies captures du jeu de l'appli** : le `www/` du dépôt voisin quand il existe
  (`LEAPMULTIX_ANDROID` pour un autre emplacement, `RACINE` pour un autre site), sinon ce
  dépôt. Le script écrit `site capturé : …` : lire cette ligne.
- **Aucune fête à l'image** : `?saison=aucune`, posé par `base.mjs`.
- **Chaque capture se regarde, une à une**, avant d'être rangée : `prise` ne dit pas « bonne ».
- **Un ami tiré au sort peut être à l'image** (MultiPop, MultiInvaders) : ce que le propriétaire
  veut écarter des visuels de la fiche est dans les notes privées (`CLAUDE.local.md`), à lire.
- **Le propriétaire décide** des huit captures de la fiche et de leur ordre. Il voit les
  images avant tout téléversement, et l'envoi pour examen est son geste.
- **Les images entrent dans le dépôt de l'appli par une PR** : lire d'abord son `CLAUDE.md`.

## Procédure (copier la liste et la cocher)

```
- [ ] 1. Le site capturé : le www/ de l'appli, à la version à montrer
- [ ] 2. Les écrans à prendre, et les huit de la fiche dans leur ordre
- [ ] 3. Les formats : téléphone, tablettes de 7 et 10 pouces
- [ ] 4. Prendre une langue, puis les deux autres
- [ ] 5. Regarder chaque capture, reprendre celles qui ne vont pas
- [ ] 6. Convertir en JPEG, contrôler tailles et réglages
- [ ] 7. Ranger dans le dépôt de l'appli (PR)
- [ ] 8. Mettre les README à jour
- [ ] 9. Montrer au propriétaire, puis téléverser avec le skill de publication
```

### 1. Sur quoi capturer

La fiche montre l'appli : capturer son `www/`, à la version qui sera sur le Play Store.
`grep -m1 'const VERSION' ../leapmultix-android/www/sw.js` dit laquelle il contient. S'il est
en retard, le refaire avec les scripts de l'appli (documentation de construction de son dépôt).

### 2. Les treize écrans

- `01-accueil` : l'accueil du joueur, opérations et modes.
- `02-quiz-erreur` : le Quiz après une erreur, avec l'explication.
- `03-aventure-menu` : les niveaux de l'Aventure. `04-arcade-menu` : le haut du menu Arcade.
- `09-decouverte-table` : la première table de la Découverte. `10-defi-question` : la
  première question du Défi, après le compte à rebours.
- `05-multimiam`, `06-multipop`, `07-multigoal`, `08-multimemory`, `11-invasion`,
  `12-multisnake` : le jeu 2,5 s après son lancement, sans y avoir joué.
- `13-multiturbo` : la voiture dans la voie de la bonne réponse, les portes à mi-route.

Le numéro d'un fichier n'est pas sa place sur la fiche. Elle en montre huit par format, le
maximum de Google Play, dans le même ordre pour les trois langues. Le 1/12/2026 : 01, 02, 13,
03, 04, 06, 09, 10. L'ordre en cours se lit dans l'« Aperçu » du `README.md` de l'appli.

Un écran qui change se reprend dans les trois langues et les trois formats. Un nouveau jeu :
une ligne de plus dans `SCREENS` de `capturer.mjs`, au numéro suivant (`gameScreen('<jeu>')`,
avec un geste s'il faut montrer une réponse), et `04-arcade-menu` à reprendre, son texte
comptant les jeux. Demander au propriétaire quelle capture il remplace parmi les huit.

### 3. Les trois formats

Portrait, écran tactile ; la photo est celle de la fenêtre, pas de la page entière.

- `telephone` : fenêtre de 432 × 768 points à la densité 2,5, image de **1080 × 1920**. La
  Play Console doit l'afficher « 9:16 », le format qu'elle demande pour mettre un jeu en avant.
- `tablette-7` : 600 × 960 points à la densité 2, image de **1200 × 1920**.
- `tablette-10` : 800 × 1280 points à la densité 2, image de **1600 × 2560**.

### 4. Prendre

```bash
SORTIE=analysis/captures-fiche/v117   # un dossier par série
node .claude/skills/capturing-store-screenshots/capturer.mjs "$SORTIE" fr
node .claude/skills/capturing-store-screenshots/capturer.mjs "$SORTIE" fr telephone 06-multipop
```

Après la langue, chaque nom est un format ou un écran ; sans nom, tout est pris, dans
`$SORTIE/<langue>/<format>/<écran>.png`. Chaque ligne dit `prise` ou `ÉCHEC` : un écran qui
n'est pas celui attendu n'est pas photographié, et la commande sort en erreur avec la liste
`à refaire`. Une langue à la fois, en tâche de fond (une capture seule : 17 s, le 1/12/2026).

### 5. Regarder chaque capture

Ouvrir chaque PNG en grand. Une planche par dossier montre la série d'un coup, sans plus :

```bash
montage "$SORTIE"/fr/telephone/*.png -tile 7x2 -geometry 216x384+4+4 "$SORTIE"/planche-fr.jpg
```

Dans chaque image : la langue de la fiche partout, aucune fête, l'écran dans l'état décrit
plus haut, aucun message d'erreur. Dans `02-quiz-erreur`, l'explication se lit ; dans
`13-multiturbo`, la voiture est sous la bonne réponse ; dans `06-multipop` et `11-invasion`,
regarder qui est à l'image (notes privées). Une capture à reprendre se relance seule.

### 6. Convertir en JPEG

```bash
for f in "$SORTIE"/*/*/*.png; do convert "$f" -strip -quality 90 "${f%.png}.jpg"; done
identify -format '%d/%f %wx%h Q=%Q %[jpeg:sampling-factor]\n' "$SORTIE"/*/*/*.jpg
```

Attendu : la taille exacte du format, `Q=90` et `1x1,1x1,1x1`, comme les captures en place.

### 7. Ranger dans le dépôt de l'appli

Même nom, même dossier, treize fichiers par dossier même si huit seulement vont sur la fiche :
`store/fiche/captures/<fr|en|es>/<telephone|tablette-7|tablette-10>/`.

```bash
for d in "$SORTIE"/*/*/; do
  cp "$d"*.jpg "../leapmultix-android/store/fiche/captures/${d#"$SORTIE"/}"
done
git -C ../leapmultix-android status --short   # rien d'autre que les captures attendues
```

### 8. Les README

- **Appli** : l'« Aperçu » de son `README.md` (et de ses traductions, s'il y en a) montre les
  huit captures `telephone` de la fiche, dans son ordre, chacune avec son texte alternatif.
  Un ordre ou une capture qui change s'y reporte : `grep -n "store/fiche/captures" README*.md`.
- **Jeu** : `docs/media/*.webp` est une autre série (2560 × 1600, prise sur ce dépôt à la
  taille d'un ordinateur, à la souris). Ce script ne la fait pas : chaque image y a été
  choisie à la main. Ses textes alternatifs sont dans `README.fr.md` et ses quatorze
  traductions (l'anglais : `README.md`).

### 9. Téléverser

Après l'accord du propriétaire sur les images. Marche à suivre et gestes de la console :
`../leapmultix-android/.claude/skills/publishing-on-google-play/SKILL.md`, étape « Fiche » et
section « La Play Console pilotée par Chrome ». Neuf rubriques (trois langues, trois
formats) ; une fiche modifiée repart en examen.

## Pièges rencontrés

- **Un ami tiré au sort** (novembre 2026) : le tirage change à chaque prise, dans MultiPop comme
  dans MultiInvaders. Regarder les neuf captures de chacun, pas une seule.
- **MultiTurbo** (30/11/2026) : un toucher sur la voie où la voiture est déjà lance le turbo.
  Le script passe d'abord par une voie voisine ; `TURBO_MS` (2600) règle l'instant de la photo.
- **Clips de voix** (1/12/2026) : `base.mjs` range les clips que le jeu joue dans
  `analysis/video-fiche/prises/<langue>/voix/`, même ici. `PRISES=<dossier>` les met ailleurs.
- **Play Console** (1/12/2026) : pour glisser une capture en 3e place, les suivantes ont été
  retirées puis renvoyées dans l'ordre. Retrait accepté par script, sur le bouton dont
  l'`aria-label` commence par « Supprimer » puis le nom du fichier ; ajout un fichier à la
  fois, dix secondes entre deux ; « Langue suivante » ne répond qu'à un clic par coordonnées,
  panneau latéral fermé. Relire ensuite l'ordre dans la page, rubrique par rubrique.
- **Examen** (28/11/2026) : neuf rubriques de captures seules, publiées en moins de 17 minutes.
