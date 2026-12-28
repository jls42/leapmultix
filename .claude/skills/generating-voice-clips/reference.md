# Voix enregistrée : référence

## Dépôt privé des voix (GitHub privé `jls42/leapmultix-voices`)

Les scripts le cherchent là où le dit la variable `LEAPMULTIX_VOICES`, sinon dans
`../leapmultix-voices` ; `--out` passe avant les deux.

| Chemin                                 | Contenu                                                                          |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| `clips/<l>/<version>/<empreinte>.mp3`  | clips traités, MP3 mono 64 kb/s, −20 LUFS : ceux que le jeu lit                  |
| `manifests/<l>/<version>.json`         | par clip : phrase, texte dit, durée, sha256, coût, identifiant de requête        |
| `manifests/<l>/<version>.runs.jsonl`   | bilan de chaque exécution de la génération                                       |
| `manifests/<l>/<version>.billed.jsonl` | registre : une ligne par réponse payée, écrite dès sa réception (plafond cumulé) |
| `raw/` (hors git)                      | sorties brutes du fournisseur, pour retraiter sans payer                         |
| `ecoute/` (hors git)                   | pages d'écoute (`voice:listen`) ; `avant/<l>/<version>/` : clips remplacés       |

L'empreinte est `voiceKey(phrase)` (`js/core/spoken-text.js`) : la phrase exacte passée à
`speak()`. Le texte envoyé à la synthèse peut différer (`scripts/voice/said-text.mjs`).

## Fournisseurs

`scripts/voice/providers/` : un module par fournisseur (`elevenlabs.mjs`, `google.mjs`,
`mistral.mjs`),
avec la même interface :

- `credits()` : `{ used, limit }`, ou `null` si le solde n'est pas lisible ;
- `checkVoice(voice)` ;
- `synthesize({ text, voice, signal })`, qui rend `{ audio, requestId, cost }`.

Les erreurs sont des `ProviderError` (`providers/common.mjs`), classées par kind :

- `quota`, `auth`, `voice`, `response` arrêtent toute la génération ;
- `rate`, `server`, `network` sont réessayés ;
- `request` ne fait échouer que sa phrase.

Le classement est propre à chaque fournisseur :

|             | ElevenLabs (fr)                                      | Google (en, es, pt)                                                                            | Mistral (Jane en anglais, Marie en français)                               |
| ----------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Clé         | `ELEVENLABS_API_KEY`, en-tête `xi-api-key`           | `GOOGLE_TTS_API_KEY` (classique, `AIza…`), en-tête `x-goog-api-key`                            | `MISTRAL_API_KEY`, en-tête `Authorization: Bearer`                         |
| Coût        | en-tête `character-cost` (≈ 0,44 crédit/caractère)   | inconnu de l'API ; 30 $ le million de caractères, le premier million du mois offert            | inconnu de l'API ; 16 $ le million de caractères                           |
| Solde       | `credits()` lisible, `--reserve`                     | aucun : `--max-total-chars` obligatoire                                                        | aucun : `--max-total-chars` obligatoire                                    |
| 401 / 403   | clé refusée (`auth`)                                 | clé refusée (`auth`), sauf 403 `BILLING_DISABLED` (`quota`) ; 400 `API_KEY_INVALID` : `auth`   | 401 clé refusée ; **403 : modération**, la phrase seule échoue (`request`) |
| Voix        | bibliothèque (préavis de 730 jours), `publicOwnerId` | Chirp 3 HD, une voix par langue (`es-ES-Chirp3-HD-Sulafat`) ; 400 « does not exist » : `voice` | voix prête (`retention_notice` : 30), ou clonage avec consentement         |
| Brut        | MP3 128 kb/s                                         | WAV sans perte (LINEAR16, `sourceFormat: "wav"`)                                               | MP3                                                                        |
| Identifiant | en-tête `request-id`                                 | aucun                                                                                          | en-tête `mistral-correlation-id`                                           |

## Autres voix d'une langue

Le menu « Voix » des réglages (v30) propose, dans une langue, plusieurs voix enregistrées :
en anglais, Sulafat (Google) et Jane (Mistral AI).

