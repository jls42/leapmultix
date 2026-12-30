# Voix enregistrée

LeapMultix lit à voix haute les questions, les encouragements et les explications. La
synthèse du navigateur rend très différemment selon l'appareil : bonne sous Chrome
Linux, mais imposée et lente sur Android, compacte sur Mac et iPhone. La version v21
l'a donc coupée par défaut (#53).

La voix enregistrée remplace cette synthèse par des phrases pré-enregistrées, avec
repli automatique sur la voix de l'appareil. Ce document décrit le choix, ce qui est en
place et ce qui vient ensuite.

## Choix

- **Voix, une par défaut dans chaque langue** ; d'autres au choix du joueur (menu « Voix »,
  plus bas) :
  - **Français : « Lucie »**, ElevenLabs.
    - Voix de bibliothèque `YxrwjAKoUKULGd0g8K9Y`, avec un préavis de retrait de 730 jours ;
      modèle Eleven v4 (`lucie-v4-2`, 22/12/2026), après Eleven v3 (`lucie-v3-3`).
    - Retenue après un banc d'écoute ; un essai sur la table de 7 a été validé sur téléphone.
    - **Eleven v4, retenue par le propriétaire le 6/12/2026** après le banc `fr-eleven-v4`
      (26 phrases, v3 face à v4 et v4 Turbo) et l'écoute de la langue entière ; 7 clips que
      Whisper ou la mesure en phonèmes signalaient ont été refaits avant publication.
      Eleven v4 n'a que la stabilité et la ressemblance pour réglages (ni style, ni vitesse) ;
      Lucie y parle un peu plus lentement (0,078 s par caractère contre 0,068).
    - Liaison de « moins un », mesurée en phonèmes sur les 227 phrases concernées : la v3
      publiée la fait dans 195 d'entre elles (les 50 questions courtes, 125 des 127 « N moins 1
      égale M », 20 des 50 « Combien font N moins 1 ? »). La v4, écrite en chiffres et après
      quatre tours de prises, dans 105 (11, 68 et 26). Écrire « moins z'un » la force, mais
      s'entend comme un « zun » détaché (banc `fr-liaison-v4`). L'écriture phonétique d'Eleven v4
      (`"/…/"`) fait dire « slash » par l'API de synthèse.
  - **Anglais et espagnol : « Sulafat »**, Google Cloud Text-to-Speech, voix Chirp 3 HD
    (`en-GB-Chirp3-HD-Sulafat`, `es-ES-Chirp3-HD-Sulafat`), depuis le 26/09/2026.
    - Espagnol : Jane (ci-dessous), générée puis écartée à l'écoute pour son accent anglais.
      Bancs de remplacement sur 13 phrases du corpus, dont trois avec 11 : 9 voix castillanes
      de la bibliothèque Gemini (Gemini 3.8 Flash-Lite et Flash) et les 14 voix féminines
      Chirp 3 HD en es-ES. Whisper : 129/130, 128/130 et 180/182, les seuls doutes de Chirp
      portant sur « Modo Quiz ». Le propriétaire retient Sulafat en Chirp 3 HD.
    - Anglais : banc de 11 phrases, Jane face à des voix « chaleureuses » de Google (Chirp 3
      HD britannique et américain, 8 voix Gemini Flash). Le propriétaire retient Sulafat en
      anglais britannique, comme Jane. Jane reste au choix du joueur (menu « Voix »).
    - Coût : 30 $ le million de caractères, mais le premier million de chaque mois est offert.
  - **Portugais du Brésil : « Sulafat »** aussi (`pt-BR-Chirp3-HD-Sulafat`), depuis le 6/12/2026.
    - Langue choisie pour son public sur Google Play (Brésil : 2e marché en téléchargements,
      88 % d'Android) ; Chirp 3 HD n'a pas de voix en portugais du Portugal.
    - Nombres dits en lettres, comme en espagnol ; « um » et « dois » s'accordent devant un nom
      féminin (« uma caixa », « duas crianças », « vinte e uma maçãs ») ; l'opération se lit avec
      le nombre seul (« dois vezes três »), lecture jugée courante en classe au Brésil par deux
      relectures, sans locuteur natif : à faire entendre à un Brésilien.
    - Textes traduits puis relus par retraduction vers le français ; essai de 25 clips : Whisper
      25 sur 25.
      L'espagnol et l'anglais, refaits compris, tiennent dans ce million : 0 $.
    - Le texte dit espagnol garde **tous les nombres en lettres** : Sulafat les dit justes,
      et l'écriture ne laisse aucune lecture au hasard.
  - **Anglais jusqu'au 26/09/2026, puis autre voix au choix du joueur : « Jane - Neutral »**,
    Mistral Voxtral TTS (`voxtral-mini-tts-2603`).
    - Voix prête `82c99ee6-f932-423f-a4a3-d403c8914b8d`, femme, anglais britannique, avec
      un préavis de retrait (`retention_notice`) de 30.
    - Retenue le 25/09/2026 après un banc de 3 variantes × 24 phrases du corpus :
      - 0 doute de Whisper ;
      - la plus nette et la plus régulière ;
      - 0,126 s par caractère sur les questions, contre 0,079 pour Lucie.
    - Mistral a été choisi pour son coût : environ 3,40 $ pour tout l'anglais.
  - **Français, autre voix au choix du joueur : « Marie - Curious »**, Mistral Voxtral TTS
    (`voxtral-mini-tts-2603`). Lucie reste la voix par défaut.
    - Voix prête `e0580ce5-e63c-4cbe-88c8-a983b80c5f1f`, femme, français, avec un préavis de
      retrait de 30.
    - Banc du 27/09/2026 : 22 phrases du corpus (annonces, bravos, erreurs, « une fois 7 »,
      11, 108, énoncés), Marie - Neutral et Marie - Curious face à Lucie. 0 doute de Whisper
      pour les deux ; 0,072 et 0,081 s par caractère, contre 0,071 pour Lucie. Le propriétaire
      retient Curious.
    - Génération du 27/09/2026 : 7 437 clips, aucun refus de la modération. Whisper en
      signalait 133 à la première prise, presque tous pour une syllabe avalée par le modèle
      (« rente » pour « trente », « roi » pour « trois ») : 164 nouvelles prises en 5 tours les
      ont rendus justes, sauf « Combien font 48 moins 41 ? » et « 49 moins 41 », dits justes
      seulement avec les nombres en lettres (texte dit propre à Marie, `saidOverrides`).
    - Coût : 225 455 caractères pour la voix, et 1 690 pour le banc et les essais, soit
      environ 3,63 $.
  - **Français, autre voix au choix du joueur : « Sulafat »**, Google Cloud Text-to-Speech
    (`fr-FR-Chirp3-HD-Sulafat`). C'est la voix de l'anglais et de l'espagnol : le joueur qui la
    choisit garde la même voix dans les trois langues. Lucie reste la voix par défaut.
    - Banc du 27/09/2026 (`npm run voice:bench`, `scripts/voice/benches/fr-google.json`) :
      22 phrases du corpus, Sulafat, Leda, Aoede et Achernar (Chirp 3 HD fr-FR) face à Lucie
      et Marie. Whisper : 0 doute pour Sulafat et Leda ; Aoede et Achernar avalent le « 1 »
      final de « Combien font 5 fois 1 ? ». Débit : 0,086 s par caractère pour Sulafat, 0,077
      pour Lucie, 0,090 pour Marie. Le propriétaire retient Sulafat, au choix du joueur.
    - Génération du 27/09/2026 : 7 437 clips, aucun échec. À la première prise, Whisper en
      signalait 112 (98 nombres entendus autrement, 14 durées) ; trois tours de refaits en ont
      laissé 11, écoutés par le propriétaire, qui en a écarté 3.
      - Sulafat avale un « 1 » écrit en chiffre en fin de phrase (« Combien font 38 moins 1 ? »
        entendu « 38 moins ») : écrit « un », il passe. Un nombre en tête de phrase se dit mieux
        en lettres (« Dix moins combien… »).
      - Elle lit « plus » comme l'adverbe (« de plus ») et dit « plu » : Whisper ne l'entend
        pas, l'oreille du propriétaire si. Relevé d'abord sur les phrases en « 2 plus », puis,
        à l'essai en prod de `sulafat-v1-1`, sur « Combien font 7 plus 10 ? » : toutes les
        questions en « plus » le disaient ainsi, et la moitié des égalités. Écrit « plusse », il
        se dit « pluss » (validé à l'oreille sur 12 phrases).
      - `sulafat-v1-2` écrit donc « plusse » pour Sulafat seule, dans les 1 210 phrases en
        « plus » (`saidWords` de son entrée : un mot écrit autrement, partout où il apparaît),
        et garde 19 textes propres (`saidOverrides`) pour le « 1 » final et le premier nombre.
        Les clips de Lucie et de Marie ne bougent pas. Les 6 307 autres phrases viennent des
        bruts de `sulafat-v1-1`, sans nouvel appel.
      - Google redonne parfois, pour la même phrase, le même son à l'octet près : une nouvelle
        prise n'y change rien, seul un autre texte dit aide.
    - Coût : 228 239 caractères pour `sulafat-v1-1`, 25 110 pour les phrases en « plus » de
      `sulafat-v1-2`, 673 pour les essais de textes dits et 2 552 pour le banc, dans le million
      offert du mois : 0 $.
  - **Espagnol, essai écarté : Jane - Neutral**, le 26/09/2026. Mistral n'a aucune voix
    espagnole.
    - Banc des 30 voix prêtes : le propriétaire retient Jane, les autres ne convainquent pas.
    - En chiffres, Jane dit les nombres en anglais (« 7 por 8 » : charabia pour Whisper,
      « 9 » dit « nine ») : 6 phrases sur 8 justes. En lettres (« siete por ocho »), 5 sur 5.
    - Le texte dit espagnol écrit donc **tous les nombres en lettres** (`said-text.mjs`), avec
      l'accord devant un nom (« veintiún caramelos », « veintiuna manzanas »).
    - Coût : 323 098 caractères, environ 5,17 $ (3,58 $ en chiffres).
    - Jane reste une voix britannique qui parle espagnol : un hispanophone entend l'accent.
      Les 7 437 clips (374 895 caractères payés, environ 6 $) n'ont pas été publiés.
- **Corpus fini** : le jeu ne dit qu'environ 7 400 phrases par langue. Elles sont
  toutes enregistrées à l'avance ; aucun appel à un fournisseur pendant une partie.
- **Format** : MP3 mono sur le site. Safari et iOS ne lisent l'Opus en WebM qu'à partir de
  17.4 (en partie) et 18.4.
- **Appli Android** : les mêmes phrases en Opus (conteneur Ogg, fichiers `.ogg`, 24 kb/s),
  que sa WebView sait lire : trois fois moins lourd que le MP3, sans différence entendue à
  l'écoute (23/11/2026 ; 32, 24 et 16 kb/s comparés). L'index dit le format de chaque voix
  (`format` : `mp3` ou `opus`, `VOICE_FORMATS` de `js/core/voice-index.js`) ; un navigateur
  qui ne lit pas le format d'une voix ne la propose pas. Les commandes de publication du
  site n'écrivent que du MP3.
- **Encodage** : 64 kb/s et 0,15 s de silence avant la phrase. À 48 kb/s avec 0,05 s, Whisper
  entendait mal le début du premier mot (« vingt », « huit ») : sur 17 clips qu'il entendait
  juste en brut et faux une fois traités, 0 redevenait juste ; à 64 kb/s avec 0,15 s, 11.
- **Audio hors du dépôt du jeu** : les clips vivent dans un dépôt privé et dans un
  bucket S3 dédié, servi par CloudFront sur `/voice/*`. Les forks et le développement
  local gardent la voix de l'appareil, sauf à brancher les voix libres (Marie, Jane et
  Sulafat), publiées à part dans `leapmultix-voix-libres`.
- **Repli** : la voix de l'appareil reprend si un clip manque, est en erreur, est
  refusé par le navigateur, ne démarre pas en 1,5 s, ou n'est pas en cache hors ligne.
- **Voix de l'appareil** (`getBestVoice` de `js/speech.js`) : une voix locale d'abord, rien
  ne quitte l'appareil ; une voix réseau (« Google français » de Chrome, qui envoie chaque
  phrase à son service) seulement si l'appareil n'a aucune voix de la langue. Les voix de
  piètre qualité (eSpeak…) restent écartées.
