/**
 * Composant TopBar centralisé
 * Gère l'affichage et la logique de la barre supérieure pour toutes les slides
 * Phase 3.2 - Centralisation des 8 barres dupliquées
 *
 * Icônes : SVG en ligne (./icons.js). Chaque bouton d'icône porte un aria-label
 * et un title traduits ; son libellé texte n'est visible que dans le menu mobile.
 */
import {
  getTranslation,
  applyStaticTranslations,
  isVoiceEnabled as _isVoiceEnabled,
  speak as _speak,
} from '../utils-es6.js';
import { AudioManager } from '../core/audio.js';
import { cancelSpeech, isSpeechDecisionPending, unlockSpeech, whenSpeechEnds } from '../speech.js';
import { goToSlide } from '../slides.js';
import Storage, { STORAGE_KEYS } from '../core/storage.js';
import { eventBus } from '../core/eventBus.js';
import UserManager from '../userManager.js';
import { UserState } from '../core/userState.js';
import { playedOperators } from '../core/operation-mix.js';
import { singleActivation } from '../ui-feedback.js';
import { createIcon, setIcon } from './icons.js';
import { offeredLanguage } from '../core/languages.js';
import { LanguageScreen, currentLanguage } from './languageScreen.js';

const tableSettingsListeners = new WeakSet();

/**
 * Libellés du son et de la voix : l'intitulé dit l'ÉTAT (« Son : coupé », « Voix : activée »).
 * Un intitulé d'action (« Désactiver la voix », bouton allumé) se lisait à l'envers, comme
 * « la voix est désactivée » : on ne savait pas si c'était allumé ou éteint (retour de
 * testeurs). Dans le menu, un interrupteur dessiné le redit (css/topbar.css, par
 * data-sound-off et data-voice-on).
 */
const MUTE_STATES = {
  on: { icon: 'volume-2', key: 'sound_state_on', fallback: 'Son : activé' },
  off: { icon: 'volume-x', key: 'sound_state_off', fallback: 'Son : coupé' },
};

/**
 * Trois réglages : « Son » coupe tout (touche de la barre, curseur du volume) ; « Bruitages »
 * et « Voix » se règlent à part, l'un sans l'autre. Tous deux suivent le son : son coupé, ils
 * se taisent quel que soit leur réglage, et leur bouton le dit (« Voix : coupée avec le
 * son ») au lieu d'afficher « activée » pendant que le jeu est muet. Un toucher sur ce bouton
 * rend alors le son : ce n'est jamais une impasse.
 */
const VOICE_STATES = {
  on: { icon: 'speech', key: 'voice_state_on', fallback: 'Voix : activée' },
  off: { icon: 'speech-off', key: 'voice_state_off', fallback: 'Voix : coupée' },
  soundOff: {
    icon: 'speech-off',
    key: 'voice_state_sound_off',
    fallback: 'Voix : coupée avec le son',
  },
};

const EFFECTS_STATES = {
  on: { icon: 'note', key: 'effects_state_on', fallback: 'Bruitages : activés' },
  off: { icon: 'note-off', key: 'effects_state_off', fallback: 'Bruitages : coupés' },
  soundOff: {
    icon: 'note-off',
    key: 'effects_state_sound_off',
    fallback: 'Bruitages : coupés avec le son',
  },
};

/**
 * Mots courts affichés sous les icônes sur grand écran (css/topbar.css). Chacun est contenu
 * dans le nom accessible de son bouton (WCAG 2.5.3) : « Son » dans « Couper le son »…
 */
const CAPTIONS = Object.freeze({
  mute: { key: 'mute_button_caption', fallback: 'Son' },
  voice: { key: 'voice_toggle_caption', fallback: 'Voix' },
  effects: { key: 'effects_toggle_caption', fallback: 'Bruitages' },
  tables: { key: 'table_settings_caption', fallback: 'Tables' },
  mode: { key: 'theme_mode_caption', fallback: 'Sombre' },
  player: { key: 'change_user_caption', fallback: 'Joueur' },
});

/**
 * Traduction avec repli lisible tant qu'une clé manque dans les fichiers de langue.
 * @param {string} key - Clé i18n
 * @param {string} fallback - Texte de repli
 * @returns {string}
 */
function tr(key, fallback) {
  try {
    const value = getTranslation(key);
    if (typeof value === 'string' && value && !/^\[.*\]$/.test(value)) return value;
  } catch {
    // i18n pas encore prêt : on garde le repli
  }
  return fallback;
}

/** Parole active : le choix du joueur, ou la voix enregistrée activée par défaut */
function readVoiceEnabled() {
  try {
    return !!_isVoiceEnabled();
  } catch {
    return false;
  }
}

/** Le joueur a-t-il réglé la voix lui-même ? (sinon elle suit sa valeur par défaut) */
function isVoiceChosen() {
  try {
    return Storage.get(STORAGE_KEYS.VOICE_ENABLED, null) !== null;
  } catch {
    // Stockage illisible : aucun choix connu
    return false;
  }
}

/** Réglage « Bruitages » du joueur (allumés si le gestionnaire audio ne répond pas) */
function readEffectsEnabled() {
  try {
    return AudioManager.areEffectsEnabled?.() !== false;
  } catch {
    // Gestionnaire audio indisponible : rien n'est coupé
    return true;
  }
}

function readVolume() {
  try {
    const volume = Number(AudioManager.getVolume?.());
    return Number.isFinite(volume) ? volume : 1;
  } catch {
    return 1;
  }
}

function readMuted() {
  try {
    return !!AudioManager.isMuted?.();
  } catch {
    return false;
  }
}