- **Déclaration** : `scripts/voice/alternatives.json`, `{ "<langue>": [ { …champs de
voices.json… } ] }`. `loadVoiceVersion(lang, version)` (`generate.mjs`) rend la voix par
  défaut sans version ou avec la sienne, sinon l'autre voix de cette version, sinon une erreur
  (« Aucune voix … »).
- **Index** : l'entrée de la langue garde la voix par défaut en tête, puis `alternatives`,
  chacune `{ voice, version, format, audience, provider }`. Le jeu écarte une autre voix
  invalide, au nom ou à la version déjà pris, ou au-delà de 4 ; `publish alternative` refuse
  de l'écrire. Un jeu d'avant la v30 ignore `alternatives` et `provider`.
- **Jeu** : menu visible dès que deux voix de la langue sont ouvertes à ce navigateur ;
  choix gardé par langue (`recordedVoiceChoice`), qui revient à la voix par défaut si le
  choix quitte l'index. Chaque voix a son moteur de clips ; la mention nomme son service
  (`recorded_voice_hint_<provider>`). Le service worker garde les clips de chaque version
  annoncée, par défaut ou autre. `Voice fallback` porte `{ cause, lang, voice }`.
- **Outils** : `--version` sur `generate.mjs`, `voice:review`, `voice:check`,
  `voice:listen`, `voice:check-online` et `voice:publish -- clips|local|alternative`.
  `voice:check-online --version` accepte un index qui annonce la version parmi les autres
  voix ; avant `alternative`, il lui faut `--allow-other-version`.
- **Publication** : `alternative --version <v> [--audience test|all]` ajoute ou met à jour
  l'autre voix, aux conditions de `index` (clips en ligne et identiques, corpus couvert) ;
  `--remove` la retire sans rien vérifier. La langue doit déjà être dans l'index. `index`
  garde les autres voix, sauf celle qui deviendrait la voix par défaut.

## Page d'écoute (`npm run voice:listen`)

`npm run voice:review -- --lang <l> [--compare <fichier>]` enchaîne Whisper, le contrôle et
cette page : c'est la commande habituelle. `voice:listen` refait seulement la page.

`scripts/voice/listen-page.mjs --lang <l> [--transcripts <fichier.jsonl>] [--sample <n>]
[--compare <fichier>] [--out <dépôt des voix>]` écrit une page HTML autonome dans
`ecoute/` du dépôt des voix et en affiche l'adresse `file://`.

- **Sans `--compare`** (`<l>-<version>.html`) : deux parties marquées.
  - « À écouter » : les clips signalés par les règles de `voice:check` (voir l'étape
    « Contrôles » du skill : nombres, ressemblance et mots en trop, durée rapportée au débit
    de la voix), les seuls que le propriétaire écoute. Sans `--transcripts`, seules les
    durées signalent.
  - « Pour la forme », à part et facultative : un échantillon (`--sample`, 12 par défaut) de
    clips que rien ne signale. D'abord les textes imposés, de la langue (`SAID_OVERRIDES`,
    « Texte imposé ») ou de la voix (`saidOverrides`, « Texte imposé (voix) »), sur la moitié
    au plus ; puis les phrases où un nombre s'accorde en genre (« une fois 7 », « una caja ») ;
    puis d'autres clips. Chaque groupe est régulièrement espacé. En espagnol, où les nombres
    se disent en lettres, seuls les accords comptent comme tels.
- **Avec `--keys <fichier>`** (`<l>-<version>-lot.html`) : la même page, limitée aux
  empreintes du fichier, un lot de nouvelles phrases par exemple. La durée se juge toujours
  au débit de toute la voix. Ne va pas avec `--compare`.
- **Avec `--compare <fichier>`** (`<l>-<version>-refaits.html`) : pour chaque empreinte de la
  liste, l'ancien clip (mis de côté par `generate.mjs` dans `ecoute/avant/`, le dernier
  remplacé seulement) et le nouveau, ce que Whisper a entendu de chacun, et son verdict sur
  le nouveau (juste, douteux, pas encore transcrit). Une empreinte sans clip est listée à
  part (génération à relancer).
- **Cases « à refaire »** : les cases cochées forment la liste à copier (bouton « Copier la
  liste », sinon la liste est sélectionnée pour Ctrl+C). Elles restent cochées d'une
  ouverture à l'autre (stockage local du navigateur, par page), tant que le clip n'a pas
  changé : un clip refait depuis n'est plus coché.