- **Appareil sans voix de la langue** (v126) : la liste des voix connue et aucune de la
  langue du jeu, la phrase n'est pas lue. Le navigateur la lirait sinon avec sa voix par
  défaut, d'une autre langue (un calcul arabe dit « quatre neuf » par une voix française,
  ses lettres sautées). Le moteur le dit (`speaksLanguage()`), et la voix enregistrée attend
  alors un clip lent au lieu de se replier au bout de 1,5 s. Liste vide (pas encore
  chargée) : la phrase est lue comme avant.

## Règle : toute phrase dite passe par les traductions

Une phrase prononcée vient toujours de `assets/translations/{fr,en,es}.json`, jamais
d'un texte écrit dans le code. Sinon elle n'a pas de clip, ou le jeu parle français au
milieu d'une partie en anglais.

- Une traduction manquante (`[clé]`) n'est jamais prononcée.
- Un texte de repli (message d'arcade non traduit, par exemple) s'affiche mais ne se
  lit pas.
- Les accords au pluriel s'écrivent dans la traduction :
  `{n, plural, one {# boîte} other {# boîtes}}` (`js/core/message-format.js`).
- Toute nouvelle phrase : les trois langues, puis le corpus, puis les clips.

## En place : les phrases et leur corpus

- **Questions** : « Combien font 7 fois 8 ? » (et non « 7 fois 8 égale ? », que
  l'oreille n'entend pas comme une question), « 7 fois combien égale 56 ? » pour la
  question à trou, l'égalité proposée lue telle quelle pour le vrai/faux. Dès la deuxième
  question d'une partie, la forme courte : « 7 fois 8 ? » (`speech_question_short`,
  `GameMode.spokenQuestionText`) ; la formule répétée à chaque question lassait.
- **Énoncés** accordés au singulier dans les trois langues (« 1 boîte de 7 pommes »).
- **Fin d'arcade** : une phrase sans le score, qui reste affiché.
- **Formes parlées et empreinte** : `js/core/spoken-text.js`. `voiceKey(texte)` est
  l'empreinte cyrb53 de la forme canonique de la phrase (NFC, apostrophes, blancs) ;
  le jeu et les scripts appellent la même fonction.
