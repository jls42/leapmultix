---
name: shipping-a-version
description: >-
  Mène une mise en ligne de LeapMultix de bout en bout, sans oublier d'étape : version montée
  (APP_VERSION et sw.js), batterie de vérification, PR, analyseurs lus par leur API jusqu'à
  zéro remontée, accord et fusion, suivi du déploiement, contrôle de la prod, puis ce qui
  dépend d'une version en ligne (appli Android, captures, vidéo). À utiliser quand le
  propriétaire dit « on met en prod », « sors la version », « mise en ligne », « fusionne et
  vérifie la prod », ou pour reprendre une mise en ligne en cours. Pas pour publier l'appli
  Android (skill publishing-on-google-play de son dépôt) ni pour un simple commit (skill
  helping-with-commits).
---

# Sortir une version : du numéro à la prod vérifiée

Un push sur `main` déploie le site (`.github/workflows/ci.yml` : `verify`, les images, puis
`deploy.sh`). Ce skill donne l'ordre et les contrôles. Les règles, à lire d'abord :
`.claude/rules/deploiement.md` et `CLAUDE.md` (« Commits et PR », « Vérifier », « Déploiement »).

## Règles

- **L'accord du propriétaire, chaque fois** : un commit se propose et attend son oui. La fusion
  est la sienne ; s'il la confie à la session, l'accord vaut pour la PR nommée, pas la suivante.
- **Fichiers sensibles** : un commit qui touche `.claude/`, `.github/`, les scripts de
  `package.json`, `deploy.sh`, `pull-from-s3.sh`, `scripts/voice/` ou `CLAUDE.md` attend un
  accord qui nomme ces fichiers, même pour corriger un retour d'analyseur.
- **Jamais de fusion pendant un déploiement de `main`** : chaque version se contrôle seule en
  ligne avant la suivante, et un run dépassé par une fusion plus récente n'envoie rien.
- **Une phrase lue à voix haute modifiée se réenregistre et se publie avant la fusion**
  (`.claude/rules/phrases-parlees.md`, skill `generating-voice-clips` : payant, son accord).
