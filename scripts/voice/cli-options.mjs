// Options de la ligne de commande des scripts de la voix, lues d'après une table : option
// → clé du résultat et genre de valeur (drapeau, texte, chemin, entier). Lecture stricte :
// une option inconnue, une valeur manquante ou un nombre mal écrit arrêtent le script,
// jamais d'option ignorée ni de NaN en silence. Les listes d'empreintes passées en fichier
// (--redo, --keys, --compare) se lisent ici aussi, avec la même rigueur.

import fs from 'node:fs';
import path from 'node:path';

/** Entier ≥ min, sans quoi l'option est refusée (pas de NaN silencieux) */
export function wholeNumber(value, option, min = 0) {
  if (!/^\d+$/.test(String(value ?? '')) || Number(value) < min) {
    throw new Error(`${option} attend un entier ≥ ${min} (reçu : ${value ?? 'rien'})`);
  }
  return Number(value);
}

/** Code de langue à deux lettres, sans quoi --lang est refusé */
export function assertLangCode(lang) {
  if (!/^[a-z]{2}$/.test(lang ?? '')) throw new Error('--lang attend un code (fr, en, es)');
}

/** Valeur d'une option : absente, ou remplacée par l'option suivante, elle manque */
function presentValue(value, option) {
  if (value === undefined || value.startsWith('--'))
    throw new Error(`Valeur manquante : ${option}`);
  return value;
}

/** Drapeau : sa présence vaut true */
export const flagOption = key => ({ key });

/** Option suivie d'un texte, gardé tel quel */
export const valueOption = key => ({ key, read: presentValue });

/** Option suivie d'un chemin, rendu absolu */
export const pathOption = key => ({
  key,
  read: (value, option) => path.resolve(presentValue(value, option)),
});

/** Option suivie d'un entier ≥ min ; une valeur absente est refusée comme un nombre mal écrit */
export const integerOption = (key, min = 0) => ({
  key,
  read: (value, option) => wholeNumber(value, option, min),
});

/**
 * Lit les options d'après leur table ; une option donnée deux fois garde sa dernière valeur
 * @param {string[]} argv
 * @param {Object<string, {key: string, read?: Function}>} table - option → sa lecture
 *   (flagOption, valueOption, pathOption, integerOption)
 * @param {Object} [defaults] - valeurs par défaut, remplacées par les options données
 * @returns {Object}
 */
export function parseOptions(argv, table, defaults = {}) {
  const args = { ...defaults };
  const rest = [...argv];
  while (rest.length) {
    const option = rest.shift();
    // Seules les options de la table : « constructor » ou « __proto__ » restent inconnues
    if (!Object.hasOwn(table, option)) throw new Error(`Option inconnue : ${option}`);
    const { key, read } = table[option];
    args[key] = read ? read(rest.shift(), option) : true;
  }
  return args;
}

/**
 * Un chemin reçu par une option de la commande existe-t-il ? Pour un interpréteur (--python,
 * --cohere) ou un fichier du dépôt des voix (--out), avant de le lancer ou de le lire.
 * @param {string} file - Chemin rendu absolu par pathOption, ou bâti sous lui
 * @returns {boolean}
 */
export function optionPathExists(file) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- chemin choisi par qui lance la commande (option --python, --cohere ou --out, rendu absolu par pathOption) : on teste seulement sa présence, rien n'est lu ni écrit ici
  return fs.existsSync(file);
}

/** Empreinte d'un clip (voiceKey : cyrb53 en base 36, 11 caractères au plus) */
const CLIP_KEY = /^[0-9a-z]{1,11}$/;

/**
 * Empreintes d'un fichier, séparées par des blancs (une par ligne) ; sans fichier, aucune.
 * Une empreinte mal formée arrête le script : elle sert à nommer des fichiers.
 * @param {string} [file]
 * @returns {string[]}
 */
export function readKeyList(file) {
  if (!file) return [];
  const keys = fs.readFileSync(file, 'utf8').split(/\s+/).filter(Boolean);
  const invalid = keys.find(key => !CLIP_KEY.test(key));
  if (invalid !== undefined) throw new Error(`Empreinte invalide dans ${file} : ${invalid}`);
  return keys;
}