- **Corpus** : `scripts/voice/corpus.mjs` énumère, par langue, tout ce que le jeu peut
  passer à `speak()`, en important le code du jeu (opérations et leurs plages, formes
  parlées, données de l'Aventure et de la Découverte). `npm run voice:corpus` le
  résume, `node scripts/voice/corpus.mjs --list fr` en donne les phrases.
- **Verrou** : `scripts/voice/corpus.lock.json` garde, par langue, le nombre de phrases
  et leur sha256. Changer une phrase parlée fait échouer la CI tant que le verrou n'est
  pas mis à jour (`npm run voice:corpus:lock`), ce qui rappelle de régénérer les clips.
- **Tests de garde** (`tests-esm/voice/`) : verrou et empreintes uniques ; inventaire
  des appels à `speak()` ; vrais modes joués dans les trois langues, chaque phrase dite
  devant être dans le corpus.

Chiffres au moment de l'écriture : 7 437 phrases par langue ; 221 587 caractères en
français, 211 923 en anglais.

## En place : une seule file de parole

`js/speech.js` ne confie au moteur qu'une phrase à la fois, exactement celle passée à
`speak()` : plus aucun texte recollé (« Mode Quiz. Combien font… »), donc chaque phrase
dite reste une phrase du corpus.

- **Deux emplacements**, chacun avec son jeton : la phrase active, même pendant qu'un
  moteur la prépare, et une phrase en attente. Une phrase coupée ou remplacée est
  invalidée : ses événements tardifs (fin, erreur, clip arrivé trop tard) ne font rien.
- **Annonce** (`priority: 'high'`) : elle coupe tout, la dernière gagne. Une phrase
  normale arrivée pendant une annonce attend sa fin, sans la couper ; sinon elle coupe la
  phrase en cours.
- **Question en file** (`queue: true`) : après une bonne réponse, la question suivante
  attend la fin du « Bravo » ; elle est oubliée si l'enfant répond avant. Après une
  erreur, dans le Défi, la question suivante coupe la fin de l'explication.
- **Bonne réponse** : dans le Quiz et l'Aventure, le nombre trouvé se dit à chaque fois
  (« Oui, 42 ! », `correctAnswerParts` de `js/core/GameMode.js`) : l'entendre le fixe, comme
  après une erreur. Un bravo le suit (« Super ! ») toutes les trois bonnes réponses de suite
  (`praiseEvery`, `GameMode.praiseDue`) ; dit à chacune, il lassait. Deux clips, pour que
  les bravos restent indépendants des nombres : un bravo ajouté ne demande qu'un clip par
  voix. Vrai/Faux et divisibilité n'ont pas de nombre à dire : le bip seul hors palier, le
  bravo seul au palier. Le Défi garde le bravo seul, toutes les cinq bonnes réponses de
  suite.
- **Voix allumée, voix coupée** : le bouton de la voix dit « Voix activée » quand on l'allume
  et « Voix désactivée » juste avant qu'elle se taise (`voice_enabled`, `voice_disabled`,
  `_turnVoiceOn` et `_turnVoiceOff` de `js/components/topBar.js`). La dernière phrase part
  avant que le choix soit enregistré ; une fois enregistré, plus rien d'autre ne se dit. Le
  moteur n'est prévenu (`voice:preference-changed`) qu'à la fin de la phrase : prévenu tout de
  suite, il se débranche et la couperait. Son coupé, la voix se tait sans rien dire, et son
  bouton l'écrit : « Voix : coupée avec le son ».
- **Son, bruitages, voix** : trois réglages. « Son » coupe tout (touche de la barre, curseur
  du volume). « Bruitages » (bips et sons des jeux, `AudioManager.setEffectsEnabled`, réglage
  `soundEffectsEnabled`) et « Voix » se règlent à part, l'un sans l'autre, et tous deux
  suivent le son. Toucher l'un d'eux pendant que le son est coupé rend le son, sans changer
  son réglage. Bruitages ou voix coupés par le joueur : la touche « Son » de la barre porte
  une pastille et son nom dit les trois états (`applyQuickMuteState`).
- **Erreur** : un seul signal sonore. Au Quiz, au Défi et en Aventure, la voix dit l'erreur
  (« Raté ! La bonne réponse est 56. ») ; quand elle ne la dira pas (voix coupée ou
  indisponible, `willSpeak` de `js/speech.js`), le son doux d'erreur joue à sa place
  (`GameMode.playErrorSoundUnlessSpoken`). Jamais les deux à la suite.
- **Appli Android** : la page de l'appli n'a pas `speechSynthesis`. Quand l'appli annonce son
  module `LeapMultixSpeech`, le moteur de synthèse confie la phrase à la synthèse vocale du
  téléphone (`appSpeech` de `js/speech.js`) : c'est la « voix de l'appareil » de l'appli, pour
  le joueur qui décoche « Voix enregistrée » comme pour une appli construite sans elle.
- **Phrase en plusieurs parties** : `speak([partie, partie])` les dit l'une après l'autre
  dans l'emplacement actif, comme une seule phrase. La couper coupe ce qui reste, la question
  en file part après la dernière partie, chaque partie a sa fin bornée, et une partie qui ne
  peut pas se dire est sautée.
- **Fin bornée** : au-delà d'une durée estimée d'après le texte (large : 3 s plus 200 ms
  par caractère, pour ne jamais couper une voix lente), la phrase est tenue pour finie et
  la file avance. Un son bloqué ne retient rien.
- **Arrêts** (`cancelSpeech()`) : réponse de l'enfant, « Continuer », « Passer » sur la
  vidéo d'accueil, sortie de mode, navigation, écran de fin d'arcade, changement de langue,
  voix ou son coupés, onglet caché. Un mode n'annonce qu'après la navigation, qui arrête
  l'ancien mode.
- **Message d'accueil** : à l'ouverture de sa vidéo (profil créé, « Revoir ma vidéo »), la
  mascotte dit le message affiché (`character_intro_<avatar>`) ; une vidéo finie le laisse
  terminer.
- **iPhone** : le premier geste (`click`, `touchend` ou `keydown`, jamais `pointerdown`)
  amorce la synthèse par un énoncé vide et muet ; un échec réarme le geste suivant.
- **Bip de bonne réponse** rogné à 0,25 s (le son utile durait 0,196 s sur 2 s) ; le
  « Bravo » part 0,2 s après lui, jamais par-dessus.
- **Contrat de moteur**, pour la voix enregistrée : `setSpeechEngine(moteur)` branche un
  moteur `{ start(texte, { lang, token, volume, onStarted, onEnded, onFailed,
setDeadline }) → { stop(), setVolume?() }, isAvailable?(), unlock?() }` ; la synthèse
  du navigateur (`getSynthesisEngine()`) reste le moteur par défaut et le repli. Détail en
  tête de `js/speech.js`.

## En place : le lecteur de clips

`js/voice-clips.js`, branché sur la file par `setSpeechEngine`.

- **Adresse de base** : balise `<meta name="leapmultix-voice-base">`, vide dans le dépôt ;
  `deploy.sh` y écrit `/voice/` (variable de dépôt `VOICE_BASE`, exigée par le job de
  déploiement), seule valeur acceptée. Sans elle (forks, développement), aucune requête.
  En local, `?voix=local` lit `/voice/` du serveur de développement.
- **Voix de l'appareil** : balise `<meta name="leapmultix-device-voice">`, vide sur le site, où
  la voix de l'appareil reste coupée tant que le joueur ne l'allume pas. « on », écrit par la
  construction de l'appli F-Droid, l'allume d'office dans les langues sans voix enregistrée.
- **Index** `/voice/index.json` (`js/core/voice-index.js`) : langue, voix, version,
  audience (`test` ou `all`), `defaultOn`. Deux champs facultatifs :
  - `provider`, le service qui a créé la voix, que nomme la mention des réglages ;
  - `alternatives`, les autres voix de la langue (au plus 4), chacune avec sa voix, sa
    version, son audience et son service.

  Un jeu d'avant la v30 ignore ces champs et lit la voix par défaut, toujours en tête de
  l'entrée. Lu sans cache, l'index garde sa dernière copie pour le hors ligne. `?voix=test`
  marque le navigateur comme testeur, `?voix=off` retire les marques.