- Les listes d'empreintes (`--compare`, comme `--redo` et `--keys` de `generate.mjs`) sont
  vérifiées : une empreinte mal formée arrête le script.

## Génération : codes de sortie et arrêts

| Code | `stop` du bilan           | Que faire                                                                                                                   |
| ---- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 0    | `null`                    | tout est fait                                                                                                               |
| 0    | `budget` / `limit`        | `--max-chars`, `--max-total-chars`, `--reserve` ou `--limit` atteints : relancer plus tard                                  |
| 3    | `quota`                   | crédits ou solde épuisés : relancer après recharge ou avec une autre clé                                                    |
| 4    | `failures` ou échecs      | des phrases en échec (arrêt à 20) : lire les lignes « échec » qui suivent le bilan, ou `failed` dans `<version>.runs.jsonl` |
| 1    | `auth` / `voice` / erreur | clé refusée, voix inaccessible, réglages changés (voir ci-dessous)                                                          |
| 130  | `interrupted`             | Ctrl+C : relancer la même commande                                                                                          |

Plafond cumulé déjà atteint au démarrage (`--max-total-chars`) : refus immédiat, code 1, avec
les caractères déjà payés et le plafond.

Garanties : aucun fichier sous son nom final avant d'être complet et vérifié (ffprobe) ;
les `.part` d'une exécution interrompue sont supprimés au démarrage ; un brut déjà payé est
retraité sans nouvel appel ; un clip de plus de 30 s (hallucination du modèle) est refusé.

## Dépannage

- **« ELEVENLABS_API_KEY manquante », « GOOGLE_TTS_API_KEY manquante » ou « MISTRAL_API_KEY
  manquante »**, ou « mal formée » :
  `--env-file` oublié, variable mal nommée ou valeur sur plusieurs lignes ; vérifier avec
  `grep -c`, jamais en l'affichant. La variable lue est celle du fournisseur de la voix.
- **« Crédits illisibles avec cette clé »** : donner `--max-total-chars` (ou `--max-chars`).
- **Mistral 403 (modération)** : la phrase est refusée à chaque essai. Texte dit de même
  sens dans `SAID_OVERRIDES`, ou voix de l'appareil pour elle (`--allow-missing` à la
  publication), au choix du propriétaire.
- **Mistral 429, Google 429** : débit dépassé, réessayé tout seul ; s'il revient souvent,
  baisser `--concurrency`.
- **Google 401 « API keys are not supported by this API »** (`CREDENTIALS_MISSING`) : clé liée
  à un compte de service (`AQ.…`, créée par AI Studio ou avec la case « Authentifier les appels
  d'API via un compte de service »). Créer une clé classique (`AIza…`), case décochée, restreinte
  à Cloud Text-to-Speech.
- **Google 403 `API_KEY_SERVICE_BLOCKED`** : la clé est restreinte à une autre API ; y ajouter
  Cloud Text-to-Speech. **403 `SERVICE_DISABLED`** : activer l'API dans le projet de la clé.
  **403 `BILLING_DISABLED`** : rattacher un compte de facturation, même pour le quota gratuit.
- **« Traitement impossible, brut gardé »** (code 1) : ffmpeg ou ffprobe en panne ou absent ;
  le brut payé reste, la relance le retraite sans nouvel appel.
- **« Une génération tourne déjà »** : une autre exécution tient le verrou
  (`manifests/<l>/<version>.lock`) ; attendre sa fin. Un verrou laissé par un processus
  disparu est repris tout seul.
- **Clips à long silence ou à clic final** : corriger `audio-process.mjs`, puis
  `generate.mjs --lang <l> --reprocess` (depuis les bruts, gratuit), tant que rien n'est
  publié.
- **« n'est pas utilisable avec cette clé »** (ElevenLabs) : la voix de bibliothèque n'est
  pas dans ce compte ; l'ajouter depuis la bibliothèque de voix (propriétaire public : champ
  `publicOwnerId` de `voices.json`). Son identifiant reste le même.
- **« n'existe pas pour <langue> »** (Google) : nom de voix ou code de langue faux ; lister
  les voix par `GET /v1/voices?languageCode=<xx-XX>`.
