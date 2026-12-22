---
name: adding-arcade-games
description: >-
  Guide l'ajout d'un nouveau mini-jeu au mode Arcade de LeapMultix, de la proposition à la mise
  en ligne : maquette validée, règles, dessin et partie dans trois modules, liste complète des
  endroits à brancher (menu, scores, tableau de bord, images et fêtes, son, question lue par la
  voix, textes, pages du site, hors ligne, tests), version, puis vidéo de la fiche et appli
  Android. À utiliser quand le propriétaire demande « un nouveau jeu d'arcade », « ajoute un
  jeu », « un huitième jeu », une idée de mini-jeu, ou de reprendre un jeu commencé. Pas pour
  changer un jeu qui existe, ni pour un nouveau mode, ni pour habiller le jeu pour une fête
  (skill dressing-for-events).
---

# Ajouter un jeu d'Arcade

Cas d'école : MultiTurbo, septième jeu (course à trois voies, v116, 29 et 30/11/2026), commit
`8df8ece`, 117 fichiers. Un jeu d'Arcade n'a pas de registre unique : son identifiant se répète
dans le menu, le bandeau, les scores, les fêtes, le hors-ligne et une vingtaine de tests. Les
exemples portent les vrais noms de MultiTurbo (`multiturbo`, `arcade_turbo_title`).

## Règles

- **Le propriétaire valide avant tout code** : règles, nom et allure du jeu, sur une maquette ;
  puis chaque image dessinée par Codex et chaque son payant, coût annoncé.
- **Une partie compte à son premier geste** (`noteArcadePlay`) : un jeu lancé puis laissé ne
  répond jamais à la place de l'enfant.
- **La voix lit la question du jeu, sans que le propriétaire ait à le demander** : un jeu qui
  pose un calcul l'écrit par `writeArcadeQuestion` (`js/arcade-question.js`) et la voix le lit,
  dit court (« 7 fois 5 ? »). C'est une étape de la procédure (2, 6, 7 et 9), jamais une option.
- **Aucune autre phrase nouvelle n'est dite à voix haute** (`.claude/rules/phrases-parlees.md`),
  et **l'identifiant du jeu ne change plus** une fois en ligne : les profils le gardent.
- **Chaque commit se propose** (skill `helping-with-commits`) ; ceux de `.claude/` et de
  `CLAUDE.md` à part, avec l'accord du propriétaire.

## Procédure (copier la liste et la cocher)

```
- [ ] 1. Proposition et maquette validées par le propriétaire
- [ ] 2. Règles, dessin et partie : trois modules et leurs tests ; la question lue par la voix
- [ ] 3. Images (logo, images du jeu, versions de fête) et son
- [ ] 4. Points à brancher, thème par thème
- [ ] 5. Textes fr, en, es, pages hors du jeu, README
- [ ] 6. Tests qui énumèrent les jeux, pannes injectées
- [ ] 7. Chrome : 390 px, toucher, clavier, encoche, fête, question lue à chaque calcul
- [ ] 8. Version, liste hors ligne, batterie, commits, PR, analyseurs
- [ ] 9. Après la mise en ligne : prod, vidéo, captures, appli
```

### 1. Proposition et maquette

Écrire les règles, le barème, le réglage de chaque niveau, les gestes (doigt, souris, clavier)
et ce qui dépend du propriétaire : nom, images, son. Lui montrer une maquette jouable dessinée
par code, sur une page privée (artifact), et attendre son accord. Puis relire les règles avant
de coder : que se passe-t-il si l'enfant ne fait rien, se trompe, glisse au lieu de toucher ?

### 2. Règles, dessin, partie

