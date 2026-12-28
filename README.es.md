<details>
<summary>Este documento también está disponible en otros idiomas</summary>

- [English](./README.md)
- [Français](./README.fr.md)
- [Español](./README.es.md)
- [Português](./README.pt.md)
- [Deutsch](./README.de.md)
- [中文](./README.zh.md)
- [हिन्दी](./README.hi.md)
- [العربية](./README.ar.md)
- [Italiano](./README.it.md)
- [Svenska](./README.sv.md)
- [Polski](./README.pl.md)
- [Nederlands](./README.nl.md)
- [Română](./README.ro.md)
- [日本語](./README.ja.md)
- [한국어](./README.ko.md)

</details>

# LeapMultix

![CI](https://img.shields.io/github/actions/workflow/status/jls42/leapmultix/ci.yml?branch=main)
![Licencia: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)

**[☕ Invitar a un chocolate caliente](https://paypal.me/jls)**

[![CodeFactor](https://www.codefactor.io/repository/github/jls42/leapmultix/badge)](https://www.codefactor.io/repository/github/jls42/leapmultix)
[![Insignia de Codacy](https://app.codacy.com/project/badge/Grade/fe7c2fbbea5e484889ac9b435c8d9956)](https://app.codacy.com/gh/jls42/leapmultix/dashboard?utm_source=gh&utm_medium=referral&utm_content=&utm_campaign=Badge_grade)
[![Estado de la puerta de calidad](https://sonarcloud.io/api/project_badges/measure?project=jls42_leapmultix&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=jls42_leapmultix)

[![Índice de fiabilidad](https://sonarcloud.io/api/project_badges/measure?project=jls42_leapmultix&metric=reliability_rating)](https://sonarcloud.io/summary/new_code?id=jls42_leapmultix)
[![Índice de seguridad](https://sonarcloud.io/api/project_badges/measure?project=jls42_leapmultix&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=jls42_leapmultix)
[![Índice de mantenibilidad](https://sonarcloud.io/api/project_badges/measure?project=jls42_leapmultix&metric=sqale_rating)](https://sonarcloud.io/summary/new_code?id=jls42_leapmultix)
[![Deuda técnica](https://sonarcloud.io/api/project_badges/measure?project=jls42_leapmultix&metric=sqale_index)](https://sonarcloud.io/summary/new_code?id=jls42_leapmultix)

[![Errores](https://sonarcloud.io/api/project_badges/measure?project=jls42_leapmultix&metric=bugs)](https://sonarcloud.io/summary/new_code?id=jls42_leapmultix)
[![Vulnerabilidades](https://sonarcloud.io/api/project_badges/measure?project=jls42_leapmultix&metric=vulnerabilities)](https://sonarcloud.io/summary/new_code?id=jls42_leapmultix)
[![Code Smells](https://sonarcloud.io/api/project_badges/measure?project=jls42_leapmultix&metric=code_smells)](https://sonarcloud.io/summary/new_code?id=jls42_leapmultix)
[![Líneas duplicadas (%)](https://sonarcloud.io/api/project_badges/measure?project=jls42_leapmultix&metric=duplicated_lines_density)](https://sonarcloud.io/summary/new_code?id=jls42_leapmultix)
[![Líneas de código](https://sonarcloud.io/api/project_badges/measure?project=jls42_leapmultix&metric=ncloc)](https://sonarcloud.io/summary/new_code?id=jls42_leapmultix)

## Índice

- [Descripción](#descripción)
- [Vista previa](#-vista-previa)
- [Características](#-características)
- [Inicio rápido](#-inicio-rápido)
- [Arquitectura](#-arquitectura)
- [Modos de juego detallados](#-modos-de-juego-detallados)
- [Desarrollo](#-desarrollo)
- [Compatibilidad](#-compatibilidad)
- [Localización](#-localización)
- [Voz grabada](#-voz-grabada)
- [Almacenamiento de datos](#-almacenamiento-de-datos)
- [Informar de un problema](#-informar-de-un-problema)
- [Licencia](#-licencia)

## Descripción

LeapMultix es una aplicación web educativa e interactiva destinada a niños de 6 a 12 años para dominar las 4 operaciones aritméticas: multiplicación (×), suma (+), resta (−) y división (÷). Ofrece **6 modos de juego** y **7 minijuegos de arcade** en una interfaz intuitiva, accesible y multilingüe.

**Compatibilidad con múltiples operaciones:** todos los modos admiten las cuatro operaciones. La elección se realiza en la pantalla de inicio y se mantiene durante todo el recorrido.

**Desarrollado por:** Julien LS (contact@jls42.org)

**URL en línea:** https://leapmultix.jls42.org/

**App para Android:** https://play.google.com/store/apps/details?id=org.jls42.leapmultix

<a href="https://play.google.com/store/apps/details?id=org.jls42.leapmultix"><img alt="Disponible en Google Play" src="https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png" height="80"></a>

## 📸 Vista previa

### Las pantallas

|                                                                                                                                           |                                                                                                                      |
| :---------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------: |
|                               ![Pantalla «¿Quién juega?»: selección del perfil](docs/media/01-accueil.webp)                               |              ![Menú principal: selección de la operación y del modo de juego](docs/media/02-menu.webp)               |
|                                   **¿Quién juega?** — un perfil por niño, con su avatar y su progreso.                                    |                         **El menú** — aquí se elige la operación y después el modo de juego.                         |
|                       ![Modo Descubrimiento: la tabla del 4 representada con puntos](docs/media/03-decouverte.webp)                       |          ![Modo Quiz: respuesta incorrecta en rojo y respuesta correcta en verde](docs/media/04-quiz.webp)           |
|            **Descubrimiento** — cada igualdad se representa mediante puntos, saltos o conteo, junto con el truco de la tabla.             | **Quiz** — la elección del niño permanece visible junto a la respuesta correcta y la explicación detalla el cálculo. |
|                                   ![Modo Desafío: cuenta atrás y racha actual](docs/media/05-defi.webp)                                   |        ![Modo Aventura: mapa de los diez niveles, con los siguientes bloqueados](docs/media/06-aventure.webp)        |
|  **Desafío** — carrera contrarreloj. Cuando se produce un error, el cronómetro se detiene para dar tiempo a leer la respuesta correcta.   |                 **Aventura** — diez niveles que se desbloquean uno tras otro a cambio de estrellas.                  |
|                       ![Modo Crono: una carrera de restas, el cronómetro y el progreso](docs/media/14-chrono.webp)                        |                           ![Menú Arcade: los siete minijuegos](docs/media/07-arcade.webp)                            |
| **Crono** — diez respuestas correctas contrarreloj con la operación elegida; los cálculos fallados se añaden a una lista para repasarlos. |                     **Arcade** — siete minijuegos, con ajuste de dificultad y elección de nave.                      |
|      ![Panel de control: partidas, récords y respuestas de cada modo, desglosados por operación](docs/media/08-tableau-de-bord.webp)      |               ![Personalización: avatares, temas y accesibilidad](docs/media/09-personnalisation.webp)               |
|    **Panel de control** — partidas y récords de cada modo, desglosados por operación; estrellas y tablas de multiplicar para repasar.     |    **Personalización** — avatares desbloqueables con monedas, tema de colores, tamaño del texto y contraste alto.    |

### Los minijuegos arcade

Siete juegos que plantean la misma pregunta —la mostrada sobre la zona de
juego, con el tiempo restante y las vidas—, pero exigen cada vez una acción
diferente.

|                                                                                                                                                                  |                                                                                                                                                                                     |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
|                     ![MultiInvaders: monstruos con números y una nave en la parte inferior de la pantalla](docs/media/10-multiinvaders.webp)                     |                                     ![MultiMiam: un laberinto donde los puntos muestran las posibles respuestas](docs/media/11-multimiam.webp)                                      |
|                  **MultiInvaders** — disparar a las respuestas incorrectas y dejar intacta la correcta: esconde a un amigo que hay que liberar.                  |                                         **MultiMiam** — recorrer el laberinto para atrapar el resultado correcto evitando a los monstruos.                                          |
|                ![MultiMemory: una cuadrícula de cartas, con dos boca arriba que muestran un cálculo y un número](docs/media/12-multimemory.webp)                 |                                           ![MultiSnake: una serpiente y manzanas numeradas en una pradera](docs/media/13-multisnake.webp)                                           |
|                                         **MultiMemory** — recordar qué carta contiene el resultado del cálculo mostrado.                                         |                                                  **MultiSnake** — crecer comiendo los números correctos y evitar todos los demás.                                                   |
|           ![MultiPop: monstruos saliendo de sus agujeros, cada uno con un número en su cartel, y un amigo con un corazón](docs/media/15-multipop.webp)           | ![MultiGoal: una portería con dianas que llevan cada una un número, un monstruo portero delante de ellas, el balón y el zorro en el punto de penalti](docs/media/16-multigoal.webp) |
|                  **MultiPop** — golpear al monstruo que lleva la respuesta correcta antes de que regrese a su agujero, sin tocar a los amigos.                   |                                    **MultiGoal** — chutar a la diana que lleva la respuesta correcta cuando el monstruo portero no está delante.                                    |
| ![MultiTurbo: una carretera de tres carriles vista desde arriba, una puerta por carril con un número, y el coche del héroe abajo](docs/media/17-multiturbo.webp) |                                                                                                                                                                                     |
|        **MultiTurbo** — conducir el coche al carril de la respuesta correcta antes de que lleguen las puertas, y activar el turbo cuando se está seguro.         |                                                                                                                                                                                     |

## ✨ Características

### 🎮 Modos de juego

- **Modo Descubrimiento**: exploración visual e interactiva adaptada a cada operación
- **Modo Quiz**: preguntas de opción múltiple compatibles con las 4 operaciones (×, +, −, ÷) y progreso adaptativo
- **Modo Desafío**: carrera contrarreloj con las 4 operaciones (×, +, −, ÷) y distintos niveles de dificultad
- **Modo Aventura**: progreso narrativo por niveles compatible con las 4 operaciones
- **Modo Crono**: 10 respuestas correctas contra un cronómetro que no se detiene, para superar el mejor tiempo, con las 4 operaciones (×, +, −, ÷)

### 🕹️ Minijuegos Arcade

- **MultiInvaders**: Space Invaders educativo - Destruir las respuestas incorrectas
- **MultiMiam**: Pac-Man matemático - Recoger las respuestas correctas
- **MultiMemory**: juego de memoria - Emparejar operaciones y resultados
- **MultiSnake**: Snake educativo - Crecer comiendo los números correctos
- **MultiPop**: Juego de reflejos - Golpear al monstruo que lleva la respuesta correcta, nunca a un amigo
- **MultiGoal**: Tanda de penaltis - Chutar a la diana de la respuesta correcta cuando el portero no está delante
- **MultiTurbo**: Carrera de tres carriles - Pasar por la puerta de la respuesta correcta, con un turbo para ir más rápido

### ➕ Compatibilidad con múltiples operaciones

LeapMultix ofrece un entrenamiento completo con las 4 operaciones aritméticas en **todos los modos**:

| Modo           | ×   | +   | −   | ÷   |
| -------------- | --- | --- | --- | --- |
| Quiz           | ✅  | ✅  | ✅  | ✅  |
| Desafío        | ✅  | ✅  | ✅  | ✅  |
| Descubrimiento | ✅  | ✅  | ✅  | ✅  |
| Aventura       | ✅  | ✅  | ✅  | ✅  |
| Crono          | ✅  | ✅  | ✅  | ✅  |
| Arcade         | ✅  | ✅  | ✅  | ✅  |

En la pantalla de inicio, el selector de operación permite elegir la multiplicación (×), la suma (+), la resta (−) o la división (÷). El modo de juego que elijas después usa esa operación. El interruptor «Mezclar», justo debajo, permite elegir varias: Quiz, Desafío y Arcade mezclan entonces sus preguntas. El botón «Tablas», arriba en la pantalla o en el menú, permite llegar hasta la tabla del 12.

### 🌍 Características transversales

- **Múltiples usuarios**: un perfil por niño, con su progreso; en un equipo de clase, nombres ordenados, filtro a partir de 10 jugadores, papelera durante 30 días y copia de seguridad de los jugadores en un archivo
- **Multilingüe**: francés, inglés, español, portugués, alemán, italiano, hindi, árabe, japonés y coreano; el idioma se elige con el botón «Idioma» del menú
- **Personalización**: avatares (el primero se puede elegir y los demás se desbloquean con las monedas obtenidas al jugar, 50 monedas cada uno), temas de color y fondos
- **Accesibilidad**: navegación completa mediante teclado, compatibilidad táctil, pausa en Arcade, tamaño del texto y contraste alto; comprobada con axe-core, sin infracciones WCAG de nivel A o AA en las pantallas examinadas
- **Voz grabada**: el juego puede leer preguntas y mensajes de ánimo con una voz sintetizada pregrabada, recurriendo automáticamente a la voz del dispositivo cuando sea necesario. Las voces no están incluidas en este repositorio: el sitio leapmultix.jls42.org utiliza Lucie en francés, Sulafat en inglés, español, portugués, alemán, italiano, hindi, árabe, japonés y coreano, y permite elegir entre Sulafat y Marie en francés y Jane en inglés (véase [Voz grabada](#-voz-grabada))
- **Diseño responsive para móviles**: interfaz optimizada para tabletas y smartphones
- **Sistema de progreso**: panel de control por perfil (partidas, récords y tablas para repasar, desglosados por operación), insignias, desafíos diarios y monedas (en Crono, Aventura, Desafío y el Desafío del día)

## 🚀 Inicio rápido

### Requisitos previos

- Node.js (versión 22 o posterior)
- Un navegador web moderno

### Instalación

```bash
# Cloner le projet
git clone https://github.com/jls42/leapmultix.git
cd leapmultix

# Installer les dépendances
npm install

# Lancer le serveur de développement (le site publié, sur cet ordinateur seulement)
npm run serve
# L'application sera accessible sur http://localhost:8080 (ou port suivant disponible)
```

### Scripts disponibles

```bash
# Développement
npm run serve          # Serveur local (http://localhost:8080)
npm run lint           # Vérification du code avec ESLint
npm run lint:fix       # Correction automatique des problèmes ESLint
npm run format:check   # Vérifier le formatage du code (TOUJOURS avant commit)
npm run format         # Formater le code avec Prettier
npm run verify         # Quality gate: lint + test + coverage

# Tests
npm run test           # Lancer tous les tests (CJS)
npm run test:watch     # Tests en mode watch
npm run test:coverage  # Tests avec rapport de couverture
npm run test:core      # Tests des modules core uniquement
npm run test:integration # Tests d'intégration
npm run test:storage   # Tests du système de stockage
npm run test:esm       # Tests ESM (dossiers tests-esm/, Jest vm-modules)
npm run test:verbose   # Tests avec sortie détaillée
npm run test:pwa-offline # Hors ligne de bout en bout (Puppeteer, serveur intégré)

# Analyse et maintenance
npm run analyze:jsdoc  # Analyse de la documentation
npm run improve:jsdoc  # Amélioration automatique JSDoc
npm run audit:mobile   # Tests responsivité mobile
npm run audit:accessibility # Tests d'accessibilité
npm run dead-code      # Détection de code non utilisé
npm run analyze:globals # Analyse des variables globales
npm run analyze:dependencies # Analyse usage des dépendances
npm run verify:cleanup # Analyse combinée (dead code + globals)

# Gestion des assets
npm run assets:generate    # Générer les images responsives
npm run assets:backgrounds # Convertir les fonds en WebP
npm run assets:diff        # Comparaison des assets

# Internationalisation
npm run i18n:verify    # Vérifier la cohérence des clés de traduction
npm run i18n:unused    # Lister les clés de traduction non utilisées
npm run i18n:compare   # Comparer les traductions (en/es) avec fr.json (référence)

# Build & livraison
npm run build          # Build de prod (Rollup) + postbuild (dist/ complet)
npm run serve:dist     # Servir dist/ sur http://localhost:5000 (ou port disponible)

# Voix enregistrée (poste du propriétaire, clips hors dépôt)
npm run voice:corpus       # Résumé des phrases dites, par langue
npm run voice:corpus:lock  # Mettre à jour le verrou du corpus
npm run voice:generate     # Générer les clips (ElevenLabs, Google ou Mistral)
npm run voice:check        # Contrôler les clips (fichiers, MP3, Whisper)
npm run voice:review       # Whisper, contrôle et page d'écoute en une commande
npm run voice:listen       # Page d'écoute : clips signalés, avant/après
npm run voice:publish      # Publier les clips et l'index de la langue
npm run voice:check-online # Vérifier les clips servis en ligne
```

## 🧱 Arquitectura

### Estructura de archivos

Los módulos JavaScript están **dispuestos en un único nivel dentro de `js/`**, salvo por tres carpetas:
`core/`, `components/` y `modes/`. Por tanto, el nombre del archivo es el que determina la
agrupación (`arcade-*`, `multimiam-*`, `i18n*`…).

```
leapmultix/
├── index.html              # Application (navigation par slides)
├── modes.html              # Page publique : les modes de jeu
├── parents.html            # Page publique : guide parents et enseignants
├── pwa.html                # Page publique : installation hors ligne
├── offline.html            # Page servie hors ligne par le service worker
├── sw.js                   # Service worker (version alignée sur js/cache-updater.js)
├── deploy.sh               # Déploiement S3 + invalidation CloudFront
├── js/
│   ├── core/               # Socle applicatif
│   │   ├── GameMode.js, GameModeManager.js   # Classe de base des modes
│   │   ├── storage.js, userState.js          # Persistance et session
│   │   ├── audio.js, theme.js                # Son, thèmes
│   │   ├── eventBus.js, mainInit.js          # Événements, amorçage DOM
│   │   ├── adventure-data.js                 # Niveaux du mode Aventure
│   │   ├── mult-stats.js, challenge-stats.js, operation-stats.js
│   │   ├── chrono-stats.js, chrono-questions.js, chrono-input.js   # Mode Chrono
│   │   ├── mode-stats.js, adventure-progress.js   # Compteurs du tableau de bord
│   │   ├── profile-operation-stats.js        # Statistiques par calcul, rangées dans le profil
│   │   ├── players-trash.js, players-backup.js   # Corbeille et sauvegarde des joueurs
│   │   ├── avatar-shop.js                    # Avatars débloqués avec les pièces (prix, achat)
│   │   ├── daily-challenge.js, tablePreferences.js, stats-migration.js
│   │   ├── userUi.js, utils.js               # Utilitaires (source canonique)
│   │   └── operations/                       # Une classe par opération
│   │       ├── Operation.js, OperationRegistry.js
│   │       └── Multiplication.js, Addition.js, Subtraction.js, Division.js
│   ├── components/         # Composants d'interface
│   │   ├── topBar.js, infoBar.js, dashboard.js, customization.js
│   │   ├── operationSelector.js, operationModeAvailability.js
│   │   ├── playerTools.js  # « Qui joue ? » sur un poste de classe : filtre, corbeille, sauvegarde
│   │   ├── loadErrorNotice.js   # Avis d'un jeu qui n'a pas pu s'ouvrir (hors ligne…)
│   │   ├── confirm-dialog.js, avatarShop.js   # Fenêtre de confirmation du jeu, boutique d'avatars
│   │   └── icons.js, tableSettingsModal.js
│   ├── modes/              # Les six modes de jeu
│   │   ├── DiscoveryMode.js, QuizMode.js, ChallengeMode.js
│   │   └── AdventureMode.js, ChronoMode.js, ArcadeMode.js
│   ├── arcade*.js          # Orchestrateur et briques communes des mini-jeux (temps et pause :
│   │                       #   arcade-time.js ; plein écran : arcade-fullscreen.js)
│   ├── multimiam*.js       # Mini-jeu Pac-Man (moteur, rendu, contrôles…)
│   ├── multisnake.js       # Mini-jeu Snake
│   ├── multipop-*.js       # Mini-jeu des monstres qui surgissent (moteur, rendu ; partie : arcade-multipop.js)
│   ├── multigoal-*.js      # Mini-jeu des tirs au but (moteur, rendu ; partie : arcade-multigoal.js)
│   ├── multiturbo-*.js     # Mini-jeu de la course à voies (moteur, rendu ; partie : arcade-multiturbo.js)
│   ├── i18n.js, i18n-store.js                # Internationalisation
│   ├── security-utils.js, error-handlers.js, logger.js
│   ├── accessibility.js, keyboard-navigation.js, touch-support.js, speech.js
│   ├── voice-clips.js      # Lecteur de la voix enregistrée (repli : speech.js)
│   ├── slides.js, mode-orchestrator.js, lazy-loader.js, game-cleanup.js
│   ├── game-exit.js        # Une seule règle pour quitter une partie en cours
│   ├── VideoManager.js
│   ├── userManager.js, main-helpers.js, utils-es6.js, questionGenerator.js
│   └── main-es6.js, main.js, bootstrap.js, game.js   # Points d'entrée
├── css/                    # Feuilles de style (jetons de design : themes.css)
├── assets/
│   ├── images/             # Sources PNG (avatars, sprites, fonds)
│   ├── generated-images/   # Variantes responsives (généré, hors git)
│   ├── fonts/, sounds/, videos/, icons/, social/
│   └── translations/       # fr.json, en.json, es.json
├── tests/__tests__/        # Tests Jest (jsdom)
├── tests-esm/              # Tests Jest en modules ES (.mjs), et bout-en-bout via Puppeteer
├── scripts/                # Génération d'assets, i18n, rapports
│   ├── precache-list.mjs   # Liste de préchargement hors ligne de sw.js (npm run precache:update)
│   └── voice/              # Voix enregistrée : corpus, génération, écoute, publication
├── docs/media/             # Captures et animations du README
└── dist/                   # Build de production (généré)
```

### Arquitectura técnica

**Módulos ES6 modernos**: el proyecto utiliza una arquitectura modular con clases ES6 e imports/exports nativos.

**Componentes reutilizables**: interfaz construida con componentes UI centralizados (TopBar, InfoBar, Dashboard, Customization).

**Lazy Loading**: carga inteligente de módulos bajo demanda mediante `lazy-loader.js` para optimizar el rendimiento inicial.

**Sistema de almacenamiento unificado**: API centralizada para la persistencia de los datos de usuario mediante LocalStorage con mecanismos alternativos.

**Gestión de audio centralizada**: control del sonido compatible con varios idiomas y preferencias por usuario.

**Event Bus**: comunicación desacoplada basada en eventos entre componentes para lograr una arquitectura mantenible.

**Navegación mediante slides**: sistema de navegación basado en slides numeradas (slide0, slide1, etc.) con `goToSlide()`.

**Seguridad**: protección contra XSS y sanitización mediante `security-utils.js` para todas las manipulaciones del DOM.

## 🎯 Modos de juego detallados

### Modo Descubrimiento

Interfaz de exploración visual, adaptada a cada operación, con:

- Visualización interactiva de las multiplicaciones
- Animaciones y recursos mnemotécnicos
- Función educativa de arrastrar y soltar
- Progreso libre por tabla

### Modo Quiz

Preguntas de opción múltiple con:

- 10 preguntas por sesión
- Progreso adaptativo según los aciertos
- Teclado numérico virtual
- Sistema de streak (racha de respuestas correctas)

### Modo Desafío

Carrera contrarreloj con:

- 3 niveles de dificultad (Principiante, Medio, Difícil)
- Bonificación de tiempo por las respuestas correctas
- Sistema de vidas
- Clasificación de las mejores puntuaciones

### Modo Aventura

Progreso narrativo con:

- 10 niveles temáticos desbloqueables
- Mapa interactivo con progreso visual
- Historia inmersiva con personajes
- Sistema de estrellas y recompensas

### Modo Crono

Diez respuestas correctas lo antes posible contra un cronómetro que no se detiene:

- Las cuatro operaciones: las tablas de multiplicar (configuradas en los Ajustes de las tablas) y
  todas las tablas de suma (7 + k), resta ((7 + k) − 7) y división ((7 × k) ÷ 7)
- Respuesta mediante opciones o teclado numérico, tanto con clic como con el teclado
- Mejores tiempos, tiempo medio y gráfica de las últimas partidas, por operación
- «Mis cálculos para repasar»: una lista por operación, repasada en ambos sentidos (6 × 7 y 7 × 6,
  15 − 7 y 15 − 8)

### Panel de control

Lo que el niño ha jugado realmente, perfil por perfil:

- Estrellas de Aventura y tablas de multiplicar para repasar (las 20 últimas respuestas de cada tabla)
- Preguntas y respuestas correctas en Quiz, Desafío, Aventura y Crono
- Partidas y récords de cada modo y de cada minijuego, incluidos los abandonos, desglosados por operación
  en cuanto el niño practica varias

### Minijuegos Arcade

Cada minijuego ofrece:

- Tres niveles de dificultad en las cuatro operaciones
- Sistema de vidas y puntuación
- Controles mediante ratón, teclado y pantalla táctil, descritos en la ficha del juego
- Pausa: botón junto al tiempo o tecla P; el juego también se pausa cuando la pestaña queda
  oculta y nunca se reanuda por sí solo
- MultiMemory: opcionalmente, una partida sin límite de tiempo
- Tablero adaptado al espacio disponible (más alto que ancho en un teléfono en vertical) y pantalla completa,
  tanto en ordenadores como en teléfonos, incluso con el teléfono girado (excepto en iPhone, cuyo navegador
  no lo permite)
- Mejores puntuaciones de cada jugador; «Restablecer» indica todo lo que elimina

## 🔧 Desarrollo

### Workflow de desarrollo

**No hacer nunca commits directamente en main.** El proyecto trabaja con ramas de
funcionalidad.

**1. Crear una rama**, `feat/` para una funcionalidad, `fix/` para una corrección:

```bash
git checkout -b feat/nom-de-la-fonctionnalite
```

**2. Desarrollar y verificar.** El formateo va primero: la CI lo rechaza
antes incluso de ejecutar las pruebas.

```bash
npm run format:check  # TOUJOURS en premier : la CI refuse un code non formaté
npm run format        # Formater si nécessaire
npm run lint          # Qualité du code
npm run test          # Tests
npm run test:coverage # Couverture
```

**3. Hacer un commit en la rama** y después subirla:

```bash
git add .
git commit -m "feat: description de la fonctionnalité"
git push -u origin feat/nom-de-la-fonctionnalite
```

**4. Abrir una pull request** y esperar los análisis: verify, Codacy,
CodeFactor y SonarCloud. Los problemas deben corregirse hasta que todos los análisis estén en verde antes de fusionar.

**Estilo de los commits**: mensajes concisos en modo imperativo (p. ej.: "Fix arcade init errors", "Refactor cache updater")

**Quality gate**: asegurarse de que `npm run lint`, `npm test` y `npm run test:coverage` se ejecuten correctamente antes de cada commit

### Arquitectura de componentes

**GameMode (clase base)**: todos los modos heredan de una clase común con métodos estandarizados.

**GameModeManager**: orquestación centralizada del inicio y la gestión de los modos.

**Componentes UI**: TopBar, InfoBar, Dashboard y Customization proporcionan una interfaz coherente.

**Lazy Loading**: los módulos se cargan bajo demanda para optimizar el rendimiento inicial.

**Event Bus**: comunicación desacoplada entre componentes mediante el sistema de eventos.

### Pruebas

El proyecto incluye una suite de pruebas completa:

- Pruebas unitarias de los módulos core
- Pruebas de integración de los componentes
- Pruebas de los modos de juego
- Cobertura de código automatizada

```bash
npm test              # Tous les tests (CJS)
npm test:core         # Tests des modules centraux
npm test:integration  # Tests d'intégration
npm test:coverage     # Rapport de couverture
npm run test:esm      # Tests ESM (ex: components/dashboard) via vm-modules
```

### Build de producción

- **Rollup**: empaqueta `js/main-es6.js` en ESM con code-splitting y sourcemaps
- **Terser**: minificación automática para optimizar
- **Post-build**: copia `css/` y `assets/`, los favicons (`favicon.ico`, `favicon.png`, `favicon.svg`), `sw.js`, y reescribe `dist/index.html` para que apunte al archivo de entrada con hash (p. ej.: `main-es6-*.js`)
- **Carpeta final**: `dist/` lista para servirse de forma estática

```bash
npm run build      # génère dist/
npm run serve:dist # sert dist/ (port 5000)
```

### Integración continua

**GitHub Actions**: `.github/workflows/ci.yml`, activado con cada push a
`main` y con cada pull request.

**`verify`** — la puerta de calidad, bloqueante:

- `npm ci` y después `npm run verify` (ESLint, pruebas Jest, cobertura)
- `npm run format:check` (Prettier)

**`seo-report`** — después de `verify`: auditoría Lighthouse del sitio en línea para
seguir las métricas SEO a lo largo del tiempo.

**Análisis externos** conectados a las pull requests: Codacy, CodeFactor y
SonarCloud. La puerta de SonarCloud exige calificaciones A en fiabilidad, seguridad y
mantenibilidad para el código nuevo.

**Despliegue**: `./deploy.sh` sincroniza el sitio con S3 e invalida la caché
de CloudFront. El script vuelve a generar cuando es necesario las imágenes responsivas que no están en git.

### PWA (Progressive Web App)

LeapMultix es una PWA completa con soporte sin conexión y posibilidad de instalación.

**Service Worker** (`sw.js`):

- Instalación: precarga de todo lo que el juego requiere, lista generada a partir del código
  por `scripts/precache-list.mjs` (`npm run precache:update`, verificada por las pruebas): tras
  una primera visita, los 6 modos y los 7 juegos de Arcade se inician sin conexión
- Navegación: Network-first, con un plazo de 4 s: pasado ese plazo (una red que no responde: wifi escolar, portal cautivo) o sin conexión, la página del juego en caché (`offline.html` solamente para una página que nunca se haya guardado)
- Imágenes: Cache-first; sin conexión, otro tamaño del mismo sprite u otro fondo del mismo avatar
- Traducciones: Stale-while-revalidate para la actualización en segundo plano
- JS/CSS: los de esta versión (direcciones con `?v=`, las de un sitio desplegado) se sirven primero desde su copia precargada, de la misma versión por construcción: el servidor ignora `?v=` y, tras un despliegue, serviría si no otra versión. Los demás (sin `?v=` en desarrollo): Network-first, con el mismo plazo de 4 s antes de la copia de esta versión
- Sonidos y fuentes: Cache-first, se sirven rangos de bytes (reproductor de audio de Safari)
- Gestión automática de versiones mediante `cache-updater.js`

**Manifest** (`manifest.json`):

- Iconos SVG y PNG para todos los dispositivos
- Instalación disponible en dispositivos móviles (Add to Home Screen)
- Configuración standalone para una experiencia similar a una app
- Compatibilidad con temas y colores

**Probar el modo sin conexión localmente.** Iniciar el servidor y luego abrir
`http://localhost:8080` (o el puerto mostrado):

```bash
npm run serve
```

Manualmente: crear un jugador (en una primera visita, el service worker se registra con el
primer gesto), dejar la página abierta hasta que guarde el juego, detener
el servidor (o desconectar la red del dispositivo) y luego actualizar la página. El juego debe
mostrarse y todos los modos deben iniciarse.

Automáticamente, con Puppeteer:

```bash
npm run test:pwa-offline
```

### Estándares de calidad

**Herramientas de calidad del código**:

- **ESLint**: configuración moderna con flat config (`eslint.config.js`), compatibilidad con ES2022
- **Prettier**: formateo automático del código (`.prettierrc`)
- **Stylelint**: validación CSS (`.stylelintrc.json`)
- **JSDoc**: documentación automática de las funciones con análisis de cobertura

**Reglas de código importantes**:

- Eliminar las variables y los parámetros no utilizados (`no-unused-vars`)
- Usar una gestión de errores específica (sin catch vacíos)
- Evitar `innerHTML` en favor de las funciones `security-utils.js`
- Mantener una complejidad cognitiva < 15 para las funciones
- Extraer las funciones complejas en helpers más pequeños

**Seguridad**:

- **Protección XSS**: usar las funciones de `security-utils.js`:
  - `appendSanitizedHTML()` en lugar de `innerHTML`
  - `createSafeElement()` para crear elementos seguros
  - `setSafeMessage()` para el contenido de texto
- **Scripts externos**: atributo `crossorigin="anonymous"` obligatorio
- **Validación de entradas**: sanitizar siempre los datos externos
- **Content Security Policy**: headers CSP para restringir las fuentes de scripts

**Accesibilidad**:

- Objetivo WCAG 2.1 nivel AA, comprobado con axe-core: ninguna infracción de nivel A o AA ni de
  buenas prácticas
- Navegación completa mediante teclado
- Roles ARIA y nombres accesibles
- Contrastes verificados por axe-core

**Rendimiento**:

- Lazy loading de los módulos mediante `lazy-loader.js`
- Optimizaciones CSS y assets responsivos
- Service Worker para un almacenamiento inteligente en caché
- Code splitting y minificación en producción

## 📱 Compatibilidad

### Navegadores compatibles

La interfaz se basa en `oklch()` para los colores y en `:has()` para los
estados contextuales, lo que establece el requisito mínimo:

- Chrome / Chromium 111+
- Edge 111+
- Firefox 121+
- Safari 15.4+

### Dispositivos

- **Ordenadores**: controles mediante teclado y ratón
- **Tabletas**: interfaz táctil optimizada
- **Smartphones**: diseño responsive adaptable

### Accesibilidad

- Navegación completa mediante teclado: Tab, flechas en las cuadrículas de respuestas y las tarjetas de
  MultiMemory, Intro, Escape; enlace «Ir a los modos de juego» en la parte superior de la página de inicio
- Una sola regla para salir de una partida: «Abandonar», Escape o un botón de la barra superior
  plantean la misma pregunta, y la partida continúa si el niño se niega
- Lectores de pantalla: cada respuesta está vinculada a su pregunta, hay un título de nivel 1 por pantalla y los
  mensajes se anuncian
- La página permite hacer zoom con los dedos (fuera de los juegos de Arcade); tamaño del texto, contraste alto,
  animaciones reducidas y una fuente de lectura derivada de Andika, diseñada para lectores
  principiantes
- Arcade: pausa (botón, tecla P o pestaña oculta); MultiMemory sin límite de tiempo, a elección
- Comprobada con axe-core (WCAG 2.0 a 2.2, niveles A y AA y buenas prácticas): ninguna
  infracción en 41 pantallas con ancho de ordenador y 40 con ancho de teléfono (390 px), incluidos el tema
  Noche y el contraste alto

## 🌍 Localización

El juego está traducido a 15 idiomas: francés (idioma de referencia), inglés, español, portugués, alemán, italiano, neerlandés, sueco, polaco, rumano, hindi, árabe, japonés, coreano y chino. Diez se ofrecen a los jugadores: francés, inglés, español, portugués, alemán, italiano, hindi, árabe, japonés y coreano. Los demás siguen cerrados hasta que su voz esté lista (`open` en la lista de idiomas).

La lista de idiomas está en `js/core/languages.js` (código, nombre en su propia escritura, sentido de lectura, idioma que se pide a la voz del dispositivo). Añadir un idioma es una entrada en esa lista y su archivo `assets/translations/<code>.json`: después, las pruebas dicen lo que falta.

### Gestión de las traducciones

**Archivos de traducción:** `assets/translations/*.json`

**Formato:**

```json
{
  "menu_start": "Commencer",
  "quiz_correct": "Bravo !",
  "arcade_invasion_title": "MultiInvaders"
}
```

### Scripts de gestión de i18n

**`npm run i18n:verify`** - Comprobar la coherencia de las claves de traducción

**`npm run i18n:unused`** - Enumerar las claves de traducción no utilizadas

**`npm run i18n:compare`** - Comparar los archivos de traducción con fr.json (referencia)

Este script (`scripts/compare-translations.mjs`) garantiza la sincronización de todos los archivos de idioma:

**Funcionalidades:**

- Detección de claves ausentes (presentes en fr.json pero ausentes en otros idiomas)
- Detección de claves adicionales (presentes en otros idiomas pero no en fr.json)
- Identificación de valores vacíos (`""`, `null`, `undefined`, `[]`)
- Comprobación de la coherencia de tipos (string frente a array)
- Aplanamiento de estructuras JSON anidadas mediante notación de puntos (p. ej.: `arcade.multiMemory.title`)
- Generación de un informe detallado en la consola
- Almacenamiento del informe JSON en `docs/translations-comparison-report.json`

**Ejemplo de salida:**

```
🔍 Analyse comparative des fichiers de traduction

📚 Langue de référence: fr.json
✅ fr.json: 570 clés

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📝 Analyse de en.json
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

📊 Total de clés: 570
✅ Aucune clé manquante
✅ Aucune clé supplémentaire
✅ Aucune valeur vide

📊 RÉSUMÉ FINAL
  fr.json: 570 clés
  en.json: 570 clés
  es.json: 570 clés

✅ Tous les fichiers de traduction sont parfaitement synchronisés !
```

**Cobertura de las traducciones:**

- Interfaz de usuario completa
- Instrucciones de los juegos
- Mensajes de error y de feedback
- Descripciones y ayuda contextual
- Contenido narrativo del modo Aventura
- Etiquetas de accesibilidad y ARIA

## 🔊 Voz grabada

El juego lee en voz alta las preguntas, los mensajes de ánimo y las explicaciones. Solo pronuncia un conjunto finito de frases, unas 7 400 por idioma: por tanto, pueden grabarse una vez para siempre, y así ninguna partida llama a un servicio de síntesis. Sin clips, el juego lee con la voz del dispositivo.

### En este repositorio: la aplicación, sin las voces

El código puede reproducir clips pregrabados y contiene la cadena que los genera. Los clips no están incluidos, al igual que las claves de los proveedores: un fork o una instalación local lee con la voz del dispositivo.

- **Fallback automático** a la voz del dispositivo, frase por frase: clip ausente o con errores, reproducción rechazada por el navegador, clip que no se inicia en 1,5 s o uso sin conexión sin que el clip esté en caché.
- **Ajustes**: el botón de voz de la barra superior activa o desactiva la lectura; la casilla «Voz grabada» (Accesibilidad y controles) permite elegir entre la voz grabada y la voz del dispositivo. Solo aparece en los idiomas en los que hay una voz publicada.
- **Sin conexión**: los clips ya escuchados permanecen en caché (service worker).
- **Dónde busca el juego los clips**: en la etiqueta `<meta name="leapmultix-voice-base">`, vacía en el repositorio. Solo el despliegue de producción escribe en ella `/voice/`.

Con sus propios clips en el equipo (generados por la cadena descrita a continuación y guardados junto al juego en `../leapmultix-voices`), el parámetro `?voix=local` permite que el servidor de desarrollo los reproduzca:

```bash
npm run voice:publish -- local --lang fr --audience all --default-on   # relie voice/ (ignoré par git) aux clips
npm run voice:publish -- local --lang en --audience all --default-on
npm run voice:publish -- local --lang en --version jane-v1-1 --audience all   # autre voix de l'anglais (menu « Voix »)
npm run serve
# puis ouvrir http://localhost:8080/index.html?voix=local
```

### En leapmultix.jls42.org: las voces del alojamiento

El sitio ofrecido por el autor sirve voces de síntesis grabadas:

- en francés, **Lucie**, creada con ElevenLabs (modelo Eleven v4);
- en inglés británico, en español de España, en portugués de Brasil, en alemán, en italiano, en hindi, en árabe, en japonés y en coreano, **Sulafat**, creada con Google Cloud Text-to-Speech (voz Chirp 3 HD);
- a elección del jugador, **Sulafat** en francés, para conservar la misma voz de un idioma a otro;
- también a elección del jugador, **Marie** en francés y **Jane** en inglés, creadas con Mistral AI (Voxtral TTS).

Los clips se encuentran en un repositorio privado y en un bucket S3 dedicado, servido por CloudFront en `/voice/*`. Se generan una sola vez: durante el juego, no se envía nada a estos servicios. En los ajustes, el menú «Voz» ofrece las voces del idioma cuando tiene varias, y la mención indica el servicio de la voz que se escucha.

### Generar los clips

La cadena está automatizada mediante scripts en `scripts/voice/` y se ejecuta en el equipo del propietario, nunca en la CI pública. Las claves de los proveedores (ElevenLabs para Lucie, Google Cloud Text-to-Speech para Sulafat, Mistral para Marie y Jane) permanecen en un archivo `.env` fuera del repositorio, proporcionado mediante `node --env-file`: ninguna clave entra en git. El skill Claude Code [`generating-voice-clips`](.claude/skills/generating-voice-clips/SKILL.md) describe el procedimiento paso a paso (puertas, confirmaciones, reanudaciones); los detalles están en [`docs/voix-enregistree.md`](docs/voix-enregistree.md).

1. **Estimar** las frases restantes y los caracteres que se pagarán (Eleven v4: aproximadamente 0,44 créditos por carácter; Chirp 3 HD: 30 $ por millón de caracteres, con el primer millón de cada mes gratuito; Voxtral TTS: 16 $ por millón).
2. **Generar**. Volver a ejecutar el mismo comando reanuda lo que falta. Cuando se agotan los créditos, el script se detiene correctamente (código 3) sin dejar ningún archivo escrito a medias. `--max-total-chars` limita el gasto acumulado de la versión: cada respuesta pagada se registra en cuanto se recibe en un registro que sobrevive a una interrupción brusca. En Google y Mistral, que no proporcionan ningún saldo consultable, esta es la única protección.
3. **Comprobar**: cada frase tiene su clip y cada MP3 es válido. A continuación, Whisper transcribe cada clip localmente, y la comprobación señala los números mal interpretados y las duraciones anómalas. `voice:review` encadena Whisper, esta comprobación y la página de escucha en un solo comando.
4. **Escuchar** en la página de escucha (`voice:listen`) los clips señalados y una muestra de formas femeninas («una por 7»), que Whisper no distingue. Cada clip tiene una casilla «volver a generar» que lo añade a la lista de clips descartados.
5. **Volver a generar** los clips descartados (`--redo`) y ejecutar de nuevo Whisper; después, comparar cada clip antes y después en una segunda página. Un clip que siga pronunciándose mal después de dos o tres intentos recibe un texto impuesto en `SAID_OVERRIDES` (`scripts/voice/said-text.mjs`), por ejemplo, el número escrito con todas sus letras.
6. **Publicar** los clips, comprobar que responden en línea y después publicar el índice del idioma, primero para los evaluadores (`?voix=test`).
7. **Abrir** la voz para todos y luego activarla de forma predeterminada. El interruptor de emergencia (`voice:publish -- remove`) retira un idioma del índice: el juego vuelve a la voz del dispositivo.

```bash
# 1. Estimer (sans frais)
npm run voice:generate -- --lang fr --dry-run
# 2. Générer (payant), plafond cumulé en caractères ; --reserve protège les crédits ElevenLabs
node --env-file=<fichier .env hors dépôt> scripts/voice/generate.mjs --lang fr --reserve 5000 --max-total-chars <plafond>
node --env-file=<fichier .env hors dépôt> scripts/voice/generate.mjs --lang en --max-total-chars <plafond>
# 3. Contrôler : Whisper (installé une fois : voir l'en-tête de whisper_transcribe.py), contrôle, page d'écoute
npm run voice:review -- --lang fr
npm run voice:check -- --lang fr --probe
# 4. Écouter sur la page indiquée (la liste « à refaire » va dans ecartes.txt)
# 5. Refaire (payant), puis comparer avant/après (Whisper ne transcrit que les clips refaits)
node --env-file=<fichier .env hors dépôt> scripts/voice/generate.mjs --lang fr --redo ecartes.txt --max-total-chars <plafond>
npm run voice:review -- --lang fr --compare ecartes.txt
# 6. Publier
npm run voice:publish -- clips --lang fr --bucket <bucket>
npm run voice:check-online -- --lang fr
npm run voice:publish -- index --lang fr --bucket <bucket> --distribution <id> --audience test
# 7. Ouvrir
npm run voice:publish -- index --lang fr --bucket <bucket> --distribution <id> --audience all --default-on
```

### Regla: una frase hablada que se modifica debe volver a grabarse antes de pasar a producción

Todas las frases habladas proceden de las traducciones (`assets/translations/{fr,en,es}.json`) y forman parte del corpus. Por tanto, cambiar una frase hablada hace que falle la prueba del bloqueo del corpus (`scripts/voice/corpus.lock.json`). Para un idioma que dispone de voz grabada, se generan entonces los clips de las frases afectadas, se comprueban y se escuchan, y después se publican **antes** de fusionar. Por último, se actualiza el bloqueo (`npm run voice:corpus:lock`). Sin estos clips, la frase modificada se lee con la voz del dispositivo.

## 📊 Almacenamiento de datos

### Datos del usuario

- Perfiles y preferencias
- Progreso por modo de juego
- Puntuaciones y estadísticas de los juegos arcade
- Parámetros de personalización

### Funcionalidades técnicas

- Almacenamiento local (localStorage) con fallbacks; se solicita al navegador que no lo borre por
  sí mismo (`navigator.storage.persist()`)
- Papelera de jugadores eliminados: 30 días con todos sus datos, restauración desde
  «¿Quién juega?»
- Copia de seguridad de los jugadores en un archivo JSON y recuperación en este dispositivo o en otro (un jugador
  ya existente nunca se sobrescribe)
- Datos del juego organizados por perfil, incluidas las estadísticas por cálculo: en un equipo compartido, los errores de un jugador no influyen en las preguntas de otro
- Guardado automático del progreso
- Migración automática de los datos antiguos

## 🐛 Informar de un problema

Los problemas pueden notificarse mediante las issues de GitHub. Incluya:

- Descripción detallada del problema
- Pasos para reproducirlo
- Navegador y versión
- Capturas de pantalla si son pertinentes

## 💝 Apoyar el proyecto

**¿LeapMultix ayuda a un niño a aprender las tablas?** El juego es gratuito, sin publicidad y de código abierto, y lo hago en mi tiempo libre. Si os resulta útil, en casa o en clase, podéis invitarme a un chocolate caliente: me anima a seguir.

**[☕ Invitar a un chocolate caliente](https://paypal.me/jls)**

Vosotros elegís la cantidad, por pequeña que sea. Y hablar del juego a vuestro alrededor me ayuda igual de bien. ¡Gracias!

## 📄 Licencia

El código, los textos y las imágenes de LeapMultix están bajo la licencia AGPL v3: consulte el archivo `LICENSE`. Las fuentes (SIL OFL 1.1), los iconos procedentes de Lucide (ISC) y de Feather (MIT) y la herramienta de estadísticas Plausible (MIT) conservan su propia licencia libre. Las voces Marie, Jane y Sulafat se publican bajo la licencia AGPL v3 o posterior en un repositorio aparte: [leapmultix-voix-libres](https://github.com/jls42/leapmultix-voix-libres). Estas licencias no cubren la voz francesa Lucie, los efectos de sonido (`assets/sounds`), los vídeos de presentación de los personajes (`assets/videos`) ni las insignias de Google Play (`assets/google-play`).

---

_LeapMultix — aplicación educativa libre para aprender las cuatro operaciones_
