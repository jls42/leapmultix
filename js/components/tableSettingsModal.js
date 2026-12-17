/**
 * Modale de paramétrage des tables : jusqu'où elles vont, et celles à exclure
 * Une fenêtre de dialogue : titre, « Tables de 1 à 10 » ou « de 1 à 12 », puis interrupteur et
 * touches à bascule par table.
 * Échap ou le fond la ferment ; le focus y entre à l'ouverture et revient
 * au bouton d'origine à la fermeture.
 *
 * Ce qui s'affiche est ce qui s'applique : une table n'est barrée que si elle est
 * réellement retirée des jeux (interrupteur allumé). Toucher une table quand
 * l'interrupteur est coupé l'allume et retire cette table. La dernière table jouée ne
 * se retire pas : une phrase sous les tables dit pourquoi.
 *
 * Division jouée sans la multiplication : la limite seulement. Les tables retirées ne valent
 * pas pour elle (core/player-operations.js).
 */

import { TablePreferences } from '../core/tablePreferences.js';
import { UserManager } from '../userManager.js';
import { getTranslation } from '../utils-es6.js';
import { createSafeElement } from '../security-utils.js';
import { singleActivation } from '../ui-feedback.js';
import { createIcon, createPathIcon } from './icons.js';
import { playerOperators } from '../core/player-operations.js';
import {
  EXTENDED_MAX_TABLE,
  STANDARD_MAX_TABLE,
  TABLE_LIMITS,
  tablesUpTo,
} from '../core/table-limits.js';
import { returnFocus } from './confirm-dialog.js';
import eventBus from '../core/eventBus.js';

const TITLE_ID = 'table-settings-title';
const MESSAGE_ID = 'table-settings-message';
const FOCUSABLE_SELECTOR = 'button:not([disabled]), input:not([disabled])';
const REMOVAL_ID = 'table-settings-removal';

/**
 * Cette table est-elle la dernière encore jouée ? Les jeux ont besoin d'au moins une
 * table : sans elle, le premier jeu ouvert remettait le réglage à zéro sans rien dire.
 * @param {Set<number>} exclusions - Tables retirées
 * @param {number} table - Table touchée
 * @param {number} maxTable - Limite des tables du joueur
 * @returns {boolean}
 */
function isLastPlayedTable(exclusions, table, maxTable) {
  return !exclusions.has(table) && exclusions.size >= maxTable - 1;
}

/**
 * Icône « fermer » dessinée (deux traits), masquée aux lecteurs d'écran :
 * le bouton porte son nom accessible.
 * @returns {SVGSVGElement}
 */
function createCloseIcon() {
  return createPathIcon('M6 6l12 12M18 6L6 18');
}