Trois modules, comme `js/multiturbo-engine.js` (les règles : ni dessin ni DOM),
`js/multiturbo-renderer.js` (le plateau au canevas) et `js/arcade-multiturbo.js` (la partie :
gestes, score, sons, annonces aux lecteurs d'écran ; exporte `startTurboArcade`). Un jeu à
plateau dessiné où l'on choisit une réponse hérite d'`ArcadeBoardGame`
(`js/arcade-board-game.js`) et n'écrit que `resize()`, `step(dt)`, `draw()`,
`handlePointer(event)` et `handleKeyDown(event)`. Briques communes : `js/arcade-answers.js`
(calculs et réponses), `js/arcade-learning.js` (`recordArcadeAnswer`), `js/arcade-common.js`
(tailles, pointeurs), `js/core/random.js`, `js/difficulty.js` (rythme par niveau). Le plateau
publie son état sur le canevas (`data-turbo-gates`) pour les tests de bout en bout. Ces modules
et leurs tests s'écrivent **avant** les registres : le menu exige le logo (voir les pièges).

**La voix** : la question du bandeau s'écrit toujours par `writeArcadeQuestion`
(`js/arcade-question.js` ; `ArcadeBoardGame` le fait déjà), jamais par un `textContent` direct.
Chaque question nouvelle est alors annoncée (`ARCADE_QUESTION_EVENT`) et lue par
`js/arcade-voice.js`, sans une ligne de plus dans le jeu. Un jeu sans question (MultiMemory)
n'écrit rien et la voix se tait. Les calculs doivent sortir de `js/arcade-answers.js` : chacun
a alors son clip enregistré. Un jeu qui pose d'autres calculs (autres nombres, autre forme de
question) demande de nouveaux clips, payants : coût annoncé et accord du propriétaire avant,
skill `generating-voice-clips`, et le test du corpus ci-dessous à étendre.

### 3. Images et son

- **Logo** : `assets/images/arcade/logo_multiturbo.png` et `logo_multiturbo_<fête>.png` pour
  chaque fête qui costume `logos`. Consignes comme `scripts/seasons/multiturbo/prompts.tsv`,
  puis `bash scripts/seasons/dress-up.sh multiturbo` (skill `dressing-for-events`, étapes 3, 4).
- **Images du jeu** (karts : `scripts/seasons/multiturbo-voiture/prompts.tsv`) : une image
  d'essai montrée au propriétaire, puis la série, chaque image regardée une à une. Elles entrent
  au catalogue `js/arcade-sprite-catalog.js` (`kartSpec()`, `arcadeSpriteSpecs()`) ; le jeu
  garde un dessin par code tant que l'image n'est pas chargée. Leurs versions de fête : une
  famille (`karts`) dans `EVERY_COSTUME` de `js/core/seasons.js`, `COSTUMED_SPRITES` du
  catalogue et `FAMILY_FILES` de `tests-esm/season-images.esm.test.mjs`.