- **Activation** (`js/core/voice-activation.js`) : la voix est disponible si la langue est
  dans l'index, ouverte à ce navigateur et que le format de ses clips est lisible ; la parole est active
  selon le choix du joueur (bouton de la barre du haut), sinon selon `defaultOn` ; le moteur
  est la voix enregistrée sauf si la case « Voix enregistrée » est décochée (la parole
  continue alors avec la voix de l'appareil).
- **Voix entendue** : celle que le joueur a choisie dans le menu « Voix », parmi celles de la
  langue ouvertes à ce navigateur ; sinon la voix par défaut. Un choix retiré de l'index
  revient à la voix par défaut. Chaque voix garde le `defaultOn` de sa langue.
- **Lecture** : un seul `<audio>`, partagé et déverrouillé au premier geste par un silence
  MP3 inclus dans le code (la CSP refuse `data:`) ; clip téléchargé par `fetch()` puis joué
  depuis une URL `blob:`, libérée à la fin. Fin bornée à la durée du clip plus 1 s.
- **Repli sur la voix de l'appareil**, phrase par phrase : clip absent (403/404, retenu pour
  la session), réponse qui n'est pas un MP3, réseau coupé, lecture refusée, erreur, ou clip
  pas démarré en 1,5 s (le téléchargement continue alors pour le cache ; pas de repli au délai
  sur un appareil sans voix de la langue, qui attend le clip). Plausible compte
  une fois par session chaque cause (`Voice fallback`).
- **Préchargement** : les annonces de mode et les « Bravo » dès que la voix est branchée ;
  pendant chaque question, la phrase de son erreur (« Raté ! La bonne réponse est 56. ») et,
  dans le Quiz et l'Aventure, les parties de sa bonne réponse (« Oui, 56 ! » et, quand elle
  ferait un palier de la série, le bravo tiré pour cette question), une fois le clip de la
  question parti pour ne pas lui prendre la bande passante. Dites à la réponse, elles
  sortent du cache.
- **Première visite** (ni copie de l'index ni choix du joueur) : la décision « parole
  active ? » attend l'index, au plus 1,5 s. Les phrases demandées entre-temps attendent avec
  elle (les trois dernières), et le bouton de voix de la barre du haut reste masqué, à sa
  place, jusqu'à la décision. Au-delà, le jeu décide sans l'index (voix coupée) et se reprend
  à son arrivée.
- **iPhone** : `navigator.audioSession.type = 'playback'`. La voix enregistrée suit la
  règle des bruitages : c'est le bouton muet du jeu qui fait foi.
- **Service worker** (`sw.js`) : clips en cache d'abord dans `leapmultix-voice` (épargné
  par les changements de version), gardés seulement s'ils sont un vrai MP3 du site (un clip
  en Opus de l'appli est transmis sans être gardé : il est déjà dans l'appli) ; index
  en réseau d'abord ; chaque nouvel index purge les clips des versions qu'il n'annonce plus,
  ni comme voix par défaut ni parmi les autres voix ; plafond d'environ 2 000 clips.
- **Réglage** : case « Voix enregistrée » dans Accessibilité et contrôles, visible là où la
  voix est disponible.
- **Menu « Voix »**, sous la case, là où la langue propose plusieurs voix : chaque voix y porte
  son service (« Sulafat (Google) », « Jane (Mistral AI) »). Le choix est gardé par langue
  (`recordedVoiceChoice`) ; le menu est grisé quand la case est décochée.
- **Mention « voix de synthèse »**, dans la langue du jeu : elle nomme le service de la voix
  entendue (`recorded_voice_hint_<provider>` : ElevenLabs, Google Cloud Text-to-Speech ou
  Mistral AI), d'après le `provider` de l'index. Sans lui (index d'avant la v30),
  `recorded_voice_hint` nomme le service de la voix par défaut de la langue.
  - Elle doit être en ligne **avant** l'entrée de la langue dans l'index, puisque la case
    s'affiche dès que la langue y entre.
  - La page parents et le README présentent aussi les voix.
- **Plausible** : l'événement `Voice fallback` compte chaque cause de repli, une fois par
  session, par langue et par voix (`{ cause, lang, voice }`).

## En place : l'infra

Dépôt `leapmultix-infra` (GitLab), fichier `voices.tf` :

- bucket privé `leapmultix-voices` (propriétaire imposé, accès public bloqué, versionné,
  chiffré, TLS seulement), lu par la distribution du site (OAC) sous `voice/` seulement,
  sans `s3:ListBucket` : une clé absente répond 403 ;
- deux comportements en tête : `/voice/index.json` jamais en cache à la périphérie
  (coupe-circuit immédiat), `/voice/*` au cache de l'objet (un an, immuable) ; politiques de
  cache gérées par AWS (quota de politiques personnalisées atteint) et politique d'en-têtes
  qui laisse `Cache-Control` à l'objet ;
- fonction `voice_guard` : `/voice/*` n'est servi qu'aux `fetch()` du jeu
  (`Sec-Fetch-Site: same-origin`), un frein à l'aspiration des voix, pas une protection
  absolue ; un navigateur sans cet en-tête (iOS avant 16.4) garde la voix de l'appareil ;
- `media-src 'self' blob:` dans les trois CSP.

## Génération des clips

Tout est scripté (`scripts/voice/`) et tourne sur le poste du propriétaire, jamais dans la
CI publique : les clés des fournisseurs et le dépôt privé des voix n'en sortent pas.

**Dépôt privé des voix** (GitHub privé `jls42/leapmultix-voices` ; sur le poste, là où le dit la
variable `LEAPMULTIX_VOICES`, sinon dans `../leapmultix-voices`) :

- `clips/<langue>/<version>/<empreinte>.mp3` : les clips traités, ceux que le jeu lit ;
- `opus/<langue>/<version>/<empreinte>.ogg` et `opus/<langue>/<version>.json` : les mêmes
  clips en Opus pour l'appli Android, refaits sans appel payant par
  `node scripts/voice/opus.mjs --out <dépôt des voix>` depuis les bruts (même chaîne que
  le MP3, seul l'encodeur change ; depuis le MP3 quand le brut n'existe plus). `--check`
  contrôle le dossier, `--site <www>` pose les Opus dans un site embarqué, `--lang fr
--version marie-v1-3` vise une autre voix de la langue (`alternatives.json`) ;
- `manifests/<langue>/<version>.json` : pour chaque clip, la phrase, le texte dit, la
  durée, l'empreinte sha256, l'identifiant de requête et le coût en crédits (quand le
  fournisseur le dit). À côté :
  - `<version>.runs.jsonl` garde le bilan de chaque exécution ;
  - `<version>.billed.jsonl` inscrit chaque réponse payée dès sa réception, ce qui fait le
    total du plafond cumulé ;
- `raw/` : sorties brutes du fournisseur, gardées en local (hors git) pour retraiter sans
  payer ;
- `ecoute/` (hors git) : pages d'écoute, et dans `avant/` le dernier clip remplacé de chaque
  empreinte (`--redo`, texte dit changé), pour la comparaison avant/après.
- `bancs/<id>/` (hors git) : les bancs d'écoute (ci-dessous), avec leurs bruts payés et
  leur registre.

**Dépôt public des voix libres** (`../leapmultix-voix-libres`, GitHub public
`jls42/leapmultix-voix-libres`, AGPL-3.0-or-later) : les MP3 des voix dont le fournisseur permet
la publication, Google (Sulafat) et Mistral (Marie, Jane). Jamais ElevenLabs (Lucie, bruitages).
Après la mise en ligne d'une voix nouvelle ou d'une nouvelle version, depuis ce dépôt :

```bash
python3 outils/preparer.py --verifier          # code 1 si une voix publiable du jeu y manque
python3 outils/preparer.py --release vX.Y.Z    # archives, index, catalogue et README
```

Le script lit `voices.json` et `alternatives.json` ; un fournisseur inconnu l'arrête : lire
d'abord ses conditions d'utilisation. La PR et la release attendent l'accord du propriétaire.

**Voix** : `scripts/voice/voices.json` fixe, par langue, le fournisseur, la voix, le
modèle, les réglages et l'encodage, sous une version (`lucie-v4-2` en français,
`sulafat-v1-1` en anglais et en espagnol). `scripts/voice/alternatives.json` fait de même
pour les autres voix de chaque langue (`jane-v1-1`, Jane, en anglais ; `marie-v1-3`, Marie, et
`sulafat-v1-4`, Sulafat, en français). Les versions du français ont changé le 27/09/2026 pour
l'élision de « de » (`lucie-v3-2` → `v3-3`, `marie-v1-1` → `v1-2`, `sulafat-v1-2` → `v1-3`) : un
clip publié ne se réécrit pas. Le français est passé à Eleven v4 le 6/12/2026 (`lucie-v3-3` →
`lucie-v4-1`). Le 22/12/2026, les trois voix ont changé de version (`lucie-v4-2`, `marie-v1-3`,
`sulafat-v1-4`) : 41 clips où Whisper n'entendait pas le calcul (« 20 mois 6 » pour « 20 moins
6 ») ont été refaits (2, 14 et 25), les autres repris à l'identique.