- **Pages juridiques** : un texte modifié demande son accord et change sa date de révision
  (`legal_last_updated` ou `privacy_last_updated` en fr, en et es, et la date d'`index.html`) ;
  `tests-esm/legal-pages.esm.test.mjs` l'exige. L'appli Android embarque ces pages.

## Procédure (copier la liste et la cocher)

```
- [ ] 1. Branche, version montée, liste hors ligne à jour
- [ ] 2. Batterie complète, puis Chrome
- [ ] 3. Commit proposé, accord, push, PR
- [ ] 4. Analyseurs lus par leur API, jusqu'à zéro
- [ ] 5. Accord de fusion, aucun déploiement en cours, fusion
- [ ] 6. Déploiement suivi jusqu'au bout
- [ ] 7. Prod contrôlée : version, écrans touchés, notes de main
```

### 1. Branche et version

Jamais sur `main` : `git fetch origin`, puis `git switch -c <feat|fix>/<sujet> origin/main`.
Le numéro vit sur deux lignes, qui montent ensemble au numéro qui suit celui de `main` :

```bash
git show origin/main:sw.js | grep -m1 'const VERSION'   # const VERSION = 'v116';
grep -n "^export const APP_VERSION\|^const VERSION" js/cache-updater.js sw.js
```

`tests-esm/scripts/precache-list.test.mjs` et `deploy.sh` refusent deux numéros différents. Un
module, un son, une image ou une feuille de style ajouté : `npm run precache:update`. Le titre
du commit porte le numéro : « feat(arcade): MultiTurbo, septième jeu d'Arcade (v116) ». Une PR
qui ne change pas le site (documentation, outillage) garde le numéro ; sa fusion redéploie.

### 2. Batterie et Chrome

En tâche de fond (plusieurs minutes) ; chaque ligne s'arrête au premier échec :

```bash
npm run format:check && npm run lint && npx stylelint "css/**/*.css"
npm run i18n:compare   # si les traductions bougent
npm test && npm run test:esm && npm run verify
```

`format:check` en échec : `npm run format`. `i18n:compare` réécrit un fichier suivi, à
remettre : `git restore docs/translations-comparison-report.json`. Puis Chrome sur
`npm run serve` : les écrans touchés à la souris et au clavier, console sans erreur, capture, un
passage à 390 px. Un test nouveau se voit échouer une fois, par la panne qu'il doit détecter.

### 3. Commit, push, PR

Skill `helping-with-commits` : fichiers ajoutés par leur nom (jamais de `git add` global),
message montré, accord attendu ; aucun outil d'IA nommé, aucun secret, et un correctif de
sécurité dit ce qu'il change, jamais la faiblesse qu'il ferme. Puis `git push -u origin <branche>`
et `gh pr create --base main`, au titre du commit : la fusion en squash le reprend sur `main`.

### 4. Analyseurs : après l'ouverture et après chaque push

`gh pr checks <n> --watch --interval 60`, en tâche de fond, attend la fin des contrôles ; Sonar,
Codacy, CodeFactor et CodeQL y ont chacun une ligne, sinon attendre. Puis on compte, vert ou non :

```bash
PR=211 # les trois nombres doivent valoir 0
curl -s "https://sonarcloud.io/api/issues/search?componentKeys=jls42_leapmultix&pullRequest=$PR&resolved=false" | jq .total
curl -s "https://sonarcloud.io/api/hotspots/search?projectKey=jls42_leapmultix&pullRequest=$PR" | jq .paging.total
curl -s "https://app.codacy.com/api/v3/analysis/organizations/gh/jls42/repositories/leapmultix/pull-requests/$PR/issues?status=new" | jq '.data | length'
```

Le détail est dans la même réponse (`.issues[]` chez Sonar, `.data[].commitIssue` chez Codacy).
Une remontée se corrige à la source, puis batterie, commit, push, et on revient lire.

### 5. Fusion

Quatre conditions : compteurs à zéro sur le dernier commit, contrôles verts, accord du
propriétaire pour cette PR, aucun déploiement en cours
(`gh run list --branch main --workflow ci.yml --limit 3` : trois lignes `completed`).
Annoncer la durée avant de fusionner : la CI refait **toutes** les images dès que change une
entrée de `scripts/generated-images-key.sh` (originaux, générateur, catalogue des sprites,
`js/core/seasons.js`, version de sharp). Sortie vide ci-dessous, sharp inchangé : déploiement court.

```bash
git diff --stat origin/main...HEAD -- assets/images scripts/generate-responsive-assets.cjs \
  scripts/lib/in-sequence.cjs js/arcade-sprite-catalog.js js/core/seasons.js
```

Le propriétaire fusionne en squash ; avec son accord, la session le fait sur le commit dont
elle a lu les analyseurs : `gh pr merge <n> --squash --match-head-commit <sha>`.

### 6. Déploiement

Mesuré du 24 au 30/11/2026, de la fusion à la fin du run : 15 à 22 minutes quand les images
viennent du cache (13 runs), 53 minutes pour la v116, toutes images refaites, et davantage à
chaque fête ajoutée (`.claude/rules/deploiement.md` compte 45 à 75 minutes). En tâche de fond :
`gh run watch <identifiant> --exit-status --interval 60` (identifiant : commande de l'étape 5).

### 7. Contrôle de la prod

```bash
git fetch origin
gh api "repos/jls42/leapmultix/actions/runs?head_sha=$(git rev-parse origin/main)" \
  --jq '.workflow_runs[] | "\(.status) \(.conclusion)"'
curl -s -H 'Cache-Control: no-cache' https://leapmultix.jls42.org/sw.js | grep -m1 'const VERSION'
git show origin/main:sw.js | grep -m1 'const VERSION'
# Notes globales de main : ratings à 1.0 (A), vulnérabilités, bugs et hotspots à 0
curl -s "https://sonarcloud.io/api/measures/component?component=jls42_leapmultix&branch=main&metricKeys=security_rating,reliability_rating,sqale_rating,security_review_rating,vulnerabilities,bugs,security_hotspots,duplicated_lines_density" \
  | jq -r '.component.measures[] | "\(.metric) \(.value)"'
# Le commit que Sonar a analysé : ce doit être celui de git rev-parse origin/main
curl -s "https://sonarcloud.io/api/project_analyses/search?project=jls42_leapmultix&branch=main" \
  | jq -r '.analyses[0].revision'
```

Puis ce que la version apporte, lu en ligne : chaque fichier nouveau répond 200
(`curl -s -o /dev/null -w '%{http_code}\n' https://leapmultix.jls42.org/<chemin>` ; un fichier
absent répond 403, pas 404), et les écrans touchés se rejouent dans Chrome sur la prod à 390 px,
console sans erreur. Une note de `main` qui n'est pas à A se traite comme une remontée de PR.
Enfin `git switch main`, `git merge --ff-only origin/main`, et le compte rendu au propriétaire.

## Après la mise en ligne

- **D'abord l'appli Android**, si le propriétaire la demande : skill `publishing-on-google-play`
  du dépôt voisin `../leapmultix-android`. Il part d'une version en ligne et lit le `main` local
  de ce dépôt-ci : l'avancer d'abord (étape 7), et attendre la fin de tout déploiement.
- **Les captures** de la fiche et des README (skill `capturing-store-screenshots`) et **la
  vidéo** de la fiche (skill `filming-store-video`), quand un écran ou un jeu a changé. Elles
  montrent le jeu embarqué dans l'appli : après la construction de l'appli, pas avant.
- **La documentation** : README, `.claude/rules/architecture.md`, `CLAUDE.md` (son accord).

## Pièges rencontrés

- **Une mesure faite juste après un déploiement ne prouve rien** (26/11/2026) : six mesures
  PageSpeed réussies dans les cinq minutes suivant la mise en ligne ont fait annoncer un
  correctif qui n'en était pas un. Mesurer au moins 15 minutes après, plusieurs fois en une heure.
- **Un « go » ne couvre que ce qu'il nomme** (30/11/2026) : deux PR prêtes, un accord donné pour
  la première ; la seconde, qui touchait `.claude/`, a été redemandée. De même, le 26/11/2026,
  un commit touchant `deploy.sh` et `.github/` a attendu un oui écrit qui nommait les fichiers.
- **53 minutes au lieu de 18** (v116, 30/11/2026) : de nouvelles images et `js/core/seasons.js`
  changeaient la clé du cache. Le même soir, deux PR sans effet sur le site ont chacune
  redéployé, l'une après l'autre : mieux vaut les joindre à une mise en ligne.
- **Le service worker du serveur local garde les modules de sa version** (30/11/2026) : un
  fichier modifié sans changer de numéro restait l'ancien à l'écran. « Update on reload » dans
  les DevTools (Application), ou un autre port : `PORT=8081 npm run serve`.
- **Une image nouvelle passe d'abord par le vrai générateur sur la CI** (30/11/2026) : en demander
  une petite et une grande variante en ligne (`assets/generated-images/image-map.json`).