- **« n'existe plus ou n'est pas accessible »** (Mistral) : la voix prête a été retirée
  (préavis `retention_notice`) ou l'identifiant est faux ; lister les voix par
  `GET /v1/audio/voices`. Les clips déjà générés restent.
- **Une voix avale un mot ou une syllabe** (« rente » pour « trente », « Combien font 41 ? »
  pour « Combien font 49 moins 41 ? ») : Whisper sur le brut (`raw/<l>/s-<réglages>/`) dit si
  le défaut vient du modèle ou du traitement. Du modèle : une nouvelle prise suffit le plus
  souvent (`--redo`) ; s'il résiste, un texte dit propre à la voix (`saidOverrides`).
- **« Texte dit propre à la voix pour une phrase absente du corpus »** : clé de
  `saidOverrides` mal recopiée ; elle doit être la phrase exacte de `speak()`.
- **« Les réglages de la voix … ont changé »** : `voices.json` a changé sous une version
  existante ; remettre les réglages, ou créer une nouvelle version (nouvelle génération).
- **Clip signalé par Whisper** : le refaire d'abord, deux ou trois tours ; ne faire écouter
  que ce qui reste signalé. Whisper n'entend pas « un » / « une » (échantillon d'accords à
  l'écoute) et se trompe parfois sur les phrases courtes.
- **Nouvelle prise identique** : Google redonne parfois, pour la même phrase, le même son à
  l'octet près. `--redo` n'y change rien ; essayer un texte dit propre à la voix. `voice:check`
  garde alors la transcription de ce contenu (il ne la croit pas périmée).
- **Défaut que Whisper n'entend pas** : il écrit « plus » que la voix dise « plu » ou « pluss ».
  Seule l'écoute le trouve ; un motif relevé sur quelques clips se vérifie sur un échantillon
  des phrases du même type, puis se corrige pour toutes (texte dit propre à la voix).
- **Sulafat en français** : un « 1 » final écrit en chiffre est avalé (« moins 1 » entendu
  « moins ») ; « un » en lettres passe. « plus » est lu comme l'adverbe (« plu ») dans toutes
  les questions et la moitié des égalités ; « plusse » se dit « pluss ». `sulafat-v1-4` porte
  `saidWords: { "plus": "plusse" }` et ses textes propres (`alternatives.json`).
- **`curl` sur `/voice/` répond 403** : la fonction CloudFront `voice_guard` ne sert que les
  requêtes du jeu (`Sec-Fetch-Site: same-origin`) ; `check-online.mjs` envoie cet en-tête.
- **Clip absent en ligne** : 403 (pas de listage du bucket) ; le jeu passe à la voix de
  l'appareil pour cette phrase.

## Nouvelle langue ou nouvelle voix

1. **Choisir la voix.**
   - Faire un banc d'écoute avec le skill `comparing-voices` (`npm run voice:bench`) : 22
     phrases du vrai corpus dans les voix candidates, traitées comme les clips du jeu,
     passées dans Whisper, sur une page où le propriétaire choisit.
   - Voix disponibles :
     - ElevenLabs : `GET /v1/voices/<voice_id>` ;
     - Google : `GET /v1/voices?languageCode=<xx-XX>` (Cloud Text-to-Speech). Au 26/09/2026,
       30 voix Chirp 3 HD par langue, dont 14 féminines (Achernar, Aoede, Autonoe, Callirrhoe,
       Despina, Erinome, Gacrux, Kore, Laomedeia, Leda, Pulcherrima, Sulafat, Vindemiatrix,
       Zephyr), natives de la langue demandée. Gemini TTS (API Gemini) a aussi une bibliothèque
       de voix régionales, mais facture la durée de l'audio, sans quota gratuit ;
     - Mistral : `GET /v1/audio/voices`. Au 26/09/2026, les voix prêtes étaient Jane (femme)
       et Oliver en anglais britannique, Paul en anglais américain, et Marie (femme) en
       français, **aucune en espagnol**. Le modèle parle pourtant 9 langues : une voix d'une
       autre langue garde son accent, ou dit les nombres dans sa langue. Marie existe en six
       variantes (Neutral, Curious, Happy, Excited, Sad, Angry) : Curious a été retenue le
       27/09/2026 après un banc de 22 phrases face à Neutral (0 doute de Whisper pour les
       deux).