- Changer un réglage impose une nouvelle version : le générateur refuse de mélanger deux
  réglages sous une même version.
- **Autres voix** : une phrase changée demande un clip à chaque voix de la langue.
  `voice:generate`, `voice:review`, `voice:check`, `voice:listen`, `voice:check-online` et
  `voice:publish -- clips|local` visent l'une d'elles avec `--version <version>`.
  `voice:review` range alors ses fichiers de travail sous la version
  (`transcripts-en-jane-v1-1.jsonl`) : une transcription ne vaut que pour les clips d'une voix.
- **Fournisseurs** (`scripts/voice/providers/`) : `elevenlabs.mjs`, `google.mjs` et
  `mistral.mjs`.
  - Ils ont la même interface et partagent `common.mjs` : erreurs classées, lecture des
    corps d'erreur, contrôle du MP3 ou du WAV.
  - Google livre un WAV sans perte (LINEAR16) : son MP3 n'est qu'à 32 kb/s. Le brut garde
    l'extension de son format (`.wav`).
  - Un autre moteur s'ajoute sans toucher au corpus, au texte dit ni au traitement.
  - Chaque fournisseur a sa clé : `ELEVENLABS_API_KEY`, `GOOGLE_TTS_API_KEY` ou
    `MISTRAL_API_KEY`, lue dans un fichier `.env` hors dépôt. Chez Google, une clé classique
    (`AIza…`) restreinte à Cloud Text-to-Speech : ce service refuse les clés liées à un
    compte de service (`AQ.…`).
  - Ces clés ne servent qu'aux appels des fournisseurs : Whisper, ffmpeg et ffprobe
    reçoivent un environnement réduit (`scripts/voice/child-env.mjs`), sans clé ni
    identifiant, GPU compris (`CUDA_*`, `LD_LIBRARY_PATH`, cache `HF_*` des modèles).

**Choisir une voix : le banc d'écoute** (`npm run voice:bench`, skill `comparing-voices`).
Avant de générer toute une langue avec une nouvelle voix, quelques voix candidates disent
22 phrases du vrai corpus, à côté des voix déjà dans le jeu, sur une page que le propriétaire
écoute sur son téléphone.

- **Le banc** se décrit dans `scripts/voice/benches/<id>.json`, versionné :
  - `id`, `lang`, `name` (titre de la page), `title`, et en option `intro`, `question`,
    `none`, `note`, `size` (22 par défaut), `include` (phrases imposées) ;
  - `voices`, dans l'ordre de la page. Une voix avec `provider` est **candidate** : ses
    réglages s'écrivent comme dans `voices.json` (`voiceId`, `model`, `languageCode`,
    `sourceFormat`, `settings`), et l'encodage est celui de la langue. Une voix avec
    `version` est une **référence** : ses clips publiés sont lus dans le dépôt privé ;
  - `questions` : d'autres choix à poser, par exemple la place de la voix dans le jeu.
- **Phrases** : les pièges de la langue d'abord (deux accords « une fois 7 », un « 11 » en
  question, un nombre à trois chiffres, le plus long énoncé), puis chaque famille du corpus
  à tour de rôle, et dans chaque famille ×, ÷, + et −. Le tirage prend le milieu de tranches
  égales : il ne dépend que du corpus et ne revient pas sans cesse à « 1 fois 1 ».
- **Commande** : `npm run voice:bench -- --config <banc.json> --dry-run` montre les phrases et
  les caractères à payer. Ensuite, avec l'accord du propriétaire :
  `node --env-file=<fichier .env hors dépôt> scripts/voice/bench.mjs --config <banc.json> --max-total-chars <plafond>`.
  - Le plafond vaut pour tout le banc, relances comprises (registre `billed.jsonl`) ; s'il
    ne couvre pas tout ce qui reste à payer, rien n'est appelé (code 3).
  - Un brut payé n'est jamais racheté ; un clip perdu se refait depuis son brut, et des
    réglages changés rachètent les phrases.
  - Whisper transcrit toutes les voix en un passage.
  - `--list-voices google --language-code fr-FR` donne les voix Google d'une langue (appel
    gratuit).
- **Sortie** : `<dépôt des voix>/bancs/<id>/`, avec `index.html` (page à publier en artifact),
  `files.json` (clips à joindre, 250 au plus par envoi) et `clips/<voix>/`. La page donne,
  pour chaque voix, son débit en secondes par caractère dit et les doutes de Whisper.
  Le choix du propriétaire va dans le stockage partagé de l'artifact (document
  `choix/<id>`), que Claude relit ; hors artifact, il reste dans le navigateur.

1. **Portes** : crédits ou solde suffisants, licence confirmée, et un plafond de caractères
   accordé par le propriétaire.
2. **Estimation** : `npm run voice:generate -- --lang <langue> --dry-run` donne les phrases
   restantes, leurs caractères et ce qui a déjà été payé pour la version (`billedChars`).
   - **ElevenLabs** : Eleven v4 décompte environ 0,44 crédit par caractère (mesuré le 6/12/2026). Le coût vient de
     l'en-tête `character-cost` de chaque réponse et il est noté au manifeste.
   - **Google** : 30 $ le million de caractères, le premier million de chaque mois offert.
     L'API ne dit ni le coût d'un appel ni la consommation du mois.
   - **Mistral** : 16 $ le million de caractères. L'API ne dit ni le coût d'un appel ni le
     solde.