/**
 * Nom accessible, infobulle et libellé visible (menu mobile) d'un bouton d'icône.
 * Les attributs data-translate-* suivent la clé en cours : un changement de
 * langue réapplique toujours le libellé qui correspond à l'état affiché.
 */
function setButtonLabel(button, key, fallback) {
  const text = tr(key, fallback);
  button.setAttribute('aria-label', text);
  button.dataset.translateAriaLabel = key;
  button.title = text;
  button.dataset.translateTitle = key;
  const label = button.querySelector('.icon-btn-label');
  if (label) {
    label.textContent = text;
    label.dataset.translate = key;
  }
}

/**
 * Crée un bouton d'icône de la barre.
 * @param {Object} spec
 * @param {string} [spec.id]
 * @param {string} spec.className - Classes (conservent les classes historiques)
 * @param {string} spec.icon - Nom de l'icône
 * @param {string} spec.labelKey - Clé i18n du libellé
 * @param {string} spec.labelFallback - Libellé de repli
 * @returns {HTMLButtonElement}
 */
function createIconButton({ id, className, icon, labelKey, labelFallback, caption }) {
  const button = document.createElement('button');
  button.type = 'button';
  if (id) button.id = id;
  button.className = className;
  const svg = createIcon(icon);
  if (svg) button.appendChild(svg);
  const label = document.createElement('span');
  label.className = 'icon-btn-label';
  button.appendChild(label);
  setButtonLabel(button, labelKey, labelFallback);
  const { key, fallback } = caption ?? { key: labelKey, fallback: labelFallback };
  button.dataset.captionKey = key;
  button.dataset.captionFallback = fallback;
  button.appendChild(createCaption({ key, fallback }));
  return button;
}

/**
 * Mot affiché sous l'icône sur grand écran ; le nom accessible du bouton le contient déjà
 * @param {{key: string, fallback: string}} caption
 * @returns {HTMLSpanElement}
 */
function createCaption({ key, fallback }) {
  const caption = document.createElement('span');
  caption.className = 'icon-btn-caption';
  caption.setAttribute('aria-hidden', 'true');
  caption.dataset.translate = key;
  caption.textContent = tr(key, fallback);
  return caption;
}

/**
 * Rétablit le contenu canonique d'un bouton d'icône (icône + libellé), au cas où
 * un autre module aurait remplacé son texte (ex. : un émoji écrit via textContent).
 */
function renderIconButton(button, iconName) {
  const isCanonical = [...button.childNodes].every(
    node =>
      node.nodeType === 1 &&
      (node.matches('svg.icon') || node.matches('.icon-btn-label, .icon-btn-caption'))
  );
  if (!isCanonical || !button.querySelector(':scope > .icon-btn-label')) {
    const label = document.createElement('span');
    label.className = 'icon-btn-label';
    const { captionKey: key, captionFallback: fallback } = button.dataset;
    button.replaceChildren(label, ...(key ? [createCaption({ key, fallback })] : []));
  }
  setIcon(button, iconName);
}

function applyMuteState(button, soundOn) {
  const state = soundOn ? MUTE_STATES.on : MUTE_STATES.off;
  // Son coupé : la touche le montre (css/topbar.css), l'icône barrée seule se remarquait peu
  button.toggleAttribute('data-sound-off', !soundOn);
  renderIconButton(button, state.icon);
  setButtonLabel(button, state.key, state.fallback);
}

/**
 * Touche « Son » de la barre du téléphone, seule visible quand le menu est fermé : elle ne
 * doit pas dire « Son : activé » sans plus quand le joueur a coupé les bruitages ou la voix
 * (les deux coupés, le jeu est muet). Elle porte alors une pastille (css/topbar.css) et son
 * nom dit les trois états, avec les libellés du menu : « Son : activé. Bruitages : coupés.
 * Voix : coupée. »
 * @param {HTMLButtonElement} button
 * @param {boolean} [soundOn]
 */
function applyQuickMuteState(button, soundOn = isSoundOn()) {
  applyMuteState(button, soundOn);
  const effects = readEffectsEnabled();
  const voice = readVoiceEnabled();
  const partial = soundOn && (!effects || (!voice && isVoiceChosen()));
  button.toggleAttribute('data-partial', partial);
  if (!partial) return;
  const said = [
    MUTE_STATES.on,
    effects ? EFFECTS_STATES.on : EFFECTS_STATES.off,
    voice ? VOICE_STATES.on : VOICE_STATES.off,
  ].map(({ key, fallback }) => `${tr(key, fallback)}.`);
  const text = said.join(' ');
  button.setAttribute('aria-label', text);
  button.title = text;
  // Nom composé : la traduction statique ne doit pas le remplacer par « Son : activé » seul
  // (updateTranslations le recompose à chaque changement de langue)
  delete button.dataset.translateAriaLabel;
  delete button.dataset.translateTitle;
}

/** Le son est-il audible ? (volume au-dessus de zéro, pas en sourdine) */
function isSoundOn() {
  return readVolume() > 0 && !readMuted();
}

/**
 * Son coupé : le rend (au dernier volume choisi) et répond true. Les boutons « Voix » et
 * « Bruitages » s'en servent : touchés pendant que le jeu est muet, ils rallument le son
 * plutôt que de changer un réglage qu'on n'entendrait pas.
 * @returns {boolean} true si le son était coupé
 */
function restoreSound() {
  if (isSoundOn()) return false;
  AudioManager.toggleMute();
  return true;
}

