/**
 * Écran « Langue » : la ligne « Langue » du menu de la barre du haut l'ouvre. Il liste les
 * langues du jeu, celles du téléphone d'abord, chacune écrite dans sa propre écriture et
 * nommée dans la langue du jeu. Un toucher change la langue et referme l'écran : on choisit
 * sa langue une fois, on n'y revient guère.
 *
 * Fenêtre du même modèle que les réglages des tables (tableSettingsModal.js) : elle reste
 * dans la page une fois fermée, Échap et le retour du téléphone la ferment, le focus y
 * reste tant qu'elle est ouverte puis revient au bouton qui l'a ouverte.
 *
 * Sous le titre, un bloc « voix à télécharger », caché ici : dans l'appli Android,
 * js/voice-download.js le montre quand la voix enregistrée de la langue du jeu manque ou se
 * télécharge. L'écran l'annonce une fois construit (« language-screen:built ») plutôt que
 * d'importer ce module, qui tire toute la voix avec lui.
 */
import {
  gameLanguage,
  isOfferedLanguage,
  languageCode,
  offeredLanguage,
  offeredLanguages,
} from '../core/languages.js';
import { changeLanguage, getTranslation } from '../utils-es6.js';
import Storage from '../core/storage.js';
import { createIcon } from './icons.js';
import { returnFocus } from './confirm-dialog.js';
import { eventBus } from '../core/eventBus.js';

const TITLE_ID = 'language-screen-title';
const OPTION = '.language-option';

/** Déplacement du focus dans la liste, par touche */
const STEPS = new Map([
  ['ArrowDown', 1],
  ['ArrowUp', -1],
]);

/**
 * Traduction avec repli lisible tant qu'une clé manque dans les fichiers de langue
 * @param {string} key
 * @param {string} fallback
 * @returns {string}
 */
function label(key, fallback) {
  const value = getTranslation(key);
  return typeof value === 'string' && value && !value.startsWith('[') ? value : fallback;
}

/** @returns {string} Code de la langue du jeu en cours */
export function currentLanguage() {
  try {
    return offeredLanguage(Storage.loadLanguage?.()).code;
  } catch {
    // Stockage refusé (navigation privée stricte) : la langue d'origine du jeu
    return offeredLanguage(null).code;
  }
}

/**
 * Langues offertes par le jeu réglées sur l'appareil, dans l'ordre de ses préférences
 * @param {{languages?: readonly string[], language?: string}} [nav]
 * @returns {string[]} Codes, sans doublon
 */
export function deviceLanguages(nav = globalThis.navigator) {
  const tags = nav?.languages?.length ? nav.languages : [nav?.language];
  return [...new Set(tags.filter(tag => isOfferedLanguage(tag)).map(languageCode))];
}

/**
 * Nom d'une langue dans une autre (« allemand », en français), tel que le navigateur le
 * connaît. Rien quand il ne le connaît pas, ou quand il redit le nom déjà affiché.
 * @param {import('../core/languages.js').GameLanguage} language - Langue à nommer
 * @param {string} uiLang - Langue du jeu en cours
 * @returns {string}
 */
export function languageNameIn(language, uiLang) {
  try {
    if (Intl.DisplayNames.supportedLocalesOf([uiLang]).length === 0) return '';
    const name = new Intl.DisplayNames([uiLang], { type: 'language' }).of(language.code);
    if (!name || name === language.code) return '';
    return name.toLocaleLowerCase(uiLang) === language.name.toLocaleLowerCase(uiLang) ? '' : name;
  } catch {
    // Navigateur sans Intl.DisplayNames : le nom natif suffit
    return '';
  }
}

/**
 * Une langue de la liste : son nom natif, son nom dans la langue du jeu, une coche
 * @param {import('../core/languages.js').GameLanguage} language
 * @param {string} current - Langue du jeu en cours
 * @returns {HTMLLIElement}
 */