2. **Ajouter l'entrée de la langue** dans `scripts/voice/voices.json` : `provider`, `voice`
   (nom de l'index : `^[a-z0-9][a-z0-9-]{0,31}$`), `version`, `voiceId`, `model`,
   `languageCode`, `sourceFormat`, `settings`, `encoding`.
   - `publicOwnerId` (ElevenLabs) et `voiceName` sont descriptifs : ils restent hors des
     empreintes.
3. **Règles du texte dit** pour la langue (`said-text.mjs`) : le test
   `tests-esm/voice/said-text.esm.test.mjs` exige que chaque mot qui suit un nombre dans le
   corpus soit classé. L'anglais n'en a pas besoin.
   - Avec une langue de plus viennent aussi : `scripts/voice/transcript-compare.mjs`
     (mots-nombres de la langue, écritures de Whisper, contrôle strict), le verrou des pages
     juridiques (la date dans chaque langue), les espaces insécables des astuces chiffrées et
     la page hors ligne.
   - Faire relire la traduction par un relecteur qui la retraduit **avant** de voir le
     français : il trouve ce qu'une relecture côte à côte laisse passer.
   - **Langue qui n'écrit pas ses nombres comme le français** (arabe, hindi, coréen…) : un
     module `scripts/voice/said/<langue>.mjs` écrit le texte dit (nombres en lettres,
     compteurs, particules), relu par deux relecteurs avant tout son. Dans
     `transcript-compare.mjs` : `WORDS.set('<langue>', …)` (découpage, mots de calcul comparés
     à part), `WHISPER_SPELLINGS.set('<langue>', […])` (chaque expression avec le drapeau `g`),
     et le vocabulaire de la seconde écoute (`LISTENING_VOCABULARY`) : sans lui, `voice:review`
     signale des centaines de clips sains. L'ancienne écriture `WORDS.<langue> = …` lève une
     erreur au chargement.
   - **Lecture littérale** : si un modèle CTC de la langue existe, l'ajouter (table des
     modèles, règle du juge, chaînes réelles en test : « Ajouter une langue » dans
     `docs/voix-enregistree.md`), puis régler seuil et bruits connus sur une lecture de toute
     la voix, pas d'avance.
   - **Essai avant la langue entière** : une centaine de phrases prises dans chaque famille et
     chaque opération (le `--limit 25` ne donne que des phrases fixes), transcrites par Whisper,
     pour régler le texte dit et la comparaison avant de payer le reste. Quand Whisper entend mal
     une tournure, essayer une autre écriture du même texte sur trente phrases : c'est souvent la
     voix qui la dit mal, pas Whisper qui l'entend mal.
   - **Un nombre laissé en chiffres peut être dit dans une autre langue**, et Whisper l'écrit
     quand même en chiffres : en japonais, « 11 » en tête de phrase dit « イレブン » (7/12/2026).
     Passer l'essai à la lecture littérale avant de choisir entre chiffres et lettres.
4. **Mention « voix de synthèse »** : `recorded_voice_hint_<provider>` (dans chaque langue) nomme le
   service de la voix entendue, d'après le `provider` de l'index ; `recorded_voice_hint` de la
   langue sert quand l'index ne le donne pas, et doit nommer le service de sa voix par défaut.
   Elles partent en ligne **avant** l'index de la langue, puisque la case s'affiche dès que la
   langue y entre.
5. **Nouveau fournisseur** :
   - un module dans `scripts/voice/providers/`, sur l'interface ci-dessus, avec les outils de
     `common.mjs` ;
   - son entrée dans `PROVIDERS` de `generate.mjs` : fabrique, variable de la clé, adresse
     de test, conseil quand la voix est inaccessible ;
   - des tests sur le modèle de `tests-esm/voice/google.esm.test.mjs` ou `mistral.esm.test.mjs`, sur les réponses
     réelles de l'API ;
   - côté jeu : son nom dans `VOICE_PROVIDERS` (`js/core/voice-index.js`) et
     `PROVIDER_LABELS` (`js/voice-clips.js`), sa mention `recorded_voice_hint_<provider>` en
     fr, en et es. Sans eux, l'index publié ne porte pas son `provider`, le menu la nomme sans
     service et la mention reste celle de la langue.