- `npm run assets:generate` après chaque PNG ajouté (`.claude/rules/images.md`).
- **Son** : skill `generating-sound-effects`, le propriétaire choisit sur la page d'écoute. Le
  son part **dans le geste du joueur** (`AudioManager.playSound('turbo')` dans le gestionnaire
  de la tape ou de la touche, seulement si l'action a lieu) : lancé plus tard par la boucle du
  jeu, Safari peut le refuser. Test : compter les appels, le voir échouer en retirant l'appel.

### 4. Points à brancher

La liste vieillit : la refaire par recherche (fichiers qui citent le dernier jeu, pas le nouveau).
Chercher aussi le nombre de jeux, en chiffres et en lettres : « 7 mini-jeux », « sept jeux ».

```bash
D="js css tests-esm scripts assets/translations .claude README.fr.md index.html modes.html sw.js"
comm -23 <(command grep -rli multiturbo $D | sort) <(command grep -rli "<nouveau>" $D | sort)
```

- **Enregistrer le jeu** : `js/modes/ArcadeMode.js` (`GAMES_WITH_CONTROLS`, `TITRES_DE_JEU`,
  `ARCADE_LOADERS`, la tuile du menu, sa description), `js/arcade.js` (`restartArcadeGame`,
  `GAME_TITLES`), `js/arcade-session.js` (`GAMES`), `js/slides.js` (`stopActiveModes`),
  `js/lazy-loader.js` (`ES_MODULE_MARKERS`, modules de l'Arcade), `js/components/infoBar.js`
  (`ARCADE_MODES`, `ARCADE_TITLES`, contenu du bandeau), `js/difficulty.js` ; commentaires qui
  listent les jeux : `js/game.js`, `js/arcade-scores.js`, `js/arcade-start-instructions.js`,
  `js/arcade-board-game.js`, `js/screen-awake.js`.
- **Scores et statistiques** : `js/core/mode-stats.js` (`ARCADE_GAMES`),
  `js/components/dashboard.js` (la ligne du jeu : logo et titre).
- **Images, fêtes et son** : `js/logos.js` (`ARCADE_LOGOS`), le catalogue, `js/core/seasons.js`,
  `js/core/audio.js` (`sounds`, `soundVolumes`), `assets/sounds/turbo.wav`.
- **Textes** (fr, en, es) : `arcade_turbo_title`, `arcade_turbo_desc`,
  `arcade_turbo_instructions_touch` et `_desktop`, `arcade.controls.multiturbo.keyboard`,
  `.mouse` et `.touch`, les annonces (`arcade_turbo_lane`…) ; le nombre de jeux : `arcade_intro`,
  `app_intro_p1`, `about_description`, `about_features_arcade`, `faq_a3`, `faq_a4`.
- **Styles** : `css/game.css` (teinte de la tuile, `data-game`), `css/arcade.css` et
  `css/landscape-phone.css` (grille du menu).
- **Pages hors du jeu** : `index.html` (balises meta, données structurées, « À propos », FAQ),
  `modes.html` (la section du jeu, avec son logo), `manifest.json`, `llms.txt`, `README.fr.md` et
  ses quatorze traductions (l'anglais : `README.md`), `docs/media/`.
- **Hors ligne et version** : `sw.js`, `js/cache-updater.js` (étape 8). **Tests** : étape 6.
- **Guides** (commit à part) : `CLAUDE.md`, `.claude/rules/architecture.md`, les skills
  `dressing-for-events` et `filming-store-video`, le lot du son.

### 5. Textes et pages

Les trois langues ensemble, puis `npm run i18n:compare`. Un texte changé ne doit pas être lu à
voix haute : le verrou `tests-esm/voice/corpus.esm.test.mjs` le dit. README : `README.fr.md`, la
capture du menu (`docs/media/07-arcade.webp`), celle du jeu (`docs/media/17-multiturbo.webp`),
puis les traductions (`npm run i18n:readme` ; tests `tests-esm/scripts/readme-*.test.mjs`).

### 6. Tests

- **Du jeu**, dans `tests-esm/` : `multiturbo-engine.esm.test.mjs`,
  `multiturbo-renderer.esm.test.mjs`, `arcade-multiturbo.esm.test.mjs` et
  `arcade-multiturbo-launch.esm.test.mjs` (bancs `helpers/board-game-*.mjs`).
- **De la voix** : dans les tests de la partie, une question nouvelle émet
  `ARCADE_QUESTION_EVENT` avec le texte du bandeau (comme `arcade-question.esm.test.mjs` et
  `arcade-voice.esm.test.mjs`) ; le voir échouer en écrivant la question sans
  `writeArcadeQuestion`. `tests-esm/voice/arcade-in-corpus.esm.test.mjs` énumère les calculs
  qu'un jeu peut poser et exige leur phrase dans le corpus des trois langues : l'étendre si le
  jeu en pose d'autres.
- **Qui énumèrent ou comptent les jeux**, toujours dans `tests-esm/` : `board-games-registries`,
  `arcade-menu`, `arcade-menu-images`, `arcade-retry`, `arcade-timer-end`, `arcade-touch-device`,
  `infobar`, `lazy-loader`, `arcade-sprites`, `season-images`, `scripts/arcade-variants`,
  `core/audio`, `components/dashboard`, `dashboard-characterization`, `dashboard-logos` ; dans
  `tests-esm/e2e/` : `arcade-screen`, `arcade-density`, `arcade-mobile`, `arcade-sharpness`,
  `image-requests`, `screen-images`, `phone-screen`, `landscape-phone`, `offline-pwa`.
- **Pannes injectées** : pour chaque module, une panne à la fois (condition inversée, constante
  changée, appel retiré), ses tests relancés, un échec attendu, le fichier restauré. Une panne
  qui survit est un test à écrire (MultiTurbo : moteur 26 sur 26, dessin 38 sur 38, partie
  65 sur 65). Puis les suites du jeu cinquante fois : un tirage au hasard fautif se voit là.

### 7. Chrome

Jouer à 390 px, sur téléphone tourné, tablette et ordinateur, au doigt, à la souris et au clavier :
console sans erreur, rien qui déborde. Simuler une encoche (`Emulation.setSafeAreaInsetsOverride`,
comme `tests-esm/e2e/phone-screen.test.mjs`) et une fête (`?saison=christmas`). Faire une partie
par opération, puis regarder le menu, le tableau de bord et `modes.html`.

**La voix se mesure, elle ne se suppose pas** : dans la partie jouée, relever pour chaque
question l'adresse du clip demandé (`/voice/<langue>/<version>/<clé>.mp3`, clé =
`voiceKey` de la forme courte) et son code de réponse, dans les trois langues ; aucun repli sur
la voix de l'appareil. Voix coupée ou son coupé : rien n'est dit.

### 8. Version, batterie, PR

Monter ensemble `APP_VERSION` (`js/cache-updater.js`) et `VERSION` (`sw.js`), puis lancer
`npm run precache:update`, la batterie complète du `CLAUDE.md` et `npx eslint` sur les tests.
Suivent la branche `feat/…`, les commits proposés, la PR et les analyseurs lus par leur API
(Lizard : complexité de 8 au plus par fonction), puis le skill `shipping-a-version`.

### 9. Après la mise en ligne

- **Prod** (`.claude/rules/deploiement.md`) : version de `sw.js`, une image neuve en 256 et en
  512, le son, une partie à 390 px où chaque question a son clip (réponse 200), notes Sonar de
  `main`. Un PNG ajouté change la clé du cache
  d'images de la CI (`scripts/generated-images-key.sh`) : ce déploiement les refait toutes.
- **Vidéo de la fiche** : skill `filming-store-video`, « Quand un jeu ou un écran change »
  (`sonde-jeu.mjs`, `arcade.mjs`, `SCENES` et `GAMES` de `filmer.mjs`, `PLAN` de `monter.mjs`).
- **Appli Android** (dépôt voisin `../leapmultix-android`, skill `publishing-on-google-play`) :
  une version, les textes de la fiche qui disent le nombre de jeux, et les captures de la fiche
  (skill `capturing-store-screenshots`). L'appli d'essai s'écoute sur le téléphone avant
  l'envoi : la question est lue dans le nouveau jeu.

## Pièges rencontrés (MultiTurbo, 29 et 30/11/2026)

- **La voix oubliée** : jusqu'à la v117, aucun jeu d'Arcade ne lisait sa question, et
  MultiTurbo est sorti (v116) sans elle : le propriétaire a dû la demander. D'où la règle et
  les étapes « voix » ci-dessus, pour qu'il n'ait plus à le faire.

- **Liste périmée** : celle du commit du sixième jeu oubliait les bancs de `tests-esm/helpers/`,
  `tests-esm/e2e/phone-screen.test.mjs` et le skill de la vidéo. D'où la recherche de l'étape 4.
- **Le logo bloque le vert** : `tests-esm/season-images.esm.test.mjs` exige les versions de fête
  de chaque logo d'`ARCADE_LOGOS`. Des logos provisoires dessinés par code, marqués comme tels,
  ont fait tourner le jeu, écartés de git par `.git/info/exclude` jusqu'aux vrais.
- **Quinze échecs à la première batterie**, de comptage (6 jeux → 7, 8 images → 9, 11 logos → 12)
  ou de variantes du logo : ce sont les tests de l'étape 6, pas des défauts du jeu.
- **Nombre impair de tuiles** : case vide dans le menu à deux colonnes, page qui défile sur
  téléphone tourné. Corrigé dans `css/arcade.css` et `css/landscape-phone.css`, avec le test
  `tests-esm/e2e/landscape-phone.test.mjs` : à revoir à chaque jeu ajouté.
- **Ne rien faire répondait à la place de l'enfant** (la voiture est toujours dans une voie) :
  la première rangée attend le premier geste. **Un geste refusé se lit comme une panne** : le
  turbo n'existe plus après une erreur, des chevrons montrent quand il est possible.
- **Service worker du serveur local** : après une première visite, il sert les modules de sa
  version et un changement ne se voit plus. Changer de port (`PORT=8081 npm run serve`).
