---
name: adding-characters
description: >-
  Ajoute un personnage jouable à LeapMultix (un avatar, comme le renard, le panda, la licorne,
  le dragon ou l'astronaute) sans oublier une image ni un endroit du code : tête et corps, poses
  et véhicules des jeux d'Arcade, fonds, vidéo d'accueil, ami des jeux, textes en trois langues,
  costume de chaque fête. À utiliser quand le propriétaire demande « un nouveau personnage »,
  « ajoute un avatar », « un sixième héros », une mascotte de plus à choisir ou à débloquer.
  Pas pour costumer les personnages pour une fête (skill dressing-for-events), ni pour un
  nouveau monstre, un décor ou un objet d'un jeu : ils ne touchent pas la liste des avatars.
---

# Ajouter un personnage jouable

Les cinq personnages datent du premier commit : aucun ajout ne sert d'exemple, cette marche à
suivre vient du code (relevé du 01/12/2026). Un personnage est un identifiant de `AVATAR_IDS`
(`js/core/avatars.js`) : une partie du jeu suit cette liste toute seule, le reste est fait de
listes écrites à la main (étape 3). Pour retrouver tous les endroits et toutes les images :

```bash
command grep -rn -i "unicorn\|licorne" js scripts tools tests-esm index.html sw.js \
  assets/translations | command grep -v "prompts.tsv" | cut -c1-160
find assets/images img assets/videos -iname "*unicorn*" -o -iname "*licorne*" | sort
```

## Règles

- **Le propriétaire choisit** le personnage : identifiant, nom en fr, en et es, allure, couleur
  du kart, phrase d'accueil. Il valide le corps seul, puis la planche, avant toute série.
- **Chaque lot d'images dessiné par un outil de génération demande son accord**, à chaque
  fois ; les clips de la phrase d'accueil aussi (payants).
- **Un profil déjà enregistré se lit à l'identique** : on ajoute un identifiant, on n'en
  renomme ni n'en retire aucun, on n'écrit rien dans les profils. Le nouveau se choisit à la
  création d'un joueur ; un joueur existant le débloque avec ses pièces (`AVATAR_PRICE`).
- **Pour des enfants de 6 à 12 ans**, dans le style des cinq autres : mignon, jamais
  effrayant, aucun texte dans une image, reconnaissable sur une vignette de 56 px.
- **Identifiant** : un mot en minuscules, sans chiffre ni tiret, comme `fox` (des tests le
  lisent par `[a-z]+`), libre dans les traductions, où il est la clé du nom. Jamais `renard`,
  `licorne` ni `astronaute`, anciens noms que `js/avatar-heads.js` ramène aux actuels.

## Procédure (copier la liste et la cocher)

```
- [ ] 1. Personnage choisi, images à produire comptées
- [ ] 2. Dessins de base, corps puis planche validés
- [ ] 3. Branchement dans le code
- [ ] 4. Textes fr, en, es et phrase d'accueil
- [ ] 5. Costume de chaque fête
- [ ] 6. Fonds WebP, variantes, liste hors ligne
- [ ] 7. Tests
- [ ] 8. Chrome : chaque écran, chaque jeu, 390 px
- [ ] 9. Version, PR, mise en ligne
```

### 1. Images à produire

Huit dessins de 1024 × 1024 sur fond transparent, dans `assets/images/arcade/` :

- `<id>.png`, le corps, tourné vers la droite : MultiMiam, tireur de MultiGoal, ami de
  MultiInvaders et de MultiPop, scène de l'Aventure ;
- `<id>_head_avatar.png`, la tête : « Qui joue ? », accueil, Personnalisation, tableau de bord ;
- `<id>_frappe.png` et `<id>_joie.png`, les poses du tireur de MultiGoal, vers la droite ;
- `<id>_snake_head.png`, la tête sous une capuche de serpent (MultiSnake) ;
- `<id>_voiture.png`, le personnage dans son kart, vu de l'arrière (MultiTurbo) ;
- `<id>_vaisseau.png` et `<id>_vaisseau_2.png`, ses deux fusées de MultiInvaders.

Et autour d'eux :

- **Six petits PNG de repli**, réduits de ces dessins : `<id>_right_128x128.png` (corps),
  `<id>_head_avatar_128x128.png`, `<id>_vaisseau_256x256.png`, `<id>_vaisseau_2_256x256.png`,
  `spaceship_<id>.png` et `spaceship_<id>_2.png` (les fusées en 128 px). Commande :
  `convert <dessin>.png -resize 128x128 <petit>.png` (`256x256` pour ceux de 256 px). Elle
  redonne au pixel près ceux de la licorne, sauf `spaceship_unicorn.png`, un peu différent.
- **Fonds** : `img/background_<id>_NNN.png`, 1536 × 1024, image pleine, numérotés depuis 001.
  Les cinq personnages en ont 14 à 17 au tirage : le nombre se décide avec le propriétaire.
- **Vidéo d'accueil** : `assets/videos/<base>_720.mp4`, `<base>_720.webm` et
  `mobile/<base>_mobile.mp4` (5 s, carrés, muets, 720 et 480 px), qu'aucun script du dépôt ne
  produit : la demander au propriétaire. Une petite scène en trois temps (élan, gag, regard vers
  l'enfant) jouée par tout le corps : un simple salut de la main a été refusé. Sans elle, la création du joueur
  passe vidéo et phrase d'accueil, et le bouton qui la rejoue écrit une erreur en console.
- **Par fête** de `SEASONS` (`js/core/seasons.js`, quatre aujourd'hui) : corps, tête, tête de
  serpent, kart, deux fusées et `worlds` fonds (8), plus les deux poses si la fête porte
  `poses` (Noël). Pour les quatre : 26 images, 32 fonds. MultiMemory ne dessine aucun héros.
- **Image des héros**, au choix du propriétaire : `assets/social/leapmultix-social-card.webp`
  et ses versions de fête montrent cinq mascottes, nommées par `seo_hero_alt` et `index.html`.

### 2. Dessins de base

Un lot `scripts/seasons/<lot>/prompts.tsv`, une ligne par image (cible, références, format,
consigne), lancé en tâche de fond : `bash scripts/seasons/dress-up.sh <lot>` (journal et
planche dans `analysis/seasons/<lot>/`). Formats : `carre-transparent`, `paysage` pour les
fonds. Lots hors fête à imiter : `multiturbo-voiture`, `serpent-capuches`, `fonds-renard`.
Quota, reprise, image à refaire : skill `dressing-for-events`, étape 4 et pièges.

D'abord le corps, seul, montré au propriétaire. Validé, il sert de référence au reste, avec
l'image du renard de la même famille : `fox_voiture.png` puis le corps pour le kart, la tête
puis `fox_snake_head.png` pour la capuche (la première référence fixe la place et la taille).
Ensuite les petits PNG, puis la planche : même côté, lisible en petit, sans halo ni texte.

### 3. Branchement dans le code

- `js/core/avatars.js` : `AVATAR_IDS`.
- `js/arcade-sprite-catalog.js` : `AVATARS` (corps et petit PNG ; `facing: 'left'` seulement
  si le dessin regarde à gauche), `HERO_POSES`, deux entrées de `SPACESHIP_SOURCES`. Karts,
  têtes de serpent et têtes suivent `AVATARS`.
- `js/modes/ArcadeMode.js` : `overrides` de `getSpaceshipVariants` (fusées de 256 px).
- `js/arcade-invasion.js` et `js/arcade-multipop.js` : `FRIEND_AVATARS`, les amis.
- `js/multiturbo-renderer.js` : `CAR_COLORS`, la couleur du kart, différente des autres.
- `js/main-helpers.js` : `avatarAvailableImages`, les numéros de ses fonds.
- `js/VideoManager.js` : `CHARACTER_VIDEOS` s'il a une vidéo, et `defaultMessages`.
- `index.html` : un bouton dans chacun des deux groupes, `creation-avatar` et
  `customization-avatar`, avec les mêmes attributs que ses voisins (test).
- `tools/find-unused-i18n.mjs` (`avatarNames`, `KEEP_DEFAULTS`) et `tools/i18n-keep.json`.

### 4. Textes

Dans `assets/translations/fr.json`, `en.json` et `es.json` : `<id>` (son nom : libellé des
boutons, texte de son image en Aventure) et `character_intro_<id>` (sa phrase d'accueil), puis
`npm run i18n:compare`. Cette phrase est dite à voix haute (`scripts/voice/corpus.mjs` lit
`AVATAR_IDS`) : le verrou du corpus échoue exprès, et ses clips se génèrent et se publient
avant la fusion (payant : `.claude/rules/phrases-parlees.md`, skill `generating-voice-clips`).

### 5. Costumes des fêtes

`tests-esm/season-images.esm.test.mjs` parcourt `AVATAR_IDS` pour chaque fête et échoue tant
qu'une image costumée manque : les costumes ne se remettent pas à plus tard. Par fête, le
propriétaire choisit le costume, puis les lignes s'ajoutent à sa liste `prompts.tsv` (ou à un
lot à part, comme les karts) : skill `dressing-for-events`, étapes 1, 3 et 4, lui-même à
compléter ensuite (costume de chaque personnage, nombre de fusées), avec son accord.

### 6. Variantes et hors ligne

`npm run assets:backgrounds` (WebP des fonds, versionnés), `npm run assets:generate`
(variantes non versionnées : long, en tâche de fond), puis `npm run precache:update` : `sw.js`
reçoit les lignes qu'a la licorne (`command grep -i "unicorn\|licorne" sw.js`), aucune de fête.

### 7. Tests

- Dans `tests-esm/`, suivent `AVATAR_IDS` et nomment ce qui manque : `season-images`,
  `main-helpers` (chaque fond, PNG et WebP), le verrou du corpus. Les voir échouer d'abord.
- Listes de cinq à compléter (`command grep -rn "'astronaut'" tests-esm`) : `avatar-heads`,
  `main-helpers`, `arcade-sprites`, `scripts/arcade-variants`, `multiturbo-renderer` (cinq
  couleurs), `arcade-multipop` (amis), `modes/challenge-adventure-ui`, `e2e/screen-images`.
- Batterie complète du `CLAUDE.md`, après `npm run assets:generate`.

### 8. Chrome

Un joueur neuf choisit le personnage, un joueur existant l'achète : « Qui joue ? », vidéo et
phrase d'accueil, accueil, Personnalisation, tableau de bord, Aventure, les sept jeux (deux
fusées dans MultiInvaders). Avec un autre personnage : le nouveau en ami dans MultiInvaders et
MultiPop. Chaque fête par `?saison=<id>`. Souris et clavier, console sans erreur, 390 px.
Partout, vérifier qu'on voit le nouveau personnage, pas le renard.

### 9. Mise en ligne

`APP_VERSION` et `VERSION` de `sw.js` ensemble, commits avec `helping-with-commits`, PR et
boucle des analyseurs, prod vérifiée : skill `shipping-a-version`.

## Pièges

- **Le renard à la place, sans erreur** : `avatarSpec`, `headSpec`, `kartSpec`,
  `snakeHeadSpec`, `carColors` et `normalizeAvatarId` rendent le renard pour un nom inconnu.
  À l'inverse, présent dans `AVATARS` mais absent de `HERO_POSES`, `heroPoseSpecs` plante.
- **Fusées** : sans ses deux entrées dans `SPACESHIP_SOURCES`, `spaceshipSpec` rend la fusée
  sans pilote. Trois personnages ont des fusées au nom français (`renard_vaisseau`…).
- **Clause de style** : `scripts/seasons/style.txt` s'ajoute à chaque consigne et dit « ne
  redessine pas le personnage : habille-le ». Pour le premier dessin, écrire que les images
  jointes ne servent que de modèle de style, comme `scripts/seasons/multipop-maillet/prompts.tsv`.
- **Déploiement** : un PNG ajouté à `assets/images/` fait refaire toutes les variantes par la
  CI (`.claude/rules/deploiement.md`). La prod sert ensuite les images 30 jours sans les
  revérifier : une image redessinée qui doit se voir tout de suite change de nom.