/**
 * État d'un réglage qui suit le son (voix, bruitages) : coupé avec le son, sinon son propre
 * réglage. Le bouton porte data-<nom>-on quand il s'entend pour de bon, data-cut quand le
 * joueur l'a coupé lui-même, data-sound-muted quand c'est le son qui le fait taire.
 * @param {HTMLButtonElement} button
 * @param {{on: object, off: object, soundOff: object}} states
 * @param {string} onAttribute - « data-voice-on » ou « data-effects-on »
 * @param {boolean} enabled - Réglage en vigueur
 * @param {boolean} soundOn - Le son général est-il audible ?
 * @param {boolean} [chosen] - Est-ce le joueur qui l'a réglé ainsi ? (faux : valeur par défaut)
 */
function applyFollowerState(button, states, onAttribute, enabled, soundOn, chosen = true) {
  button.toggleAttribute(onAttribute, enabled && soundOn);
  // La teinte d'alerte dit « tu l'as coupé » : jamais pour une voix éteinte par défaut
  button.toggleAttribute('data-cut', !enabled && soundOn && chosen);
  button.toggleAttribute('data-sound-muted', !soundOn);
  let state = states.soundOff;
  if (soundOn) state = enabled ? states.on : states.off;
  renderIconButton(button, state.icon);
  setButtonLabel(button, state.key, state.fallback);
}

function applyVoiceState(button, enabled, soundOn = isSoundOn()) {
  // Première visite : l'état attend l'index de la voix enregistrée (au plus 1,5 s) ; le
  // bouton reste masqué, à sa place, plutôt que d'afficher un état qui changerait aussitôt
  button.toggleAttribute('data-voice-pending', isSpeechDecisionPending());
  applyFollowerState(button, VOICE_STATES, 'data-voice-on', enabled, soundOn, isVoiceChosen());
}

function applyEffectsState(button, enabled = readEffectsEnabled(), soundOn = isSoundOn()) {
  applyFollowerState(button, EFFECTS_STATES, 'data-effects-on', enabled, soundOn);
}

/**
 * La touche « Langue » montre la langue en cours, écrite dans sa propre écriture
 * @param {Element} button - Touche « Langue » d'une barre
 * @param {string} activeLang - Code de la langue du jeu
 */
function applyLanguageState(button, activeLang) {
  const value = button.querySelector('.language-btn-value');
  if (!value) return;
  const { code, name } = offeredLanguage(activeLang);
  value.lang = code;
  value.textContent = name;
}

/**
 * Écrans du joueur choisi, dans la barre du haut comme les autres boutons (dans le menu sur
 * téléphone et tablette) : ils étaient deux boutons sous le contenu de l'accueil
 */
const PLAYER_SCREENS = Object.freeze([
  {
    slide: '7',
    className: 'dashboard-btn',
    icon: 'chart-column',
    labelKey: 'dashboard_button_label',
    labelFallback: 'Mes progrès',
    caption: { key: 'dashboard_button_caption', fallback: 'Progrès' },
  },
  {
    slide: '6',
    className: 'personalization-btn',
    icon: 'palette',
    labelKey: 'personalization_button_label',
    labelFallback: 'Personnaliser',
  },
]);

/** Ce qui n'existe qu'avec un joueur choisi */
const PLAYER_CONTROLS = [
  '.coin-display',
  '.table-settings-btn',
  '.change-user-btn',
  '.dashboard-btn',
  '.personalization-btn',
]
  .map(selector => `.top-bar ${selector}`)
  .join(', ');

/** Bouton qui mène à l'écran où il se trouve déjà (le tableau de bord sur le tableau de bord) */
const opensOwnScreen = el =>
  Boolean(el.dataset.slide) && el.closest('.slide')?.id === `slide${el.dataset.slide}`;

/** Un joueur est-il choisi ? (sinon, l'accueil et les réglages de profil n'ont pas de sens) */
function hasCurrentPlayer() {
  try {
    return Boolean(UserManager.getCurrentUser?.());
  } catch {
    return false;
  }
}

