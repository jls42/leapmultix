---
name: generating-voice-clips
description: >-
  Génère, contrôle et publie les clips de la voix enregistrée de LeapMultix : Lucie (ElevenLabs),
  Marie (Mistral) et Sulafat (Google Cloud Text-to-Speech, Chirp 3 HD) en français, Sulafat et
  Jane (Mistral) en anglais, Sulafat dans les autres langues ouvertes, rangés dans le dépôt privé
  leapmultix-voices et servis par CloudFront sur /voice/. À utiliser pour estimer le coût, générer
  ou compléter les clips d'une langue ou d'une autre voix au choix du joueur (menu « Voix »,
  alternatives.json, --version), reprendre une génération interrompue ou à court de crédits,
  régénérer après un changement de phrase parlée (verrou du corpus en échec), contrôler (npm run
  voice:review, Whisper local, seconde écoute Cohere, lecture littérale lettre à lettre, refaits
  en boucle, page d'écoute), publier, ouvrir la voix aux testeurs ou à tous, couper une langue,
  ajouter une langue ou un fournisseur, ou préparer un essai local (?voix=local). Pas pour
  comparer des voix candidates avant d'en choisir une : c'est le skill comparing-voices.
allowed-tools: Read, Grep, Glob
---

# Voix enregistrée : générer, contrôler, publier

Référence complète : `docs/voix-enregistree.md`. Outils : `scripts/voice/`, lancés depuis la
racine du dépôt du jeu. Détails, codes de sortie et dépannage : [reference.md](reference.md).

## Voix et fournisseurs

| Langue | Voix (version)           | Fournisseur                                            | Clé                  | Coût                                                             | Solde lisible             |
| ------ | ------------------------ | ------------------------------------------------------ | -------------------- | ---------------------------------------------------------------- | ------------------------- |
| fr     | Lucie (`lucie-v4-2`)     | ElevenLabs, Eleven v4                                  | `ELEVENLABS_API_KEY` | environ 0,44 crédit par caractère (en-tête `character-cost`)     | oui : `--reserve` protège |
| en     | Sulafat (`sulafat-v1-1`) | Google Cloud Text-to-Speech, `en-GB-Chirp3-HD-Sulafat` | `GOOGLE_TTS_API_KEY` | 30 $ le million de caractères, le premier million du mois offert | non                       |
| es     | Sulafat (`sulafat-v1-1`) | Google Cloud Text-to-Speech, `es-ES-Chirp3-HD-Sulafat` | `GOOGLE_TTS_API_KEY` | idem ; nombres dits en lettres                                   | non                       |
| pt     | Sulafat (`sulafat-v1-1`) | Google Cloud Text-to-Speech, `pt-BR-Chirp3-HD-Sulafat` | `GOOGLE_TTS_API_KEY` | idem ; nombres dits en lettres                                   | non                       |
| de     | Sulafat (`sulafat-v1-1`) | Google Cloud Text-to-Speech, `de-DE-Chirp3-HD-Sulafat` | `GOOGLE_TTS_API_KEY` | idem ; nombres dits en lettres                                   | non                       |
| it     | Sulafat (`sulafat-v1-1`) | Google Cloud Text-to-Speech, `it-IT-Chirp3-HD-Sulafat` | `GOOGLE_TTS_API_KEY` | idem ; nombres en chiffres, « 1 » accordé                        | non                       |
| ja     | Sulafat (`sulafat-v1-1`) | Google Cloud Text-to-Speech, `ja-JP-Chirp3-HD-Sulafat` | `GOOGLE_TTS_API_KEY` | idem ; compteurs en hiragana                                     | non                       |
| ko     | Sulafat (`sulafat-v1-1`) | Google Cloud Text-to-Speech, `ko-KR-Chirp3-HD-Sulafat` | `GOOGLE_TTS_API_KEY` | idem ; nombres dits en lettres                                   | non                       |

Lucie est passée d'Eleven v3 (`lucie-v3-3`, 0,53 crédit par caractère) à Eleven v4 le
6/12/2026 : nouvelle version, toute la langue régénérée. Le 22/12/2026, les trois voix du
français ont changé de version (`lucie-v4-2`, `marie-v1-3`, `sulafat-v1-4`) : 41 clips où Whisper
n'entendait pas le calcul ont été refaits, les autres repris à l'identique.

`scripts/voice/voices.json` fixe, par langue, le fournisseur, la voix et la version.
`generate.mjs` lit la clé du fournisseur de la voix.

Mistral (Voxtral TTS, `MISTRAL_API_KEY`, 16 $ le million de caractères) reste branché : Jane
(`jane-v1-1`), la voix anglaise jusqu'au passage à Sulafat, est une **autre voix** de
l'anglais, au choix du joueur ; Marie (`marie-v1-3`, « Marie - Curious ») est une autre voix du
français. Sulafat en français (`sulafat-v1-4`, `fr-FR-Chirp3-HD-Sulafat`) en est une autre, pour
garder la même voix d'une langue à l'autre.

**Autres voix** : `scripts/voice/alternatives.json` déclare, par langue, les voix proposées en
plus de la voix par défaut (mêmes champs que `voices.json`). Le jeu les montre dans le menu
« Voix » des réglages. Chaque outil vise l'une d'elles avec `--version <version>` ; sans
`--version`, c'est la voix par défaut de `voices.json`.

**Clé Google** : une clé API classique (`AIza…`), restreinte à Cloud Text-to-Speech, dans un
projet avec facturation, rangée dans le même fichier `.env` hors dépôt que les autres clés. Les clés liées à un compte de service (`AQ.…`, celles d'AI Studio)
sont refusées par ce service (401 `CREDENTIALS_MISSING`). Le brut se demande en WAV sans perte
(`sourceFormat: "wav"`, LINEAR16) : le MP3 de Cloud TTS n'est qu'à 32 kb/s.

## Règles, toujours

- **Aucune clé écrite nulle part**, ni dans un fichier suivi, ni dans une commande affichée,
  ni dans un message. La clé vient d'un fichier `.env` hors dépôt, passé par
  `node --env-file=<fichier>`.
  - **Ne jamais lire ni afficher ce fichier**, ni par Read ni par `cat` : n'en passer que le
    chemin.
  - Pour vérifier la variable : `grep -c '^GOOGLE_TTS_API_KEY=' <fichier>` (ou
    `MISTRAL_API_KEY`, `ELEVENLABS_API_KEY`).
- **Aucun appel payant, aucune publication sans l'accord explicite du propriétaire** dans la
  conversation.
  - C'est le cas de la génération, et de `publish clips|index|remove`, qui écrivent en ligne.
  - Montrer d'abord l'aperçu : la même commande avec `--dry-run`, qui ne fait que lire.
    Aperçu sans frais, mais pas sans risque : `--dry-run` et `--limit 0` exécutent le code de la
    branche ; ne les lancer que sur du code relu.
  - L'accord donne un **plafond en caractères**, pour une commande et un dépôt des voix donnés :
    le registre est tenu par dépôt et par version (une autre version, un autre `--out` repartent
    de zéro).
- **Chaque commande payante porte `--max-total-chars <plafond accordé>`.**
  - Le registre `manifests/<l>/<version>.billed.jsonl` inscrit chaque réponse payée dès sa
    réception : le total survit à un arrêt brutal.
  - `--max-chars` seul repart de zéro à chaque relance.
  - Chez Google et Mistral, sans solde lisible, c'est la seule protection.
- **Un clip publié n'est jamais réécrit.**
  - Corriger un clip déjà en ligne (réglage, voix, règle de `said-text.mjs`, `--redo`)
    impose une nouvelle `version` dans `scripts/voice/voices.json`, donc toute la langue à
    régénérer.
  - Écouter et refaire **avant** de publier.
- **Toute phrase dite vient des traductions** (les langues de `voices.json`). Changer une phrase, c'est
  changer le corpus (`npm run voice:corpus:lock`), donc générer ses clips **pour chaque voix
  de la langue** : la voix par défaut et chacune de ses autres voix (`--version`). Une voix
  sans le clip d'une phrase la lit avec la voix de l'appareil.

## Procédure (copier la liste et la cocher)

```
- [ ] 1. État
- [ ] 2. Estimation
- [ ] 3. Portes : solde, licence, accord du propriétaire avec un plafond
- [ ] 4. Génération (reprise possible)
- [ ] 5. Contrôles : voice:review, lecture littérale, refaits, écoute
- [ ] 6. Sauvegarde du dépôt privé
- [ ] 7. Publication : clips, contrôle en ligne, index en test
- [ ] 8. Ouverture par étapes
```

1. **État.**
   - `git -C "${LEAPMULTIX_VOICES:-../leapmultix-voices}" pull`, pour ne jamais repayer des clips
     déjà poussés.
   - `node scripts/voice/corpus.mjs --check`. S'il échoue, des phrases ont changé : générer
     leurs clips pour chaque voix de la langue (étapes 2 à 7, `--version <version>` pour une
     autre voix), puis `npm run voice:corpus:lock`.
2. **Estimation** : `npm run voice:generate -- --lang <l> --dry-run`. La commande rend les
   phrases restantes, leurs caractères (`toDoChars`) et ce qui a déjà été payé pour la
   version (`billedChars`).
   - **ElevenLabs** : environ 0,44 crédit par caractère en Eleven v4 (mesuré ; 0,53 en v3).
     `node --env-file=<.env> scripts/voice/generate.mjs --lang fr --limit 0` vérifie, sans
     frais, la clé, la voix et les crédits restants.
   - **Google** : 30 $ le million de caractères, le premier million de chaque mois offert.
     `--limit 0 --max-total-chars <n>` vérifie la clé et la voix (liste des voix, gratuite).
     La consommation du mois se lit dans la console Google Cloud.
   - **Mistral** : 16 $ le million de caractères. `--limit 0 --max-total-chars <n>` vérifie
     la clé et la voix. Le solde, lui, se lit dans la console Mistral.
3. **Portes** : solde suffisant, licence confirmée, accord écrit du propriétaire avec un
   plafond en caractères.
4. **Génération.** Elle est longue : la lancer en tâche de fond.
   - Commande :
     `node --env-file=<.env> scripts/voice/generate.mjs --lang <l> --concurrency <n> --max-total-chars <plafond>`,
     plus `--reserve 5000` chez ElevenLabs.
   - **Google et Mistral : d'abord un essai de 25 phrases** (`--limit 25`) : annonces, bravos
     et phrases fixes, dont « Oops! Don't shoot the right answer. ». La modération de Mistral
     s'y voit tôt, comme le débit. Garder `--concurrency 3`, sauf si l'essai ne montre aucun
     429 ; Google tient 175 à 200 clips par minute à ce réglage.
   - Relancer la même commande reprend ce qui manque.
   - Code 3 : quota ou solde épuisé. Reprendre plus tard, éventuellement avec un autre
     compte.
   - Code 4 : des phrases sont en échec. Lire les lignes « échec » en fin de journal.
   - **Phrase refusée par la modération de Mistral** (403 « modération ») : elle échoue seule,
     le reste continue. Le propriétaire choisit entre deux sorties :
     - un texte dit de même sens (`SAID_OVERRIDES`, `scripts/voice/said-text.mjs`) ;
     - ou la voix de l'appareil pour cette phrase (`--allow-missing` à la publication).
5. **Contrôles : pages d'écoute, jusqu'à l'accord du propriétaire.**
   - **`npm run voice:review -- --lang <l>`**, en tâche de fond : Whisper transcrit les clips
     nouveaux ou changés (environ 200 par minute sur ce poste, 40 minutes pour une langue),
     puis la commande fait le contrôle de `voice:check`, écrit `a-reecouter-<l>.txt` et la
     **page d'écoute** des clips signalés, dont elle affiche l'adresse. Le code 0 est exigé,
     avec `--allow-missing` seulement sur accord. Pour Whisper, installer une fois
     `python3 -m venv .venv-whisper && .venv-whisper/bin/pip install --require-hashes --only-binary :all: -r scripts/voice/requirements-whisper.txt`
     (chaque paquet vérifié par son empreinte), ou passer `--python <interpréteur>`.
   - **Ce qui est signalé** (`transcript-compare.mjs`, `check.mjs`) :
     - un nombre entendu différent, en trop ou en moins ;
     - un signe entendu pour un autre, ou pas entendu (« 3 plus 4 » pour « 3 fois 4 », « 20 mois
       6 » pour « 20 moins 6 »), dans chaque langue de la voix, même quand les nombres sont
       justes ;
     - une phrase éloignée. En français, sous 0,5 de ressemblance : Whisper y confond des
       homophones. En anglais et en espagnol, sous 0,85, ou plus d'un mot en
       trop : attaque de mot ratée (« Try » entendu « Cry », « Ten » entendu « hen »),
       charabia inventé par la synthèse ;
     - une durée au-delà du double du débit médian de la voix (mots en trop, longues pauses)
       ou en deçà du tiers (clip coupé).

     Les écritures de Whisper sans défaut de voix ne comptent pas : « watt » pour « what »,
     « 18-4 » pour « 18 minus 4 », « 8 x 10 » pour « 8 times 10 ».

     Restent signalées, mais saines à l'écoute (Sulafat en espagnol, 26/09/2026) : « es tres »
     entendu « estrés », « cuánto es » entendu « cuántos », et les intitulés courts (« Suma,
     Fácil ») longs seulement en proportion, à cause des silences fixes. Les refaire ne change
     rien : les laisser à l'écoute du propriétaire.

   - **Seconde écoute** (arabe, hindi, coréen : `secondListenings` de
     `transcript-compare.mjs`). `voice:review` la fait seul, sans rien demander :
     - chaque clip signalé est réécouté deux fois par Whisper : le son entre deux silences de
       0,6 s (un premier mot net est parfois avalé), puis de même avec le vocabulaire de la
       langue (mots de calcul et nombres, **jamais la phrase attendue**) ;
     - un clip qu'une de ces écoutes entend juste est confirmé et quitte `a-reecouter-<tag>.txt` ;
       le résumé dit combien (`confirmed`), la liste réécoutée est dans
       `seconde-ecoute-<tag>.txt` ;
     - ces écoutes s'ajoutent au fichier de transcriptions (lignes `"listen"`) sans remplacer
       la première, qui seule dit qu'un clip est transcrit ; un clip refait est réécouté ;
     - **`--cohere <interpréteur>`** (facultatif, gratuit, 14 langues) ajoute une écoute par un
       modèle d'une autre famille, Cohere Transcribe 2, sur les clips encore signalés. Mesuré
       le 8/12/2026 : il lève 5 alertes de Whisper sur 8 en italien, 109 sur 141 en coréen, 35
       sur 64 en japonais, d'accord avec les autres écoutes ; ce que les deux signalent est une
       vraie ambiguïté, à écouter. Il ne voit ni une voyelle déformée ni un nombre dit dans une
       autre langue : sur 32 prises italiennes dont la faute est connue (« vonti »), sa
       transcription en fait passer 27. Il ne confirme donc un clip que dans une langue dont
       la lecture littérale est jugée (japonais, allemand, italien), où elle passe ensuite sur
       tous les clips ; ailleurs il donne son avis et le clip reste à écouter. Installation et limites :
       [reference.md](reference.md#seconde-écoute-et-lecture-littérale).

     Dire au propriétaire ce que « validé » veut dire dans ces langues : une écoute sur trois
     au moins entend la phrase. Mesuré le 7/12/2026 sur les clips arabes, hindis et coréens
     (environ 9 400 par langue) : une seconde écoute accepte un nombre décalé de 1 ou un autre
     mot de calcul 0 ou 1 fois par langue.

   - **Angle mort à chercher dans chaque langue nouvelle** : une écriture de Whisper qui se lit
     comme un autre calcul. En coréen, « 43 빼기 13 » s'écrit aussi « 43-23 » : 203 soustractions
     passaient avec dix de trop. Un second instrument les couvre : la lecture littérale
     ci-dessous, ou, pour une langue sans modèle fiable (le coréen), un modèle de phonèmes
     lancé sur les seules phrases concernées, hors du dépôt. Sans oreille humaine pour la
     langue, un clip qui reste douteux se refait ou reçoit un texte dit imposé ; si le doute
     reste, la langue ne se publie pas.
   - **Lecture littérale, sur tous les clips** (`node scripts/voice/literal.mjs --lang <l>`,
     langues de `scripts/voice/literal-models.json`), **avant de publier**. Whisper et Cohere
     comprennent le sens et écrivent le bon mot même mal dit ; un modèle sans dictionnaire
     écrit lettre à lettre ce qui est prononcé, et le juge compare cette écriture au texte dit.
     Gratuit, aucun clip modifié ; deux lectures par clip, 15 minutes par langue sur la carte
     graphique. Mesuré le 8/12/2026 : 106 prises italiennes et allemandes, remplacées depuis,
     sortent aux deux lectures (mot avalé, en trop, autre mot : « nein » pour « neun »,
     « geteilte vier », « vonti » pour « venti ») ; le 7/12/2026 en japonais, « 11 » en tête
     de phrase était dit « イレブン » dans 24 phrases sur 129, que Whisper écrivait « 11 ».
     1. Lancer la lecture, **une seule passe à la fois sur la carte** : deux passes ensemble
        manquent de mémoire, et une passe tombée ne prouve rien.
     2. Lire chaque clip douteux à côté de ce que Whisper a écrit : un clip signalé n'est pas un
        clip faux, c'est une écriture de machine. Les bruits connus de chaque modèle sont déjà
        retirés par le juge.
     3. Refaire les douteux (`generate.mjs --redo a-refaire-<l>.txt`, payant : dans l'accord
        et le plafond), relire les seuls refaits
        (`literal.mjs --lang <l> --keys a-refaire-<l>.txt` : la liste est lue avant d'être
        récrite, et ne garde que les clips encore douteux), recommencer.
     4. **Palier** : quand le nombre de douteux ne baisse plus d'un tour à l'autre, refaire ne
        sert plus. Le défaut vient du texte donné à la voix : voir « Clip qui résiste ».
     5. Finir par une lecture de toute la langue, puis `voice:review`.

     Le coréen est en « mesure seulement » : son modèle est trop bruité, l'outil n'écrit pas de
     liste à refaire. Une langue sans modèle (hindi, arabe…) n'a pas ce contrôle : le dire au
     propriétaire. Détails, installation, témoins : [reference.md](reference.md#seconde-écoute-et-lecture-littérale).

   - **Liaisons et fins de mots du français : Whisper ne les voit pas.** La liaison de « moins
     un », « six » et « dix » devant plus, moins, divisé : une voix peut les rater avec 0 clip
     signalé. Les mesurer en phonèmes sur les phrases concernées, avant l'écoute du
     propriétaire. Une prise sans liaison se refait (`--redo`), mais la voix n'en redonne pas
     toujours une autre : compter les tours et s'arrêter au plafond accordé.
     - Eleven v3 (Lucie) : liaison présente dans 195 des 227 phrases « moins 1 ».
     - Eleven v4 (Lucie) : 27 % au premier tour, puis 12 % par refait ; 105 sur 227 après 4
       tours (6/12/2026).
     - Écrire « moins z'un » force la liaison, mais s'entend comme un « zun » détaché (écoute du
       6/12/2026).
   - **Eleven v4** n'a que deux réglages, `stability` et `similarity_boost` ; une écriture
     phonétique `"/…/"` fait dire « slash » par `/v1/text-to-speech`.
   - **Aperçu après un changement de texte dit** : `--dry-run` affiche `toDo: 0` et compte les
     clips dans `stale` et `adopted` ; la vraie commande les refait.

   - `npm run voice:check -- --lang <l> --probe` vérifie que chaque MP3 est valide et
     inchangé (ffprobe, plus lent).
   - **Qui écoute quoi** (décision du propriétaire, 27/09/2026) : un clip que Whisper juge
     juste n'est **pas réécouté**. La boucle des refaits tourne d'abord sans lui, deux ou
     trois tours au plus, tant que Whisper doute :
     1. copier la liste des signalés : `cp a-reecouter-<tag>.txt ecartes-<tag>-<n>.txt`
        (`<tag>` : `<l>` ou `<l>-<version>`). Jamais `a-reecouter-…` lui-même :
        `voice:review` le réécrit avant de lire la liste ;
     2. refaits (payants : dans l'accord et le plafond de la langue) :
        `node --env-file=<.env> scripts/voice/generate.mjs --lang <l> --redo ecartes-<tag>-<n>.txt --max-total-chars <plafond>`.
        Seuls ces clips sont refaits, l'ancien de chacun mis de côté dans `ecoute/avant/` ;
     3. `npm run voice:review -- --lang <l>` : Whisper retranscrit les clips refaits, et
        `a-reecouter-<tag>.txt` ne garde que ceux qui doutent encore.
   - **Écoute du propriétaire**, la boucle finie : seuls les clips que Whisper n'a pas
     validés, ou de durée anormale, sont à écouter ; quand Whisper valide tout, on est bon
     (décision du propriétaire, 29/10/2026). La page d'écoute (`ecoute/<l>-<version>.html`,
     `xdg-open <page>`) a deux parties marquées :
     - « À écouter » : ces clips-là ;
     - « Pour la forme », à part et facultative : un échantillon de clips que rien ne signale
       (textes imposés, de la langue ou de la voix ; formes féminines « une fois 7 », que
       Whisper ne distingue pas ; autres clips).

     Pour un lot de nouvelles phrases, `--keys <empreintes du lot>` fait la page de ce lot
     seul (`<l>-<version>-lot.html`) :
     `npm run voice:listen -- --lang <l> [--version <version>] --transcripts transcripts-<tag>.jsonl --keys <fichier>`.
     Il coche « à refaire » ; la liste du bandeau se colle dans `ecartes.txt` (racine du jeu,
     ignoré par git). Ne jamais cocher à sa place.

   - **Propriétaire loin du poste** : publier cette page en artifact, les clips joints en
     fichiers, avec des cases « à refaire » gardées dans le stockage de l'artifact. Les relire
     ensuite pour écrire `ecartes.txt`.
   - **Page avant/après**, au besoin : `npm run voice:review -- --lang <l> --compare <liste>`.
     Pour chaque clip de la liste, l'ancien et le nouveau, ce que Whisper a entendu, son
     verdict sur le nouveau, et une case « à refaire ». La liste peut réunir plusieurs tours
     (`sort -u ecartes-1.txt ecartes-2.txt > ecartes-toutes.txt`).
   - **Clip qui résiste**, encore signalé ou mal dit après deux ou trois essais (un nombre en
     tête de phrase, par exemple) : il reçoit un texte dit imposé. Relancer ensuite
     `generate.mjs` sans `--redo` : le texte dit a changé, donc le clip est refait seul. Trois
     endroits :
     - `SAID_OVERRIDES` (`said-text.mjs`) change le texte dit de **toute la langue**, donc de
       chacune de ses voix : à réserver à une langue dont aucun clip de la phrase n'est publié,
       puisqu'un clip publié ne se réécrit pas ;
     - `saidOverrides` dans l'entrée de la voix (`voices.json` ou `alternatives.json`) ne
       change que cette voix : `{ "<phrase de speak()>": "<texte dit>" }`. Il reste hors des
       empreintes des réglages, et une phrase absente du corpus est refusée. Exemple : Marie
       disait « Combien font 41 ? » pour « Combien font 49 moins 41 ? » ; avec les nombres en
       lettres, elle le dit juste ;
     - `saidWords` dans l'entrée de la voix, pour un mot qu'elle dit mal partout :
       `{ "<mot>": "<graphie>" }`, appliqué au mot entier, casse comprise, après son texte
       propre. Exemple : Sulafat en français, `{ "plus": "plusse" }` (elle disait « plu »). Un
       mot absent du corpus est refusé. Whisper n'entend pas ce genre de défaut : le vérifier
       sur un échantillon des phrases qui contiennent le mot.

     Quel texte imposer : l'essayer hors du dépôt, deux prises par écriture, jugées par la
     lecture littérale, avant de toucher au registre. Mesuré le 8/12/2026 (Sulafat, Chirp 3 HD,
     italien et allemand) sur des questions courtes où un nombre sonnait mal (« 27 meno 23? »,
     « 9 plus 9? ») :
     - les nombres en lettres ne changent rien (11 prises douteuses sur 12 en chiffres, 11 sur
       12 en lettres), ni une virgule, ni le retrait du « ? » ;
     - **la forme longue de la question** (« Quanto fa 27 meno 23? ») sort juste 10 fois sur 10 ;
     - pour une affirmation, **un point final** (« 46 meno 23 fa 23. ») : 2 sur 2.

     Changer de voix dans le même moteur ne le corrige pas : cinq voix Chirp 3 HD sur cinq sont
     écrites « vonti » sur « 23 meno 3? ».

     Lucie en Eleven v3 lisait mal un nombre de trois ou quatre chiffres en tête de phrase, près
     d'une fois sur deux (« 345 » entendu « Très 45 » ou « 445 », 29/10/2026 ; non remesuré en
     v4, où ces nombres gardent leur écriture en lettres), et refaire redonnait la même erreur. Lui donner le nombre en lettres dès le premier signalement
     (`saidOverrides`), plutôt que de payer d'autres tours de refaits.

6. **Sauvegarde** : proposer au propriétaire le commit du dépôt privé (`clips/`,
   `manifests/`, registre compris), puis le pousser. `raw/` et `ecoute/` restent locaux.
7. **Publication.** Accord explicite, aperçu `--dry-run` d'abord, identifiants AWS du poste.
   - Enchaîner :
     1. `npm run voice:publish -- clips --lang <l> --bucket leapmultix-voices` ;
     2. `npm run voice:check-online -- --lang <l>`, qui doit rendre 0 échec ;
     3. `npm run voice:publish -- index --lang <l> --bucket leapmultix-voices --distribution <id> --audience test`.
   - `<id>` est la distribution du site (`gh variable get CLOUDFRONT_DISTRIB`). `publish.mjs`
     lit aussi `VOICE_BUCKET` et `CLOUDFRONT_DISTRIB` dans l'environnement.
   - `index` :
     - refuse une entrée que le jeu écarterait (nom, version) ;
     - refuse tant qu'un clip manque ou diffère ;
     - refuse tant qu'un clip n'a pas la transcription Whisper de son contenu actuel
       (`voice:review` d'abord ; `alternative` aussi) ;
     - refuse de changer la version de la voix par défaut d'une langue publiée sans
       `--change-version`, sur accord explicite ;
     - n'écrit que si l'index distant n'a pas changé depuis sa lecture ; sinon, relancer ;
     - garde les autres langues de l'index, et les autres voix de la langue. Après
       publication, relire `/voice/index.json`.
   - `--version` ne va qu'avec `clips`, `local` et `alternative` : `index` et `remove` ne
     publient que la voix par défaut.
   - Deux options, seulement sur accord explicite :
     - `--allow-missing` : des phrases sans clip, lues par la voix de l'appareil ;
     - `--force` : l'index distant est illisible, on repart d'un index vide, et les autres
       langues sont perdues.
   - Nouvelle version : entre l'envoi de ses clips et son index, `voice:check-online` demande
     `--allow-other-version`.
   - **Nouvelles phrases d'une voix déjà publiée** (même version) : `clips` puis
     `voice:check-online` suffisent. L'index ne nomme que la voix, sa version et son
     audience : il ne change pas. Les joueurs entendent ces clips dès que le code qui dit les
     phrases est en prod.
8. **Ouverture.** Accord à chaque étape, et la prod doit servir la balise
   `leapmultix-voice-base` à `/voice/` (variable de dépôt `VOICE_BASE`).
   - Tester sur le site avec `?voix=test`, dans la langue du jeu concernée (`?voix=off`
     retire la marque).
   - Puis relancer la commande `index` de l'étape 7 avec `--audience all`, puis avec
     `--audience all --default-on`.
   - **Chaque `index` réécrit toute l'entrée de la langue** : sans `--audience all`,
     l'audience revient à `test`.
   - Après chaque `index`, `npm run voice:check-online -- --lang <l> --sample 50` montre
     l'entrée réellement servie.
   - Le choix de voix du joueur vaut pour toutes les langues : un joueur qui a allumé la voix
     en français l'entend dans la nouvelle langue dès `--audience all`.

**Coupe-circuit** : `npm run voice:publish -- remove --lang <l> --bucket leapmultix-voices --distribution <id>`.

**Autre voix au choix du joueur** (menu « Voix », au plus 4 par langue) :

1. La déclarer sous sa langue dans `scripts/voice/alternatives.json`, avec un nom et une
   version distincts de ceux de la voix par défaut. Son `provider` doit être connu du jeu :
   voir [reference.md](reference.md#autres-voix-dune-langue).
2. Générer, contrôler et sauvegarder ses clips (étapes 2 à 6), avec `--version <version>` sur
   chaque commande. `voice:review` range alors ses fichiers de travail sous la version
   (`transcripts-<l>-<version>.jsonl`).
3. Publier, accord et `--dry-run` d'abord :
   1. `npm run voice:publish -- clips --lang <l> --version <version> --bucket leapmultix-voices` ;
   2. `npm run voice:check-online -- --lang <l> --version <version> --allow-other-version` ;
   3. `npm run voice:publish -- alternative --lang <l> --version <version> --bucket leapmultix-voices --distribution <id> --audience test`,
      refusé tant qu'un clip manque ou diffère.
4. Tester avec `?voix=test` (menu « Voix » de la langue), puis relancer `alternative` avec
   `--audience all`. `voice:check-online -- --lang <l> --version <version>` montre alors
   l'entrée servie.
5. Retirer : `alternative` avec `--remove`. La voix par défaut n'est pas touchée.

**Essai local** :

1. `npm run voice:publish -- local --lang <l> --audience all --default-on`. La commande
   garde les autres langues de l'index local. Pour le menu « Voix », ajouter ensuite une
   autre voix : `npm run voice:publish -- local --lang <l> --version <version> --audience all`.
2. `npm run serve`.
3. Ouvrir `http://localhost:8080/index.html?voix=local`. Cela ne marche que sur localhost,
   et `?voix=local` y vaut marque de testeur. Le serveur n'écoute que sur cet ordinateur et
   ne sert que le site publié, plus `voice/`.

**Nouvelle langue, nouvelle voix ou nouveau fournisseur** : voir
[reference.md](reference.md#nouvelle-langue-ou-nouvelle-voix).