3. **Génération** :
   `node --env-file=<fichier .env hors dépôt> scripts/voice/generate.mjs --lang <langue> --max-total-chars <plafond>`,
   plus `--reserve 5000` chez ElevenLabs.
   - **Plafond cumulé** (`--max-total-chars`) :
     - il vaut pour toute la version, relances et refaits compris ;
     - il se compte sur le registre `billed.jsonl`, qui résiste à un arrêt brutal ;
     - avec Google et Mistral, sans solde lisible, il est obligatoire ;
     - atteint, il arrête l'exécution dès son départ.
   - **Modération de Mistral** : un texte refusé (403) ne fait échouer que sa phrase, et la
     génération continue. Le propriétaire choisit alors un texte dit de même sens
     (`SAID_OVERRIDES`), ou la voix de l'appareil pour cette phrase (`--allow-missing` à la
     publication).
   - Ordre : annonces, bravos, phrases fixes, messages d'accueil, erreurs, questions,
     questions à trou, vrai/faux, Découverte, énoncés (les plus longs, en dernier) ; × puis
     ÷, + et −.
   - **Idempotent** : relancer la même commande ne génère que ce qui manque ; un brut déjà
     payé est retraité sans nouvel appel.
   - **Aucun fichier à moitié** : chaque fichier s'écrit en `.part`, puis est renommé une
     fois complet et vérifié (ffprobe) ; les restes d'une exécution interrompue (crédits
     épuisés, Ctrl+C, plantage) sont supprimés au démarrage suivant.
   - **Crédits ou solde épuisés** : arrêt propre (code de sortie 3). Reprendre plus tard avec
     la même commande, au besoin avec la clé d'un autre compte.
     - ElevenLabs : une voix de bibliothèque garde son identifiant. Si l'outil la dit
       inaccessible, l'ajouter à ce compte depuis la bibliothèque de voix.
     - Google et Mistral : une voix prête est commune à tous les comptes.
   - **Texte dit** (`said-text.mjs`) : les nombres en 1 s'accordent avec le nom qui suit
     (« Combien font une fois 7 ? », « vingt et une pommes », en espagnol « una caja »,
     « veintiún niños ») ; la phrase de `speak()` reste la clé du clip. Une phrase mal dite
     essai après essai reçoit un texte imposé (`SAID_OVERRIDES`) : « 108 divisé par 12 égale
     9 » se dit « Cent huit divisé par douze égale neuf » (trois essais en chiffres, trois
     débuts mal dits). En anglais, le texte dit est la phrase elle-même. Ce texte imposé vaut
     pour toutes les voix de la langue ; une voix peut en avoir un pour elle seule
     (`saidOverrides` dans son entrée), sans toucher aux clips des autres voix. En français,
     « de » s'élide devant « une » et devant le « 1 » d'un nom masculin : « 9 boîtes d'une
     pomme », « 10 groupes d'un enfant » (30 phrases, corrigées le 27/09/2026 dans les trois
     voix, qui disaient « de une pomme »). Un mot qu'une
     voix dit mal partout s'écrit autrement pour elle seule (`saidWords`, mot entier, casse
     comprise) : Sulafat dit « pluss » quand on lui écrit « plusse ».
   - **Traitement** (`audio-process.mjs`) : silences de début et de fin coupés, −20 LUFS,
     pic −1 dBFS, 0,15 s de silence gardé avant la phrase, MP3 mono 64 kb/s ; un clip muet est
     refusé. Un clic isolé par un long silence part avec lui. Changer l'encodage demande une
     nouvelle version, reconstruite depuis les bruts sans appel
     (`generate.mjs --lang fr --limit 0 --raw-from <ancienne version>`).