export const TableSettingsModal = {
  modalElement: null,
  isOpen: false,
  returnFocusTo: null,
  keydownListener: null,

  /**
   * Ouvrir la modale
   */
  open() {
    if (this.isOpen) return;

    const currentUser = UserManager.getCurrentUser();
    if (!currentUser) {
      console.warn("⚠️ Pas d'utilisateur connecté");
      return;
    }

    this.create();
    this.show();
    this.loadCurrentState();
  },

  /**
   * Créer la modale
   */
  create() {
    if (this.modalElement) {
      return; // Déjà créée
    }

    const { modal, content } = this.buildModalShell();
    content.appendChild(this.buildHeaderSection());
    content.appendChild(this.buildLimitSection());
    const removal = createSafeElement('div', '', { id: REMOVAL_ID });
    removal.append(
      this.buildDescriptionSection(),
      this.buildToggleSection(),
      this.buildTablesGrid(),
      this.buildMessageSection(),
      this.buildStatusSection()
    );
    content.appendChild(removal);
    document.body.appendChild(modal);

    this.modalElement = modal;
  },

  /**
   * Crée la structure de base de la modale (conteneur + overlay + contenu)
   * @returns {{modal: HTMLElement, content: HTMLElement}}
   */
  buildModalShell() {
    const modal = createSafeElement('div', '', {
      class: 'table-settings-modal',
      id: 'table-settings-modal',
    });

    const overlay = createSafeElement('div', '', {
      class: 'modal-overlay',
    });
    overlay.addEventListener('click', () => this.close());

    const content = createSafeElement('div', '', {
      class: 'modal-content',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': TITLE_ID,
    });

    modal.appendChild(overlay);
    modal.appendChild(content);

    return { modal, content };
  },

  /**
   * Construit l'entête de la modale
   * @returns {HTMLElement}
   */
  buildHeaderSection() {
    const header = createSafeElement('div', '', {
      class: 'modal-header',
    });

    const title = createSafeElement('h2', '', {
      class: 'modal-title',
      id: TITLE_ID,
    });
    title.dataset.translate = 'table_settings_title';
    title.textContent = getTranslation('table_settings_title');

    const closeBtn = createSafeElement('button', '', {
      type: 'button',
      class: 'modal-close-btn',
    });
    closeBtn.dataset.translateAriaLabel = 'close_button';
    closeBtn.setAttribute('aria-label', getTranslation('close_button'));
    closeBtn.appendChild(createCloseIcon());
    closeBtn.addEventListener('click', () => this.close());

    header.appendChild(title);
    header.appendChild(closeBtn);

    return header;
  },

  /**
   * Jusqu'où vont les tables : deux touches, une seule enfoncée, comme les opérations de
   * l'accueil. L'Aventure garde ses dix tables : une phrase le dit quand c'est 12.
   * @returns {HTMLElement}
   */
  buildLimitSection() {
    const section = createSafeElement('div', '', { class: 'table-limit' });
    const options = createSafeElement('div', '', { class: 'table-limit-options' });
    for (const max of TABLE_LIMITS) {
      const btn = createSafeElement('button', '', { type: 'button', class: 'table-limit-btn' });
      btn.dataset.tableLimit = String(max);
      // Le texte se pose à l'ouverture (renderLimit), dans la langue du moment
      btn.append(
        createSafeElement('span', ''),
        createIcon('check', { className: 'table-limit-check' })
      );
      btn.addEventListener(
        'click',
        singleActivation(() => this.selectLimit(max))
      );
      options.appendChild(btn);
    }
    // Toujours là, vide à 10 : un lecteur d'écran n'annonce que ce qui change dans une zone
    // qu'il connaît déjà
    const hint = createSafeElement('p', '', { class: 'table-limit-hint', 'aria-live': 'polite' });
    section.append(options, hint);
    return section;
  },

  /**
   * Choisir jusqu'où vont les tables
   * @param {number} max - 10 ou 12
   */
  selectLimit(max) {
    const currentUser = UserManager.getCurrentUser();
    if (!currentUser || TablePreferences.getMaxTable(currentUser) === max) return;
    TablePreferences.setMaxTable(currentUser, max);
    this.loadCurrentState();
  },

  /** Touche enfoncée, phrase sur l'Aventure, tables affichées : selon la limite du joueur */
  renderLimit() {
    const maxTable = TablePreferences.getMaxTable(UserManager.getCurrentUser());
    const extended = maxTable > STANDARD_MAX_TABLE;
    const operators = playerOperators();
    this.modalElement.querySelectorAll('.table-limit-btn').forEach(btn => {
      const max = Number(btn.dataset.tableLimit);
      btn.querySelector('span').textContent = getTranslation('table_limit_option', { max });
      btn.setAttribute('aria-pressed', String(max === maxTable));
    });
    // L'Aventure n'a de tables qu'en multiplication
    this.modalElement.querySelector('.table-limit-hint').textContent =
      extended && operators.includes('×') ? getTranslation('table_limit_adventure') : '';
    this.modalElement.querySelector('.tables-grid').classList.toggle('is-extended', extended);
    this.modalElement.querySelectorAll('.table-btn').forEach(btn => {
      btn.hidden = Number(btn.dataset.table) > maxTable;
    });
    document.getElementById(REMOVAL_ID).hidden = !operators.includes('×');
  },

  /**
   * Construit la description introductive de la modale
   * @returns {HTMLElement}
   */
  buildDescriptionSection() {
    const description = createSafeElement('p', '', {
      class: 'modal-description',
    });
    description.dataset.translate = 'table_settings_description';
    description.textContent = getTranslation('table_settings_description');
    return description;
  },

  /**
   * Construit le bloc de bascule (toggle) principal.
   * Le libellé visible nomme la case (pas d'aria-label figé en français).
   * @returns {HTMLElement}
   */
  buildToggleSection() {
    const toggleContainer = createSafeElement('div', '', {
      class: 'toggle-container',
    });

    const toggleLabel = createSafeElement('label', '', {
      class: 'toggle-label',
    });

    const toggleInput = createSafeElement('input', '', {
      type: 'checkbox',
      id: 'global-exclusion-toggle',
      class: 'toggle-input',
      role: 'switch',
    });
    toggleInput.addEventListener('change', e => this.handleToggleChange(e.target.checked));

    const toggleText = createSafeElement('span', '', {
      class: 'toggle-text',
    });
    toggleText.dataset.translate = 'global_exclusion_enable';
    toggleText.textContent = getTranslation('global_exclusion_enable');

    toggleLabel.appendChild(toggleInput);
    toggleLabel.appendChild(toggleText);
    toggleContainer.appendChild(toggleLabel);
    return toggleContainer;
  },

  /**
   * Crée la grille de boutons pour sélectionner les tables
   * @returns {HTMLElement}
   */
  buildTablesGrid() {
    const gridContainer = createSafeElement('div', '', {
      class: 'tables-grid',
      id: 'tables-grid',
      role: 'group',
      'aria-labelledby': TITLE_ID,
    });

    for (const i of tablesUpTo(EXTENDED_MAX_TABLE)) {
      const btn = createSafeElement('button', '', {
        type: 'button',
        class: 'table-btn',
      });
      btn.dataset.table = i;
      btn.textContent = i;
      btn.setAttribute('aria-label', getTranslation('table_label_n', { table: i }));
      btn.setAttribute('aria-pressed', 'false');
      // Entrée déclenche deux clics (gestionnaires globaux) : la bascule s'annulait
      btn.addEventListener(
        'click',
        singleActivation(() => this.toggleTable(i))
      );
      gridContainer.appendChild(btn);
    }
    return gridContainer;
  },

  /**
   * Phrase sous les tables quand l'enfant veut retirer la dernière : calme, à l'encre
   * normale, comme le prénom manquant
   * @returns {HTMLElement}
   */
  buildMessageSection() {
    const message = createSafeElement('p', '', {
      class: 'table-settings-message',
      id: MESSAGE_ID,
      role: 'alert',
    });
    message.dataset.translate = 'table_settings_keep_one';
    message.hidden = true;
    return message;
  },

  /**
   * Dit pourquoi la table touchée reste jouée, et relie la phrase à sa touche
   * @param {number} table
   */
  showKeepOneTable(table) {
    const message = document.getElementById(MESSAGE_ID);
    if (!message) return;
    message.textContent = getTranslation('table_settings_keep_one');
    message.hidden = false;
    this.modalElement
      ?.querySelector(`.table-btn[data-table="${table}"]`)
      ?.setAttribute('aria-describedby', MESSAGE_ID);
  },

  /** Une table redevient jouable, ou la fenêtre se rouvre : la phrase s'efface */
  clearKeepOneTable() {
    const message = document.getElementById(MESSAGE_ID);
    if (message) message.hidden = true;
    this.modalElement?.querySelectorAll('.table-btn[aria-describedby]').forEach(btn => {
      btn.removeAttribute('aria-describedby');
    });
  },

  /**
   * Construit le bloc affichant les tables exclues
   * @returns {HTMLElement}
   */
  buildStatusSection() {
    const statusContainer = createSafeElement('p', '', {
      class: 'exclusion-status',
      id: 'exclusion-status',
      'aria-live': 'polite',
    });
    statusContainer.hidden = true;

    const statusLabel = createSafeElement('span', '');
    statusLabel.dataset.translate = 'excluded_tables_label';
    statusLabel.textContent = getTranslation('excluded_tables_label');

    const statusList = createSafeElement('strong', '', {
      id: 'excluded-tables-list',
      class: 'excluded-list',
    });

    statusContainer.appendChild(statusLabel);
    statusContainer.appendChild(document.createTextNode(' '));
    statusContainer.appendChild(statusList);
    return statusContainer;
  },

  /**
   * Éléments focalisables de la fenêtre, dans l'ordre
   * @returns {HTMLElement[]}
   */
  getFocusableElements() {
    const content = this.modalElement?.querySelector('.modal-content');
    if (!content) return [];
    return [...content.querySelectorAll(FOCUSABLE_SELECTOR)].filter(el => !el.closest('[hidden]'));
  },

  /**
   * Clavier (écouté en phase de capture pendant que la fenêtre est ouverte) :
   * Échap ferme la fenêtre sans atteindre le raccourci global qui ramène au
   * choix du profil ; Tab reste dans la fenêtre.
   * @param {KeyboardEvent} e
   */
  handleKeydown(e) {
    if (!this.isOpen) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
      return;
    }

    if (e.key === 'Tab') this.trapTab(e);
  },

  /**
   * Tabulation circulaire : du dernier élément on revient au premier, et
   * inversement avec Maj.
   * @param {KeyboardEvent} e
   */
  trapTab(e) {
    const focusable = this.getFocusableElements();
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    const cible = e.shiftKey && document.activeElement === first ? last : null;
    const suite = !e.shiftKey && document.activeElement === last ? first : cible;
    if (!suite) return;
    e.preventDefault();
    suite.focus();
  },

  /**
   * Afficher la modale
   */
  show() {
    if (this.modalElement) {
      this.returnFocusTo = document.activeElement;
      this.modalElement.classList.add('visible');
      this.isOpen = true;
      // Désactiver le scroll de la page
      document.body.style.overflow = 'hidden';
      if (!this.keydownListener) {
        this.keydownListener = e => this.handleKeydown(e);
      }
      document.addEventListener('keydown', this.keydownListener, true);
      // Le focus entre dans la fenêtre (le bouton Fermer, premier élément)
      this.getFocusableElements()[0]?.focus({ preventScroll: true });
    }
  },

  /**
   * Fermer la modale
   */
  close() {
    if (this.modalElement) {
      this.modalElement.classList.remove('visible');
      this.isOpen = false;
      if (this.keydownListener) {
        document.removeEventListener('keydown', this.keydownListener, true);
      }
      // Réactiver le scroll de la page
      document.body.style.overflow = '';
      // Rendre le focus au bouton qui a ouvert la fenêtre (au bouton ☰ si son menu s'est refermé)
      returnFocus(this.returnFocusTo);
      this.returnFocusTo = null;
    }
  },

  /**
   * Charger l'état actuel depuis les données utilisateur
   */
  loadCurrentState() {
    const currentUser = UserManager.getCurrentUser();
    if (!currentUser) return;

    // Mettre à jour le toggle
    const toggleInput = document.getElementById('global-exclusion-toggle');
    if (toggleInput) {
      toggleInput.checked = TablePreferences.isGlobalEnabled(currentUser);
    }

    // Mettre à jour la limite, les boutons de tables et l'indicateur
    this.renderLimit();
    this.clearKeepOneTable();
    this.renderTables();
    this.updateStatusDisplay();
  },

  /**
   * Touches des tables : barrée et enfoncée (aria-pressed) seulement si la table est
   * réellement retirée des jeux. Interrupteur coupé : aucune table n'est retirée, la
   * sélection enregistrée revient quand on le rallume.
   */
  renderTables() {
    const currentUser = UserManager.getCurrentUser();
    if (!currentUser || !this.modalElement) return;

    const enabled = TablePreferences.isGlobalEnabled(currentUser);
    const exclusions = new Set(enabled ? TablePreferences.getGlobalExclusions(currentUser) : []);

    this.modalElement.querySelectorAll('.table-btn').forEach(btn => {
      const isExcluded = exclusions.has(Number(btn.dataset.table));
      btn.classList.toggle('excluded', isExcluded);
      btn.setAttribute('aria-pressed', String(isExcluded));
    });
  },

  /**
   * Gérer le changement du toggle
   */
  handleToggleChange(enabled) {
    const currentUser = UserManager.getCurrentUser();
    if (!currentUser) return;

    TablePreferences.setGlobalEnabled(currentUser, enabled);
    this.clearKeepOneTable();
    this.renderTables();
    this.updateStatusDisplay();
    eventBus.emit('tablePreferences:changed');
  },

  /**
   * Basculer l'exclusion d'une table. Interrupteur coupé : aucune table n'était
   * barrée, donc la sélection repart de cette seule table et l'interrupteur s'allume.
   */
  toggleTable(table) {
    const currentUser = UserManager.getCurrentUser();
    if (!currentUser) return;

    const wasEnabled = TablePreferences.isGlobalEnabled(currentUser);
    const exclusions = new Set(wasEnabled ? TablePreferences.getGlobalExclusions(currentUser) : []);

    if (isLastPlayedTable(exclusions, table, TablePreferences.getMaxTable(currentUser))) {
      this.showKeepOneTable(table);
      return;
    }
    this.clearKeepOneTable();

    if (exclusions.has(table)) {
      exclusions.delete(table);
    } else {
      exclusions.add(table);
    }

    // Sauvegarder
    const updated = Array.from(exclusions).sort((a, b) => a - b);
    TablePreferences.setGlobalExclusions(currentUser, updated);

    if (!wasEnabled) {
      TablePreferences.setGlobalEnabled(currentUser, true);
      const toggleInput = document.getElementById('global-exclusion-toggle');
      if (toggleInput) toggleInput.checked = true;
    }

    // Mettre à jour l'UI
    this.renderTables();
    this.updateStatusDisplay();
    eventBus.emit('tablePreferences:changed');
  },

  /**
   * Mettre à jour l'indicateur d'état
   */
  updateStatusDisplay() {
    const currentUser = UserManager.getCurrentUser();
    if (!currentUser) return;

    const statusContainer = document.getElementById('exclusion-status');
    const statusList = document.getElementById('excluded-tables-list');
    const enabled = TablePreferences.isGlobalEnabled(currentUser);
    const exclusions = TablePreferences.getGlobalExclusions(currentUser);

    if (statusContainer && statusList) {
      if (enabled && exclusions.length > 0) {
        statusList.textContent = [...exclusions].sort((a, b) => a - b).join(', ');
        statusContainer.hidden = false;
      } else {
        statusContainer.hidden = true;
      }
    }
  },
};

export default TableSettingsModal;