## Seconde écoute et lecture littérale

Trois instruments, trois questions. Aucun ne remplace l'autre, et aucun ne remplace une oreille
de la langue.

| Instrument                                    | Ce qu'il voit                                                                                     | Ce qu'il ne voit pas                                                                               |
| :-------------------------------------------- | :------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------- |
| Whisper (`voice:review`)                      | un nombre faux, un mot en trop ou en moins, un clip coupé                                         | une voyelle déformée, un nombre dit dans une autre langue : il écrit le mot juste                  |
| Cohere Transcribe 2 (`voice:review --cohere`) | la même chose, avec d'autres erreurs que Whisper : il confirme un clip que Whisper signale à tort | la même chose que Whisper                                                                          |
| Lecture littérale (`literal.mjs`)             | ce qui est prononcé, lettre à lettre : « vonti », « nein » pour « neun », un mot avalé            | le sens ; et chaque modèle a ses bruits (« minos » pour « minus », « tra i più » pour « tre più ») |

- **Ordre** : `voice:review` (avec ou sans `--cohere`), boucle des refaits de Whisper, lecture
  littérale de toute la langue, boucle de ses refaits, lecture finale de toute la langue,
  `voice:review`, puis seulement la publication : un clip en ligne ne se réécrit pas.
- **Lire deux écritures côte à côte.** Un clip que la lecture littérale signale et que Whisper
  et Cohere entendent juste est le plus souvent un bruit du modèle littéral (japonais : 14
  clips sur 9 485, que Whisper entend tous justes). Un clip que Whisper valide et que la lecture
  littérale écrit avec un autre mot est le plus souvent un vrai défaut. Un clip que Whisper et
  Cohere signalent tous les deux est une vraie ambiguïté : en italien « millecinque » (1005)
  écrit « 1500 » par les deux, parce que « mille e cinque » se dit aussi pour 1 500.
- **Installation**, une fois, chacun dans son venv (`docs/voix-enregistree.md` donne les
  commandes) : `.venv-literal` par `requirements-literal.txt`, à empreintes (5,4 Go, 1,2 Go par
  modèle) ; `.venv-cohere` par `requirements-cohere.in`, **provisoire** : le modèle exige une
  version de transformers pas encore publiée, prise à un commit précis, sans empreintes. À
  remplacer par la version publiée dès sa sortie.
- **Carte graphique** : une passe à la fois. Deux passes ensemble manquent de mémoire ; une
  passe tombée ne prouve rien, lire son code de sortie avant de conclure « 0 douteux ».
- **Régler un instrument avant de s'en servir comme juge** : lui donner des prises dont la
  faute est connue (les clips remplacés restent dans `ecoute/avant/`) et des prises saines. Un
  bon contrôle signale les premières sans signaler les secondes. Mesuré le 8/12/2026 : une
  écoute à l'aveugle par un grand modèle de langage écrit « ventitré » pour « vonti » et
  « otto » pour « atto » (elle voit un mot absent, pas une voyelle) ; en japonais elle écrit
  bien « イレブン », et sert donc d'arbitre des lectures de nombres.
- **Un bruit de modèle se prouve par un témoin**, pas par une impression : « tra i più » est
  écrit aussi pour des voix d'autres familles de synthèse ; « いっかける » pour « 1 かける »
  est écrit 79 fois sur 79 alors qu'une écoute à l'aveugle écrit « いちかける ».
- **Sans modèle fiable** (coréen : « mesure seulement » ; hindi, arabe : aucun modèle) : le
  contrôle reste Whisper, ses secondes écoutes, un modèle de phonèmes sur la classe à risque
  et une écoute à l'aveugle par échantillon. Le dire au propriétaire tel quel.

## Infra (dépôt `leapmultix-infra`, `voices.tf`)

Bucket privé `leapmultix-voices` (préfixe `voice/`, versionné), lu par la distribution du
site seulement ; `/voice/index.json` jamais en cache à la périphérie, `/voice/*` au cache de
l'objet. Voir `docs/voix-enregistree.md`, section « En place : l'infra ».