4. **Contrôles** :
   - **`npm run voice:review -- --lang <langue>`** enchaîne les trois étapes ci-dessous en une
     commande :
     1. Whisper, sur les clips nouveaux ou changés ;
     2. le contrôle de `voice:check`, avec `a-reecouter-<langue>.txt` ;
     3. la page d'écoute.

     Avec `--compare ecartes.txt`, elle construit la page avant/après.

     **Seconde écoute** (arabe, hindi, coréen, japonais : `secondListenings` de
     `scripts/voice/transcript-compare.mjs`) : entre les étapes 1 et 2, les clips que Whisper
     signale sont réécoutés deux fois, le son entre deux silences de 0,6 s (Whisper avale
     parfois le premier mot d'un clip qui démarre net), puis de même avec le vocabulaire de la
     langue (mots de calcul et nombres, jamais la phrase attendue : il fixe l'écriture, « 빼기 »
     plutôt que « 백이 »). Un clip que l'une de ces écoutes entend juste est confirmé et quitte
     la liste ; le résumé dit combien. Ces écoutes s'ajoutent au fichier de transcriptions
     (lignes `"listen"`) sans remplacer la première, qui seule dit qu'un clip est transcrit.
     Dans une langue sans seconde écoute, rien ne change.

     **Seconde écoute par un autre modèle (Cohere)**, facultative :
     `npm run voice:review -- --lang it --cohere .venv-cohere/bin/python`. Après les secondes
     écoutes de Whisper, les clips encore signalés sont donnés à Cohere Transcribe 2
     (`scripts/voice/cohere_transcribe.py`, poids ouverts, en local), un modèle de
     transcription « à mots » comme Whisper, mais d'une autre famille ; le contrôle est refait,
     et le résumé dit combien d'alertes il lève et combien les deux modèles signalent.
     - **Ce qu'elle entend juste** : les erreurs propres à Whisper. Mesuré le 8/12/2026 sur
       les clips que Whisper signalait : 5 sur 8 en italien (levés), 109 sur 141 en coréen
       (avis seulement, voir plus bas), 35 sur 64 en japonais. Ce que les deux modèles
       signalent est une vraie ambiguïté, à écouter.
     - **Ce qu'elle ne voit pas** : une voyelle déformée ou un nombre dit dans une autre
       langue. Elle écrit « ventitré » pour un « vonti », « 11 » pour un « eleven » dit en
       japonais, comme Whisper. Mesuré le 8/12/2026 sur 32 prises italiennes à la faute
       connue (« vonti », « vanti » pour « venti », jugées par le modèle littéral) : sa
       transcription passe le contrôle pour 27, elle n'en signale que 5. **Elle confirme un
       clip signalé par Whisper, elle ne remplace pas la lecture littérale**, qui passe sur
       tous les clips.
     - **Où elle confirme, où elle donne un avis** : elle ne retire un clip de la liste à
       réécouter que dans une langue où la lecture littérale est jugée (une entrée de
       `literal-models.json` sans `measureOnly` : japonais, allemand, italien), parce que
       là cette lecture rattrape ce qu'elle laisse passer. Dans les autres langues qu'elle
       transcrit (coréen, arabe, anglais, espagnol, français, portugais…), elle donne un
       avis : le résumé dit « N clips entendus justes par Cohere, laissés à l'écoute : pas
       de lecture littérale jugée dans cette langue », ces clips restent dans
       `a-reecouter-<langue>.txt`, après ceux qu'aucune écoute n'entend justes, et la page
       d'écoute les marque « entendu juste par Cohere : avis seulement ». La règle vit dans
       le contrôle lui-même (`check.mjs`) : `voice:check` et `voice:listen` lisent les
       mêmes transcriptions de la même façon.
     - **Langues** : ar, de, el, en, es, fr, it, ja, ko, nl, pl, pt, vi, zh. Ailleurs (hindi,
       suédois, roumain), une ligne le dit et rien n'est lancé.
     - **Installation, provisoire** : le modèle n'existe encore que dans la branche `main`
       de transformers. `scripts/voice/requirements-cohere.in` la prend à un commit précis,
       sans fichier à empreintes tant que c'est une source git (à remplacer par la version
       publiée dès sa sortie) : `python3 -m venv .venv-cohere`, puis
       `.venv-cohere/bin/pip install -r scripts/voice/requirements-cohere.in` (5,5 Go ; le
       modèle pèse 4 Go). Le modèle se charge à un commit fixé, sans code distant, hors ligne
       dès qu'il est en cache ; le script pose lui-même `USE_HUB_KERNELS=NO`, sans quoi la
       bibliothèque télécharge des noyaux compilés au chargement.

   - `npm run voice:check -- --lang fr --probe` : chaque phrase a son clip, manifeste et
     fichiers concordent, chaque MP3 est valide et n'a pas bougé depuis sa génération.
   - **Whisper, en local** (modèle `large-v3-turbo`, GPU si présent) :
     `.venv-whisper/bin/python scripts/voice/whisper_transcribe.py --manifest <dépôt>/manifests/fr/<version>.json --clips <dépôt>/clips/fr/<version> --lang fr --out transcripts-fr.jsonl`
     (installation dans l'en-tête du script), puis
     `npm run voice:check -- --lang fr --transcripts transcripts-fr.jsonl --flagged a-reecouter.txt` :
     nombres entendus différents de la phrase, phrase trop différente ou durée anormale.
   - **Ce qui est signalé** :
     - un nombre entendu différent, en trop ou en moins ;
     - un signe entendu pour un autre, ou pas entendu (« 20 mois 6 » pour « 20 moins 6 »), dans
       chaque langue de la voix, même quand les nombres sont justes ;
     - une phrase éloignée : en français, sous 0,5 de ressemblance, à cause des homophones de
       Whisper ; en anglais et en espagnol, sous 0,85 ou plus d'un mot en trop,
       réglé sur les 7 437 clips de Jane (attaques de mot ratées, charabia inventé) ;
     - une durée au-delà du double du débit médian de la voix, ou en deçà du tiers. Une borne
       fixe (0,2 s par caractère, calée sur Lucie) signalait 404 clips sains de Jane.

     Les écritures de Whisper sans défaut de voix (« watt », « 18-4 », « 8 x 10 ») sont
     ramenées aux mots de la phrase avant la comparaison.

   - **Lecture littérale**, le second instrument, à côté de Whisper :
     `node scripts/voice/literal.mjs --lang ja` (langues de `scripts/voice/literal-models.json`).
     - **Pourquoi** : Whisper comprend le sens et écrit le bon mot, même mal dit (« 11 » pour un
       « イレブン », « 36 » pour « trente-si »). Un modèle wav2vec2 CTC n'a pas de dictionnaire : il
       écrit lettre à lettre ce qui est prononcé (« いれぶん », « nein plas nein » pour « Neun plus
       neun? »). Le juge (`scripts/voice/literal-compare.mjs`) compare cette écriture au texte
       dit du clip, mis dans les lettres de la langue (nombres par le module de nombres, kanji
       et katakana en hiragana, hangeul en sons).
     - **Quand** : après `voice:review`, avant de publier une langue qui a son modèle ; puis
       après chaque tour de refaits, avec `--keys a-refaire-<langue>.txt` : la liste est lue
       avant d'être récrite, et le même fichier ne garde que les clips encore douteux (il
       reste tel quel si le modèle échoue). Aucun appel payant, aucun clip modifié. Le modèle ne relit que les clips nouveaux ou changés (fichier de travail
       `literal-<langue>.jsonl`, avec le sha256 du clip, le commit du modèle et le silence de
       la lecture) ; `--skip-transcription` rejuge sans relire.
     - **Deux lectures par clip** : tel quel, puis entre deux silences de 0,5 s. Un clip
       démarre net, et le modèle écrit alors de travers sa première syllabe (« み » pour
       « に », « ぎっかける » pour « いっかける ») ; entre deux silences il l'écrit juste, mais
       allonge la dernière (« はちい » pour « はち »). Sur les 9 485 clips japonais, la lecture
       sans silence sort 29 clips, l'autre 27, pas les mêmes : 14 sortent des deux. Comme pour
       la seconde écoute de Whisper, un clip qu'une des lectures écrit juste est confirmé.
     - **Installation** (une fois) : `python3 -m venv .venv-literal`, puis
       `.venv-literal/bin/pip install --require-hashes --only-binary :all: -r scripts/voice/requirements-literal.txt`
       (5,4 Go installés, torch et ses bibliothèques CUDA) ; chaque modèle pèse 1,2 Go. Sur une
       carte NVIDIA, 6 à 8 minutes par lecture pour 9 485 clips. Le décodage passe par ffmpeg.
     - **Lire la sortie** : la répartition des écarts (distance d'édition / longueur du texte
       attendu, pour la lecture la plus proche ; chaque tranche comprend sa borne haute, comme
       le seuil), puis les clips douteux, du plus éloigné au moins éloigné, chacun avec sa
       phrase, son texte dit, ce que le modèle a écrit (« ou bien » : l'autre lecture, quand
       elle diffère) et sa raison ; leurs empreintes vont dans `a-refaire-<langue>.txt`, que
       lit `generate.mjs --redo` (payant : avec accord).
       Quatre raisons :
       - « écart au-delà du seuil » de la langue (ja 0,20 ; ko 0,50 ; de 0,12 ; it 0,10) ;
       - un mot confondu, quel que soit l'écart : « nein » entendu pour « neun », « bis » pour
         « plus », « vonti » ou « vanti » pour « venti » ;
       - « N plus proche de ce qui est entendu que M » : le texte dit de la phrase avec un
         nombre décalé de un ressemble plus à l'écriture du modèle que le texte attendu. Dans
         une phrase longue, un nombre faux pèse trop peu pour passer le seuil ;
       - « illisible par le juge » : un kanji absent de sa table de lectures, un chiffre resté.
         Le juge le dit toujours, il ne le laisse jamais gonfler l'écart en silence.
     - **Un clip signalé n'est pas un clip faux**, et l'inverse non plus : c'est une écriture
       de machine. Elle se lit à côté de celle de Whisper, puis le clip s'écoute ou se refait.
     - **Bruits connus des modèles**, retirés des deux côtés avant de compter (chacun est
       commenté dans le juge avec sa mesure) : allemand « minos », « plos » pour « minus »,
       « plus » ; italien « tra i più » pour « tre più » en tête de phrase ; japonais « ある »
       pour « わる » et l'inverse, « は » écrit « わ », voyelles longues et petits kana, forme
       contractée devant « かける » (« いっかける », « ろっかける ») ; coréen
       comparé par les sons (« 백이 » vaut « 빼기 », « 다븐 » vaut « 답은 »). Une fin en lettre
       répétée (« eee », « ひひひひ ») n'est pas un son du clip : le modèle l'invente sur le
       remplissage d'un lot, que le script coupe ; la règle qui la retire reste par sûreté.
     - **Mesures du 8/12/2026** (voix en ligne, deux lectures) :
       - allemand (9 942 clips, seuil 0,12) : aucun clip douteux ; 2 sortaient de la lecture
         sans silence seule, aucun de l'autre ; 9 021 clips à écart nul ;
       - italien (9 485 clips, seuil 0,10) : aucun clip douteux ; 1 sortait de la lecture
         sans silence seule ; 8 740 à écart nul. Les trois clips que Whisper et Cohere
         signalaient ensemble (« 1.800 » pour « 1008 », « 1.500 » pour « 1005 », « Se » pour
         « 6 ») sont écrits justes par le modèle littéral (« milleotto », « millecinque »,
         « sei ») : les modèles à mots se trompaient, pas la voix ;
       - japonais : 14 clips douteux (13 au-delà de 0,20, 1 par le nombre voisin), tous
         entendus justes par Whisper. Une écoute à l'aveugle par un autre modèle à mots en a
         reçu 13 et en entend 12 justes : bruit probable du modèle, ils restent en ligne.
         Deux restent à écouter : `byydd8jrn1` (« 1 かける 5 は 6 », où cette écoute entend
         elle aussi « いっかける ») et `11p6lvoktw0` (le second « 11本 » écrit « じゅっぽん »,
         sorti par le nombre voisin, jamais soumis à cette écoute). Le modèle écrit une forme
         contractée pour « 1 かける » (« いっかける » : 79 clips sur 79 sans silence, 75 entre
         deux silences) et pour « 6 かける » (« ろっかける » : 46 puis 41 sur 80), jamais pour
         « 8 かける » ni « 10 かける » ; les deux écoutes à mots entendent presque toujours
         « いち », « ろく » : c'est un bruit connu, retiré avant de compter ;
       - coréen : **mesure seulement**. L'instrument sépare mal, avec ou sans silence : écart
         médian 0,105, 1 683 clips au-delà de 0,20. Le modèle écrit mal les phrases courtes
         de calcul (« 다섯 » pour « 답은 영 »), que Whisper entend justes. Le seuil est à 0,50
         (22 clips, tous entendus justes par Whisper) et le nombre voisin ne signale qu'à
         trois sons d'écart : plus de la moitié des nombres voisins (« 일 » et « 이 », « 삼 »
         et « 사 ») restent hors de sa portée. La commande affiche la répartition et les clips
         les plus éloignés, mais n'écrit pas `a-refaire-ko.txt` (`measureOnly` dans
         `literal-models.json`) : en coréen, rien ne se refait d'après cet outil, les clips
         se contrôlent par Whisper.
     - **Modèles** : chacun est chargé au commit écrit dans `literal-models.json`, jamais à
       `main`, sans code du dépôt distant. Japonais et coréen se lisent en safetensors
       (exigé : pas de repli silencieux). Les dépôts allemand et italien n'ont que
       `pytorch_model.bin` : il est lu par le chargeur restreint de torch (`weights_only`),
       et la conversion automatique que propose le Hub (un autre commit) est coupée.
     - **Ajouter une langue** : son modèle dans `literal-models.json` (dépôt, commit complet
       lu sur `https://huggingface.co/api/models/<dépôt>`, format des poids) ; sa règle dans
       `LANGUAGES` de `literal-compare.mjs` (lettres, sons, seuil, bruits, mots confondus) ;
       son module de nombres si son texte dit garde des chiffres ; des chaînes réelles dans
       `tests-esm/voice/fixtures/literal-compare.json`. Puis mesurer sur toute la voix : le
       seuil et chaque bruit connu se règlent sur la répartition des écarts, pas d'avance.
   - **Écoute** : `npm run voice:listen -- --lang fr --transcripts transcripts-fr.jsonl`
     écrit une page locale (`ecoute/fr-<version>.html` dans le dépôt des voix) en deux
     parties marquées : « À écouter », les clips signalés ; puis « Pour la forme », un
     échantillon facultatif de 12 clips que rien ne signale (textes imposés ; formes
     féminines, que Whisper ne distingue pas, « un » et « une » s'écrivant « 1 » ; autres
     clips). `--keys <fichier>` limite la page à un lot de clips. Une case « à refaire » par clip ; les cases
     cochées forment la liste à copier dans `ecartes.txt`.
   - **Qui écoute quoi** (décision du propriétaire, 27/09/2026) : un clip que Whisper juge
     juste n'est pas réécouté. Les clips signalés sont d'abord refaits en boucle, sans
     écoute, tant que Whisper doute (deux ou trois tours). Le propriétaire n'écoute ensuite
     que ceux qu'il n'a toujours pas validés : quand Whisper valide tout, on est bon, et
     l'échantillon pour la forme reste facultatif (29/10/2026).
   - **Refaire** : `generate.mjs --lang fr --redo ecartes.txt --max-total-chars <plafond>`
     (seulement les clips écartés à l'écoute, dans le plafond accordé ; l'ancien de chacun
     est mis de côté dans `ecoute/avant/`). Whisper retranscrit ensuite les clips refaits
     (leur sha256 a changé), puis
     `npm run voice:listen -- --lang fr --transcripts transcripts-fr.jsonl --compare ecartes.txt`
     compare l'ancien et le nouveau de chaque clip, avec le verdict de Whisper.