export const TopBar = {
  _outsideClickBound: false,
  _escapeBound: false,
  _playerWatchBound: false,
  _busBound: false,
  /**
   * Initialiser le composant TopBar
   */
  init() {
    this.injectTopBarIntoSlides();
    this.setupEventListeners();

    // Mise à jour des traductions après un court délai (sans dépendre de window.i18nReady)
    setTimeout(() => {
      try {
        this.updateTranslations();
      } catch {
        /* no-op: translations update safe */
      }
    }, 120);

    if (this._busBound) return;
    this._busBound = true;
    try {
      // Re-mise à jour quand la langue change (assure les clés traduites après chargement)
      eventBus.on('languageChanged', () => {
        this.updateTranslations();
      });
      // Le son change ailleurs (raccourci, profil, curseur) : la barre suit l'état réel
      eventBus.on('volumeChanged', event => {
        const detail = event?.detail || {};
        this.updateVolumeControls(detail.volume, detail.muted);
      });
      // Voix enregistrée : l'index reçu peut activer la parole par défaut
      eventBus.on('voice:changed', event => {
        this.updateVoiceToggleUI(event?.detail?.active);
      });
    } catch {
      /* no-op: listener optional */
    }
  },

  /**
   * Générer le HTML de la barre supérieure.
   * Dérivé de buildTopBarElement() : les deux chemins de rendu restent identiques.
   * @param {string} slideId - ID de la slide (ex: 'slide1')
   * @param {Object} options - Options pour personnaliser la barre
   * @returns {string} HTML de la barre supérieure
   */
  generateTopBarHTML(slideId, options = {}) {
    return this.buildTopBarElement(slideId, options).outerHTML;
  },

  /**
   * Construire un élément DOM TopBar (sans innerHTML/insertAdjacentHTML)
   * @param {string} slideId - ID de la slide (ex: 'slide1')
   * @param {Object} options - Options pour personnaliser la barre
   * @returns {HTMLDivElement}
   */
  buildTopBarElement(slideId, options = {}) {
    const slideNumber = slideId.replace('slide', '');
    const config = {
      showHomeButton: slideNumber !== '0' && slideNumber !== '1', // Pas d'accueil sur le choix du joueur ni sur l'accueil
      showCoinDisplay: slideNumber !== '0', // Pas de pièces sur le choix du joueur
      showChangeUserButton: slideNumber !== '0',
      ...options,
    };

    const top = document.createElement('div');
    top.className = `top-bar ${slideNumber === '0' ? 'top-bar--slide0' : ''}`.trim();

    // --- Toujours visibles ---
    const home = createIconButton({
      id: `home-button-${slideId}`,
      className: 'btn btn-secondary icon-btn home-btn',
      icon: 'house',
      labelKey: 'home_button_label',
      labelFallback: 'Accueil',
    });
    if (!config.showHomeButton) home.hidden = true;
    top.appendChild(home);

    if (config.showAboutButton !== false) {
      const about = createIconButton({
        className: 'btn btn-sm btn-secondary icon-btn about-btn',
        icon: 'info',
        labelKey: 'about_button_label',
        labelFallback: 'À propos',
      });
      about.dataset.slide = '8';
      top.appendChild(about);
    }

    if (config.showCoinDisplay) {
      top.appendChild(this._buildCoinDisplay());
    }

    // --- Son : une touche toujours visible sur téléphone et tablette, où tout le reste est
    // dans le menu. Couper le son fait taire aussi la voix : c'est le geste qu'un parent
    // cherchait sans le trouver (retour de testeurs). Sur grand écran, celle du menu suffit.
    top.appendChild(this._buildQuickMute());

    // --- Bouton du menu (mobile et tablette) ---
    const navId = `top-bar-nav-${slideId}`;
    const burgerBtn = createIconButton({
      className: 'burger-menu-btn icon-btn',
      icon: 'menu',
      labelKey: 'top_bar_menu_label',
      labelFallback: 'Menu',
    });
    burgerBtn.setAttribute('aria-expanded', 'false');
    burgerBtn.setAttribute('aria-controls', navId);
    top.appendChild(burgerBtn);

    // --- Contenu du menu ---
    const navContainer = document.createElement('div');
    navContainer.className = 'top-bar-nav';
    navContainer.id = navId;
    top.appendChild(navContainer);

    navContainer.appendChild(this._buildLanguageButton());

    // Tableau de bord et Personnalisation : écrans du joueur choisi
    this._appendPlayerScreens(navContainer, slideNumber, config.showCoinDisplay);

    // Paramètres des tables (visible uniquement si un profil est choisi)
    if (config.showCoinDisplay) {
      navContainer.appendChild(
        createIconButton({
          id: `table-settings-btn-${slideId}`,
          className: 'btn btn-sm btn-secondary icon-btn table-settings-btn',
          icon: 'grid-3x3',
          labelKey: 'table_settings_button_label',
          labelFallback: 'Paramètres des tables',
          caption: CAPTIONS.tables,
        })
      );
    }

    navContainer.appendChild(this._buildThemeModeSwitch());
    navContainer.appendChild(this._buildVolumeControls(slideId));
    navContainer.appendChild(this._buildEffectsToggle(slideId));

    const voiceWrap = document.createElement('div');
    voiceWrap.className = 'voice-toggle-controls';
    const voiceBtn = createIconButton({
      id: `voice-toggle-${slideId}`,
      className: 'btn btn-sm btn-secondary icon-btn voice-toggle',
      icon: 'speech',
      labelKey: VOICE_STATES.off.key,
      labelFallback: VOICE_STATES.off.fallback,
      caption: CAPTIONS.voice,
    });
    applyVoiceState(voiceBtn, readVoiceEnabled());
    voiceWrap.appendChild(voiceBtn);
    navContainer.appendChild(voiceWrap);

    if (config.showChangeUserButton) {
      const change = document.createElement('button');
      change.type = 'button';
      change.className = 'btn btn-secondary change-user-btn';
      change.dataset.slide = '0';
      const icon = createIcon('users');
      if (icon) change.appendChild(icon);
      const changeLabel = document.createElement('span');
      changeLabel.className = 'change-user-label';
      changeLabel.dataset.translate = 'change_user';
      changeLabel.textContent = tr('change_user', 'Changer de joueur');
      change.appendChild(changeLabel);
      // Infobulle : là où la touche n'a que son icône ou le mot « Joueur », elle dit la phrase
      change.title = changeLabel.textContent;
      change.dataset.translateTitle = 'change_user';
      change.appendChild(createCaption(CAPTIONS.player));
      navContainer.appendChild(change);
    }

    return top;
  },

  /** Les écrans du joueur, à la suite dans le menu (pas sur le choix du joueur) */
  _appendPlayerScreens(navContainer, slideNumber, withPlayer) {
    if (!withPlayer) return;
    for (const screen of PLAYER_SCREENS) {
      navContainer.appendChild(this._buildScreenButton(screen, slideNumber));
    }
  },

  /** Bouton d'un écran du joueur ; masqué sur cet écran même, qu'il n'a pas à rouvrir */
  _buildScreenButton(screen, slideNumber) {
    const button = createIconButton({
      className: `btn btn-sm btn-secondary icon-btn ${screen.className}`,
      icon: screen.icon,
      labelKey: screen.labelKey,
      labelFallback: screen.labelFallback,
      caption: screen.caption,
    });
    button.dataset.slide = screen.slide;
    if (screen.slide === slideNumber) button.hidden = true;
    return button;
  },

  /**
   * Interrupteur « Mode sombre », sur tous les écrans : le thème affiché passe dans l'autre
   * clarté (js/core/theme.js, qui tient son état à jour par data-theme-mode-switch)
   * @returns {HTMLButtonElement}
   */
  _buildThemeModeSwitch() {
    const button = createIconButton({
      className: 'btn btn-sm btn-secondary icon-btn theme-mode-btn',
      icon: 'moon',
      labelKey: 'theme_mode_dark',
      labelFallback: 'Mode sombre',
      caption: CAPTIONS.mode,
    });
    button.setAttribute('role', 'switch');
    button.setAttribute('aria-checked', String(document.body?.dataset.colorMode === 'dark'));
    button.dataset.themeModeSwitch = '';
    return button;
  },

  _buildCoinDisplay() {
    const coins = document.createElement('span');
    coins.className = 'coin-display';
    const icon = createIcon('coin', { className: 'coin-icon' });
    if (icon) coins.appendChild(icon);
    const label = document.createElement('span');
    label.className = 'sr-only';
    label.dataset.translate = 'coins_label';
    label.textContent = tr('coins_label', 'Pièces');
    coins.appendChild(label);
    const count = document.createElement('span');
    count.className = 'coin-count';
    count.textContent = '0';
    coins.appendChild(count);
    return coins;
  },

  /**
   * Touche « Langue » : elle nomme la langue en cours et ouvre l'écran « Langue »
   * (languageScreen.js). Son nom accessible est son texte : « Langue », puis la langue.
   * Dans le menu du téléphone, c'est une ligne « Langue … Français › » ; sur grand écran,
   * une icône avec le nom de la langue dessous.
   * @returns {HTMLButtonElement}
   */
  _buildLanguageButton() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm btn-secondary icon-btn language-btn';
    button.setAttribute('aria-haspopup', 'dialog');
    const globe = createIcon('globe');
    if (globe) button.appendChild(globe);
    const label = document.createElement('span');
    label.className = 'icon-btn-label';
    label.dataset.translate = 'language_selector_label';
    label.textContent = tr('language_selector_label', 'Langue');
    const value = document.createElement('bdi');
    value.className = 'language-btn-value';
    // L'espace sépare les deux mots du nom accessible ; la mise en page ne l'affiche pas
    button.append(label, ' ', value);
    const chevron = createIcon('chevron-right');
    if (chevron) {
      chevron.classList.add('language-btn-chevron');
      button.appendChild(chevron);
    }
    applyLanguageState(button, currentLanguage());
    return button;
  },

  /**
   * Touche « Son » posée dans la barre elle-même (css/topbar.css la masque sur grand écran).
   * Même classe que celle du menu : un clic sur l'une met les deux à jour.
   * @returns {HTMLButtonElement}
   */
  _buildQuickMute() {
    const mute = createIconButton({
      className: 'btn btn-sm btn-secondary icon-btn mute-btn mute-btn-quick',
      icon: MUTE_STATES.on.icon,
      labelKey: MUTE_STATES.on.key,
      labelFallback: MUTE_STATES.on.fallback,
      caption: CAPTIONS.mute,
    });
    applyQuickMuteState(mute, readVolume() > 0 && !readMuted());
    return mute;
  },

  _buildVolumeControls(slideId) {
    const volWrap = document.createElement('div');
    volWrap.className = 'global-volume-controls';
    const mute = createIconButton({
      id: `mute-button-${slideId}`,
      className: 'btn btn-sm btn-secondary icon-btn mute-btn',
      icon: 'volume-2',
      labelKey: MUTE_STATES.on.key,
      labelFallback: MUTE_STATES.on.fallback,
      caption: CAPTIONS.mute,
    });
    const volume = readVolume();
    applyMuteState(mute, volume > 0 && !readMuted());

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.id = `global-volume-slider-${slideId}`;
    slider.min = '0';
    slider.max = '1';
    slider.step = '0.1';
    slider.value = String(volume);
    slider.className = 'volume-slider';
    slider.setAttribute('aria-label', tr('volume_label', 'Volume'));
    slider.dataset.translateAriaLabel = 'volume_label';
    // Dans le menu du téléphone, la touche « Son » est déjà dans la barre : le curseur y
    // porte son nom en toutes lettres (css/topbar.css)
    const name = document.createElement('span');
    name.className = 'volume-caption';
    name.setAttribute('aria-hidden', 'true');
    name.dataset.translate = 'volume_label';
    name.textContent = tr('volume_label', 'Volume');
    volWrap.append(mute, name, slider);
    return volWrap;
  },

  /** Interrupteur « Bruitages » : les bips et les sons des jeux, à part de la voix */
  _buildEffectsToggle(slideId) {
    const wrap = document.createElement('div');
    wrap.className = 'effects-toggle-controls';
    const button = createIconButton({
      id: `effects-toggle-${slideId}`,
      className: 'btn btn-sm btn-secondary icon-btn effects-toggle',
      icon: EFFECTS_STATES.on.icon,
      labelKey: EFFECTS_STATES.on.key,
      labelFallback: EFFECTS_STATES.on.fallback,
      caption: CAPTIONS.effects,
    });
    applyEffectsState(button);
    wrap.appendChild(button);
    return wrap;
  },

  /**
   * Injecter la barre supérieure dans toutes les slides
   */
  injectTopBarIntoSlides() {
    // Identifier toutes les slides
    const slides = document.querySelectorAll('.slide');

    slides.forEach(slide => {
      const slideId = slide.id;
      const replacement = this.buildTopBarElement(slideId);

      const existingTopBar = slide.querySelector('.top-bar');
      if (existingTopBar) {
        existingTopBar.replaceWith(replacement);
      } else {
        slide.insertBefore(replacement, slide.firstChild);
      }
    });
  },

  /**
   * Configurer les écouteurs d'événements pour la barre supérieure
   */
  setupEventListeners() {
    this.attachHomeButtons();
    this.attachLanguageButtons();
    this.attachVolumeControls();
    this.attachVoiceToggles();
    this.attachEffectsToggles();
    this.attachThemeModeSwitches();
    this.attachTableSettingsButtons();
    this.attachBurgerMenus();
    this.attachOutsideClickWatcher();
    this.attachMenuEscapeWatcher();
    this.attachPlayerWatcher();

    // Mise à jour initiale de la visibilité du bouton de paramètres de tables
    this.updateTableSettingsButtonVisibility();
    this.updatePlayerControls();

    // Écouter les changements d'opération pour mettre à jour la visibilité
    if (globalThis.window !== undefined) {
      globalThis.addEventListener?.('operation-changed', () => {
        this.updateTableSettingsButtonVisibility();
      });
    }
  },

  attachHomeButtons() {
    for (const btn of document.querySelectorAll('.home-btn')) {
      if (btn.dataset.homeWired) continue;
      // Sans joueur choisi (À propos ouvert depuis « Qui joue ? », joueur supprimé),
      // l'accueil est le choix du joueur : on ne joue jamais sans profil.
      btn.addEventListener('click', () => {
        void goToSlide(hasCurrentPlayer() ? 1 : 0);
      });
      btn.dataset.homeWired = 'true';
    }
  },

  /**
   * Pièces, paramètres des tables, « Changer de joueur », tableau de bord et personnalisation
   * n'existent qu'avec un joueur choisi : sans lui, ils sont retirés de toutes les barres.
   * Le bouton d'un écran reste masqué sur cet écran.
   */
  updatePlayerControls() {
    const hidden = !hasCurrentPlayer();
    for (const el of document.querySelectorAll(PLAYER_CONTROLS)) {
      el.hidden = hidden || opensOwnScreen(el);
    }
  },

  /** Le joueur change (choix, suppression) : la barre suit (événement de userManager.js) */
  attachPlayerWatcher() {
    if (this._playerWatchBound || typeof document === 'undefined') return;
    document.addEventListener('userChanged', () => this.updatePlayerControls());
    this._playerWatchBound = true;
  },

  attachLanguageButtons() {
    for (const btn of document.querySelectorAll('.language-btn')) {
      if (btn.dataset.topBarListenerAttached) continue;
      btn.addEventListener('click', event => {
        const opener = event.currentTarget;
        // Le menu du téléphone se referme : l'écran « Langue » prend toute la place
        this.setMenuOpen(opener.closest('.top-bar'), false);
        LanguageScreen.open(opener);
      });
      btn.dataset.topBarListenerAttached = 'true';
    }
  },

  attachVolumeControls() {
    for (const btn of document.querySelectorAll('.mute-btn')) {
      if (!btn.dataset.topBarListenerAttached) {
        // Une seule bascule par geste : Entrée déclenche aussi un clic de accessibility.js
        btn.addEventListener(
          'click',
          singleActivation(() => {
            AudioManager.toggleMute();
          })
        );
        btn.dataset.topBarListenerAttached = 'true';
      }
    }

    for (const slider of document.querySelectorAll('.volume-slider')) {
      if (!slider.dataset.topBarListenerAttached) {
        slider.addEventListener('input', event => {
          const newVolume = Number.parseFloat(event.currentTarget?.value || '0');
          AudioManager.setVolume(newVolume);
        });
        slider.dataset.topBarListenerAttached = 'true';
      }
    }
  },

  /** « Mode sombre » : la bascule est faite par js/core/theme.js, prévenu par le bus */
  attachThemeModeSwitches() {
    for (const btn of document.querySelectorAll('.top-bar [data-theme-mode-switch]')) {
      if (btn.dataset.topBarListenerAttached) continue;
      btn.addEventListener(
        'click',
        singleActivation(() => eventBus.emit('colorMode:toggle'))
      );
      btn.dataset.topBarListenerAttached = 'true';
    }
  },

  attachVoiceToggles() {
    for (const btn of document.querySelectorAll('.voice-toggle')) {
      if (!btn.dataset.topBarListenerAttached) {
        const toggleVoice = singleActivation(() => {
          // Son coupé : le toucher rend le son, la voix retrouve alors son propre réglage
          if (restoreSound()) return;
          try {
            // Le bouton bascule l'état effectif, puis l'enregistre comme choix du joueur
            if (readVoiceEnabled()) this._turnVoiceOff();
            else this._turnVoiceOn();
          } catch (error) {
            console.warn('TopBar voice toggle failed', error);
          }
        });
        btn.addEventListener('click', toggleVoice);
        btn.dataset.topBarListenerAttached = 'true';
      }
    }
  },

  attachEffectsToggles() {
    for (const btn of document.querySelectorAll('.effects-toggle')) {
      if (btn.dataset.topBarListenerAttached) continue;
      btn.addEventListener(
        'click',
        singleActivation(() => {
          // Son coupé : le toucher rend le son, les bruitages retrouvent leur propre réglage
          if (restoreSound()) return;
          AudioManager.setEffectsEnabled(!readEffectsEnabled());
          this.updateEffectsToggleUI();
        })
      );
      btn.dataset.topBarListenerAttached = 'true';
    }
  },

  /** Mettre à jour l'affichage des interrupteurs « Bruitages » */
  updateEffectsToggleUI() {
    for (const btn of document.querySelectorAll('.effects-toggle')) applyEffectsState(btn);
    this.updateQuickMute();
  },

  /** La touche « Son » de la barre redit ce qui s'entend (son, bruitages, voix) */
  updateQuickMute(soundOn = isSoundOn()) {
    for (const btn of document.querySelectorAll('.mute-btn-quick')) {
      applyQuickMuteState(btn, soundOn);
    }
  },

  attachTableSettingsButtons() {
    for (const btn of document.querySelectorAll('.table-settings-btn')) {
      if (tableSettingsListeners.has(btn)) continue;
      btn.addEventListener('click', () => {
        const currentUser =
          typeof UserManager.getCurrentUser === 'function' ? UserManager.getCurrentUser() : null;
        if (!currentUser) {
          alert(
            getTranslation('table_settings_requires_user') ||
              'Choisis un profil avant de personnaliser les tables.'
          );
          return;
        }
        import('../components/tableSettingsModal.js')
          .then(module => {
            module.TableSettingsModal.open();
          })
          .catch(error => {
            console.error('Erreur chargement modale paramètres tables:', error);
          });
      });
      tableSettingsListeners.add(btn);
    }
  },

  /**
   * Met à jour la visibilité du bouton de paramètres de tables
   * Masque le bouton si ni la multiplication ni la division ne sont jouées (seules ou
   * mélangées) : la fenêtre règle jusqu'où vont leurs tables
   */
  updateTableSettingsButtonVisibility() {
    const operators = playedOperators(UserState.getCurrentUserData());
    const playsTables = operators.includes('×') || operators.includes('÷');
    const buttons = document.querySelectorAll('.table-settings-btn');

    buttons.forEach(btn => {
      if (playsTables) {
        // Multiplication ou division : afficher le bouton
        btn.style.display = '';
        btn.disabled = false;
      } else {
        // Autres opérations : masquer le bouton
        btn.style.display = 'none';
        btn.disabled = true;
      }
    });
  },

  /**
   * Ouvrir ou fermer le menu d'une barre (mobile et tablette)
   * @param {Element} topBar - Barre concernée
   * @param {boolean} open - État voulu
   */
  setMenuOpen(topBar, open) {
    const nav = topBar?.querySelector('.top-bar-nav');
    if (!nav) return;
    nav.classList.toggle('is-open', open);
    const burger = topBar.querySelector('.burger-menu-btn');
    if (burger) {
      burger.setAttribute('aria-expanded', String(open));
      setIcon(burger, open ? 'x' : 'menu');
    }
    this._setMenuVeil(topBar, open);
  },

  /**
   * Voile sous le menu ouvert : il couvre l'écran et reçoit le toucher donné à côté du menu,
   * qui ferme alors le menu et rien d'autre. Sans lui, ce toucher atteignait aussi ce qui
   * était dessous : en partie, il répondait à la question (un parent qui refermait le menu
   * faisait rater la réponse de l'enfant).
   * @param {Element} topBar - Barre dont le menu s'ouvre ou se ferme
   * @param {boolean} open
   */
  _setMenuVeil(topBar, open) {
    const existing = topBar.previousElementSibling?.classList.contains('top-bar-veil')
      ? topBar.previousElementSibling
      : null;
    if (!open) {
      existing?.remove();
      return;
    }
    if (existing) return;
    const veil = document.createElement('div');
    veil.className = 'top-bar-veil';
    veil.setAttribute('aria-hidden', 'true');
    // Le clic sur le voile est un clic hors de la barre : attachOutsideClickWatcher ferme
    topBar.before(veil);
  },

  attachBurgerMenus() {
    for (const btn of document.querySelectorAll('.burger-menu-btn')) {
      if (!btn.dataset.topBarListenerAttached) {
        const toggleMenu = singleActivation(topBar => {
          const nav = topBar?.querySelector('.top-bar-nav');
          if (nav) this.setMenuOpen(topBar, !nav.classList.contains('is-open'));
        });
        btn.addEventListener('click', event => {
          toggleMenu(event.currentTarget?.closest('.top-bar'));
          event.stopPropagation();
        });
        btn.dataset.topBarListenerAttached = 'true';
      }

      // Échap ferme le menu ouvert (et seulement lui : la touche ne remonte pas plus haut)
      const topBar = btn.closest('.top-bar');
      if (topBar && !topBar.dataset.menuKeysAttached) {
        topBar.addEventListener('keydown', event => {
          if (event.key !== 'Escape' || !topBar.querySelector('.top-bar-nav.is-open')) return;
          this.setMenuOpen(topBar, false);
          topBar.querySelector('.burger-menu-btn')?.focus();
          event.stopPropagation();
        });
        // Le focus sort de la barre (Tab après la dernière touche, fenêtre ouverte depuis le
        // menu) : le menu se ferme. Resté ouvert, il recouvrait les boutons où le focus
        // avançait ensuite
        topBar.addEventListener('focusout', event => {
          const next = event.relatedTarget;
          if (!next || topBar.contains(next)) return;
          if (topBar.querySelector('.top-bar-nav.is-open')) this.setMenuOpen(topBar, false);
        });
        topBar.dataset.menuKeysAttached = 'true';
      }
    }
  },

  attachOutsideClickWatcher() {
    if (this._outsideClickBound) return;
    document.addEventListener('click', event => {
      for (const nav of document.querySelectorAll('.top-bar-nav.is-open')) {
        const topBar = nav.closest('.top-bar');
        if (topBar && !topBar.contains(event.target)) {
          // Une fenêtre ouverte depuis ce menu vient d'y rendre le focus (clic sur l'un de ses
          // boutons) : il passe au bouton ☰, sinon il se perdrait avec le menu caché
          const focusInMenu = nav.contains(document.activeElement);
          this.setMenuOpen(topBar, false);
          if (focusInMenu) topBar.querySelector('.burger-menu-btn')?.focus({ preventScroll: true });
        }
      }
    });
    this._outsideClickBound = true;
  },

  /**
   * Ferme tous les menus ouverts (changement d'écran, Échap).
   * @returns {Element[]} Les barres dont le menu était ouvert
   */
  closeAllMenus() {
    const closed = [];
    for (const nav of document.querySelectorAll('.top-bar-nav.is-open')) {
      const topBar = nav.closest('.top-bar');
      if (!topBar) continue;
      this.setMenuOpen(topBar, false);
      closed.push(topBar);
    }
    return closed;
  },

  /**
   * Échap ferme le menu ouvert même quand le focus n'est pas dans la barre (appui
   * sur une zone non focalisable, Safari qui ne donne pas le focus au bouton) :
   * sans cela, le raccourci global d'accessibility.js ramènerait au choix du joueur.
   * Les fenêtres (vidéo, réglages des tables) captent Échap avant ce gestionnaire.
   */
  attachMenuEscapeWatcher() {
    if (this._escapeBound || typeof document === 'undefined') return;
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const focusWasLost = !document.activeElement || document.activeElement === document.body;
      const closed = this.closeAllMenus();
      if (closed.length === 0) return;
      event.preventDefault();
      if (focusWasLost) {
        const visibleBar = closed.find(bar => bar.closest('.slide.active-slide')) || closed[0];
        visibleBar.querySelector('.burger-menu-btn')?.focus();
      }
    });
    this._escapeBound = true;
  },

  /**
   * Mettre à jour l'affichage des pièces dans toutes les top-bars
   * @param {number} count - Nombre de pièces
   */
  updateCoinDisplay(count) {
    document.querySelectorAll('.coin-count').forEach(el => {
      el.textContent = count || 0;
    });
  },

  /** La voix s'allume : elle le dit (« Voix activée ») */
  _turnVoiceOn() {
    // Rallumée pendant qu'elle disait « Voix désactivée » : cette phrase s'arrête là
    cancelSpeech();
    Storage.saveVoiceEnabled(true);
    eventBus.emit('voice:preference-changed', { enabled: true });
    this.updateVoiceToggleUI(true);
    // Ce clic est un geste : il déverrouille le son (iOS) avant la confirmation
    void unlockSpeech();
    try {
      _speak(getTranslation('voice_enabled'));
    } catch (error) {
      console.warn('TopBar voice announcement failed', error);
    }
  },

  /**
   * La voix se coupe : elle le dit une dernière fois (« Voix désactivée »), puis se tait.
   * La phrase part avant que le choix soit enregistré ; une fois enregistré, plus rien
   * d'autre ne se dit. Le moteur n'est prévenu qu'à la fin de la phrase : prévenu tout de
   * suite, il se débranche et la couperait.
   */
  _turnVoiceOff() {
    // La phrase en cours s'arrête : la voix ne finit pas sa question avant de se taire
    cancelSpeech();
    try {
      _speak(getTranslation('voice_disabled'), { priority: 'high' });
    } catch (error) {
      console.warn('TopBar voice announcement failed', error);
    }
    Storage.saveVoiceEnabled(false);
    this.updateVoiceToggleUI(false);
    // Rallumée entre-temps, la voix garde son moteur : on annonce le choix du moment
    void whenSpeechEnds().then(() => {
      eventBus.emit('voice:preference-changed', { enabled: readVoiceEnabled() });
    });
  },

  /**
   * Mettre à jour l'affichage du toggle Voix
   * @param {boolean} [enabledParam] - État voulu ; lu dans le stockage si absent
   */
  updateVoiceToggleUI(enabledParam) {
    const enabled = typeof enabledParam === 'boolean' ? enabledParam : readVoiceEnabled();
    document.querySelectorAll('.voice-toggle').forEach(btn => {
      applyVoiceState(btn, enabled);
    });
    this.updateQuickMute();
  },

  /**
   * La touche « Langue » de chaque barre nomme la langue en cours
   * @param {string} [activeLang] - Code de la langue du jeu ; lue dans le stockage si absente
   */
  updateLanguageButtons(activeLang) {
    const lang = activeLang || currentLanguage();
    document.querySelectorAll('.language-btn').forEach(btn => {
      applyLanguageState(btn, lang);
    });
  },

  /**
   * Mettre à jour les contrôles de volume dans toutes les top-bars
   * @param {number} volume - Volume (0-1) ; lu dans l'AudioManager si absent
   * @param {boolean} muted - État muet
   */
  updateVolumeControls(volume, muted) {
    const numericVolume = Number(volume);
    const level = Number.isFinite(numericVolume) ? numericVolume : readVolume();
    const isMuted = typeof muted === 'boolean' ? muted : readMuted();
    const soundOn = level > 0 && !isMuted;

    document.querySelectorAll('.mute-btn').forEach(btn => {
      applyMuteState(btn, soundOn);
    });
    this.updateQuickMute(soundOn);
    // La voix et les bruitages suivent le son : « coupés avec le son », puis leur propre état
    const voiceEnabled = readVoiceEnabled();
    document.querySelectorAll('.voice-toggle').forEach(btn => {
      applyVoiceState(btn, voiceEnabled, soundOn);
    });
    const effectsEnabled = readEffectsEnabled();
    document.querySelectorAll('.effects-toggle').forEach(btn => {
      applyEffectsState(btn, effectsEnabled, soundOn);
    });

    document.querySelectorAll('.volume-slider').forEach(slider => {
      slider.value = level;
    });
  },

  /**
   * Forcer la mise à jour des traductions dans les TopBars
   */
  updateTranslations() {
    // Appliquer les traductions statiques via ESM
    applyStaticTranslations();

    // Libellés qui dépendent d'un état : voix, son, langue active
    try {
      this.updateVoiceToggleUI(_isVoiceEnabled());
    } catch {
      /* ignoré volontairement */
    }
    try {
      this.updateVolumeControls();
    } catch {
      /* ignoré volontairement */
    }
    this.updateLanguageButtons();
  },
};