function buildOption(language, current) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'language-option';
  button.dataset.lang = language.code;
  if (language.code === current) button.setAttribute('aria-current', 'true');

  const names = document.createElement('span');
  names.className = 'language-option-names';
  const native = document.createElement('bdi');
  native.className = 'language-option-native';
  native.lang = language.code;
  native.textContent = language.name;
  names.appendChild(native);
  const local = languageNameIn(language, current);
  if (local) {
    const translated = document.createElement('span');
    translated.className = 'language-option-local';
    translated.textContent = local;
    // L'espace sépare les deux noms pour un lecteur d'écran ; la mise en page ne l'affiche pas
    names.append(' ', translated);
  }
  button.appendChild(names);

  const check = createIcon('check');
  if (check) {
    check.classList.add('language-option-check');
    button.appendChild(check);
  }
  item.appendChild(button);
  return item;
}

/**
 * Bloc « voix à télécharger », caché : texte, bouton et avancement (région « status »)
 * @returns {HTMLElement}
 */
function buildVoiceDownload() {
  const block = document.createElement('div');
  block.className = 'voice-download language-voice-download';
  block.hidden = true;
  const text = document.createElement('p');
  text.dataset.voiceText = 'voice_download_missing';
  text.textContent = "La voix enregistrée de cette langue n'est pas sur cet appareil.";
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn voice-download-btn';
  button.dataset.voiceText = 'voice_download_button';
  button.textContent = 'Télécharger la voix';
  const progress = document.createElement('output');
  progress.className = 'voice-download-progress';
  block.append(text, button, progress);
  return block;
}

/**
 * Titre d'une liste, traduit
 * @param {string} key
 * @param {string} fallback
 * @returns {HTMLHeadingElement}
 */
function buildHeading(key, fallback) {
  const heading = document.createElement('h3');
  heading.className = 'language-heading';
  heading.dataset.translate = key;
  heading.textContent = label(key, fallback);
  return heading;
}