5. **Envoi**, une fois l'infra en place :
   - `npm run voice:publish -- clips --lang fr --bucket <bucket>` : seulement les clips
     absents du bucket, en `audio/mpeg`, cache d'un an immuable. Un clip publié n'est
     jamais réécrit : une correction crée une nouvelle version de la voix.
   - `npm run voice:check-online -- --lang fr` : chaque adresse répond 200 en `audio/mpeg`,
     avec la taille du manifeste. Un index qui annonce encore une autre version est une
     erreur, sauf avec `--allow-other-version` (clips d'une nouvelle version envoyés, index
     pas encore publié).
   - `npm run voice:publish -- index --lang fr --bucket <bucket> --distribution <id> --audience test` :
     la langue entre dans l'index (sans cache), puis invalidation CloudFront. Seulement si
     chaque clip du manifeste est en ligne et identique, et si chaque phrase du corpus a son
     clip : `--allow-missing` accepte des phrases sans clip (voix de l'appareil pour
     elles), jamais un clip en conflit. L'entrée porte le service de la voix (`provider`),
     et garde les autres voix de la langue, sauf celle qui deviendrait la voix par défaut.
     Chaque clip annoncé doit avoir la transcription Whisper de son contenu actuel
     (`npm run voice:review` ; `transcripts-fr.jsonl` du dossier courant, ou `--transcripts`).
     Changer la version de la voix par défaut d'une langue déjà publiée demande
     `--change-version`.
   - **Autre voix** : `npm run voice:publish -- clips --lang en --version jane-v1-1 --bucket <bucket>`,
     puis `npm run voice:check-online -- --lang en --version jane-v1-1 --allow-other-version`,
     puis `npm run voice:publish -- alternative --lang en --version jane-v1-1 --bucket <bucket> --distribution <id> --audience test`.
     La voix rejoint le menu de la langue aux conditions de `index` (clips en ligne et
     identiques, corpus couvert, clips transcrits : `transcripts-en-jane-v1-1.jsonl`) ; la voix
     par défaut et les autres langues ne bougent pas.
     `--remove` la retire.
   - L'index distant n'est réécrit qu'après une lecture sûre : une erreur de lecture, un
     JSON illisible ou un index invalide arrêtent `index` et `remove`. `--force` repart
     alors d'un index vide, **les autres langues sont perdues** : dernier recours. L'écriture
     est conditionnelle (ETag lu) : si une autre publication a changé l'index entre-temps,
     rien n'est écrit, et la commande se relance.
6. **Ouverture par étapes** : testeurs (`?voix=test`), puis la commande `index` avec
   `--audience all` (les joueurs qui avaient allumé la voix), puis avec
   `--audience all --default-on`. Chaque `index` réécrit la voix par défaut de la langue (ses
   autres voix restent) : sans `--audience all`, l'audience revient à `test`. Une autre voix
   s'ouvre de même : `alternative` avec `--audience all`.

**Coupe-circuit** : `npm run voice:publish -- remove --lang fr --bucket <bucket> --distribution <id>` ;
le jeu revient à la voix de l'appareil au prochain chargement en ligne.

**Essai local** : `npm run voice:publish -- local --lang fr --audience all --default-on`
relie le dossier `voice/` du site (ignoré par git) aux clips du dépôt privé ; `npm run serve`,
puis ouvrir `http://localhost:8080/index.html?voix=local` (le serveur ne sert que le site publié
et `voice/`, sur cet ordinateur seulement). Pour le menu « Voix », ajouter ensuite une autre voix à l'index
local : `npm run voice:publish -- local --lang en --version jane-v1-1 --audience all`.

## Licence et mentions

- **Chaque fournisseur a ses conditions**, à confirmer avant toute génération payante :
  - **ElevenLabs** : voix de bibliothèque Lucie, avec un préavis de retrait de 730 jours ;
  - **Google**, conditions de Google Cloud :
    - la sortie appartient au client : « Generated Output is Customer Data. As between
      Customer and Google, Google does not assert any ownership rights in any new
      intellectual property created in the Generated Output » ;
    - les services d'IA générative ne doivent pas servir « as part of » un site destiné aux
      moins de 18 ans. Le jeu n'appelle jamais Google : il sert des fichiers générés une fois.
      Le propriétaire a jugé l'usage permis, en connaissance de cause (26/09/2026) ;
  - **Mistral**, conditions commerciales :
    - §3.1 : la sortie appartient au client ;
    - §3.2 : ne pas présenter la voix comme humaine, d'où la mention « voix de synthèse » ;
    - le préavis de retrait des voix prêtes (30) ne touche pas les clips déjà générés, mais
      une phrase nouvelle ne pourrait plus être dite par Jane après le retrait.
- **La mention « voix de synthèse »** et son fournisseur sont en ligne, dans la langue, avant
  l'ouverture de cette langue au public.
- Les adresses des clips se déduisent du texte public : l'audio peut être téléchargé
  en masse, comme tout son d'un site.