export const LanguageScreen = {
  /** @type {HTMLElement|null} */
  element: null,
  isOpen: false,
  /** @type {Element|null} */
  returnFocusTo: null,
  /** @type {((event: KeyboardEvent) => void)|null} */
  keydownListener: null,
  /** Un changement de langue est en cours : un second toucher attend */
  changing: false,

  /**
   * Ouvre l'écran ; le focus va à la langue en cours
   * @param {Element|null} [opener] - Bouton qui l'ouvre, où le focus reviendra
   */
  open(opener = document.activeElement) {
    if (this.isOpen) return;
    if (!this.element) this.element = this._build();
    this.render();
    this.returnFocusTo = opener;
    this.element.hidden = false;
    this.isOpen = true;
    document.body.style.overflow = 'hidden';
    this.keydownListener ??= event => this.handleKeydown(event);
    document.addEventListener('keydown', this.keydownListener, true);
    const options = this.options();
    (options.find(option => option.hasAttribute('aria-current')) ?? options.at(0))?.focus();
  },

  /** Ferme l'écran et rend le focus au bouton qui l'a ouvert */
  close() {
    if (!this.isOpen || !this.element) return;
    this.element.hidden = true;
    this.isOpen = false;
    document.removeEventListener('keydown', this.keydownListener, true);
    document.body.style.overflow = '';
    returnFocus(this.returnFocusTo);
    this.returnFocusTo = null;
  },

  /**
   * Refait les deux listes : la langue en cours et les noms traduits ont pu changer
   */
  render() {
    if (!this.element) return;
    // Les textes du bloc de la voix suivent la langue du jeu (repli : le texte déjà posé)
    for (const node of this.element.querySelectorAll('[data-voice-text]')) {
      node.textContent = label(node.dataset.voiceText, node.textContent);
    }
    const current = currentLanguage();
    // Les langues de l'appareil dans l'ordre de ses préférences, les autres dans celui du jeu
    const onDevice = deviceLanguages();
    const device = onDevice.map(code => gameLanguage(code));
    const offered = offeredLanguages();
    const others = offered.filter(language => !onDevice.includes(language.code));
    const body = this.element.querySelector('.language-screen-body');
    const list = languages => {
      const group = document.createElement('ul');
      group.className = 'language-list';
      group.append(...languages.map(language => buildOption(language, current)));
      return group;
    };
    // Aucune langue de l'appareil dans le jeu, ou toutes : une seule liste, sans titre
    if (device.length === 0 || others.length === 0) {
      body.replaceChildren(list(offered));
      return;
    }
    body.replaceChildren(
      buildHeading('language_device_heading', 'Langues de cet appareil'),
      list(device),
      buildHeading('language_other_heading', 'Autres langues'),
      list(others)
    );
  },

  /** @returns {HTMLButtonElement[]} Les langues proposées, dans l'ordre affiché */
  options() {
    return Array.from(this.element?.querySelectorAll(OPTION) ?? []);
  },

  /**
   * Le joueur a choisi : la langue change, puis l'écran se referme. Un échec (traduction
   * introuvable hors ligne) garde l'écran ouvert sur la langue en place.
   * @param {string} code
   */
  async choose(code) {
    if (this.changing) return;
    if (code === currentLanguage()) {
      this.close();
      return;
    }
    this.changing = true;
    try {
      // changeLanguage ne rejette pas : un échec garde la langue en place et rend false
      const changed = await changeLanguage(code);
      if (changed === false) this.render();
      else this.close();
    } finally {
      this.changing = false;
    }
  },

  /**
   * Clavier, écouté en phase de capture tant que l'écran est ouvert : Échap le ferme sans
   * atteindre le raccourci global, Tab reste dans l'écran, les flèches parcourent la liste.
   * @param {KeyboardEvent} event
   */
  handleKeydown(event) {
    if (!this.isOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (event.key === 'Tab') {
      this.trapTab(event);
      return;
    }
    if (STEPS.has(event.key)) this.moveFocus(event, STEPS.get(event.key));
  },

  /**
   * Tabulation circulaire entre le bouton de retour et les langues
   * @param {KeyboardEvent} event
   */
  trapTab(event) {
    const focusable = Array.from(this.element.querySelectorAll('button'));
    const first = focusable.at(0);
    const last = focusable.at(-1);
    const inside = this.element.contains(document.activeElement);
    let next = null;
    if (!inside) next = first;
    else if (event.shiftKey && document.activeElement === first) next = last;
    else if (!event.shiftKey && document.activeElement === last) next = first;
    if (!next) return;
    event.preventDefault();
    next.focus();
  },

  /**
   * Flèche haut ou bas : la langue voisine, sans sortir de la liste
   * @param {KeyboardEvent} event
   * @param {number} step
   */
  moveFocus(event, step) {
    const options = this.options();
    const at = options.indexOf(document.activeElement);
    if (at === -1) return;
    event.preventDefault();
    event.stopPropagation();
    options.at((at + step + options.length) % options.length)?.focus();
  },

  /** @returns {HTMLElement} L'écran, posé dans la page, fermé */
  _build() {
    const screen = document.createElement('div');
    screen.className = 'language-screen';
    screen.hidden = true;

    const scrim = document.createElement('div');
    scrim.className = 'language-screen-scrim';
    scrim.addEventListener('click', () => this.close());

    const panel = document.createElement('div');
    panel.className = 'language-screen-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', TITLE_ID);

    const bar = document.createElement('div');
    bar.className = 'language-screen-bar';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn btn-secondary icon-btn language-screen-back';
    back.setAttribute('aria-label', label('back_button', 'Retour'));
    back.dataset.translateAriaLabel = 'back_button';
    const arrow = createIcon('arrow-left');
    if (arrow) back.appendChild(arrow);
    back.addEventListener('click', () => this.close());
    const title = document.createElement('h2');
    title.id = TITLE_ID;
    title.className = 'language-screen-title';
    title.dataset.translate = 'language_selector_label';
    title.textContent = label('language_selector_label', 'Langue');
    bar.append(back, title);

    const body = document.createElement('div');
    body.className = 'language-screen-body';
    body.addEventListener('click', event => {
      const code = event.target instanceof Element && event.target.closest(OPTION)?.dataset.lang;
      if (code) void this.choose(code);
    });

    const voiceDownload = buildVoiceDownload();
    panel.append(bar, voiceDownload, body);
    screen.append(scrim, panel);
    document.body.appendChild(screen);
    // Dans l'appli, js/voice-download.js branche le bloc ; sur le site, personne n'écoute
    eventBus.emit('language-screen:built', { block: voiceDownload });
    return screen;
  },
};
