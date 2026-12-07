/**
 * Langues du jeu vues par les scripts : une langue = un fichier assets/translations/<code>.json.
 * Le français, langue de référence, vient en tête. La liste du jeu (js/core/languages.js) est
 * tenue égale à ces fichiers par tests-esm/core/languages.esm.test.mjs.
 */
const fs = require('node:fs');
const path = require('node:path');

const TRANSLATIONS_DIR = path.join(__dirname, '..', '..', 'assets', 'translations');
const REFERENCE = 'fr';

const codes = fs
  .readdirSync(TRANSLATIONS_DIR)
  .filter(file => /^[a-z]{2}\.json$/.test(file))
  .map(file => file.slice(0, 2))
  .sort((a, b) => a.localeCompare(b));

/** Toutes les langues, le français d'abord */
const LANGS = [REFERENCE, ...codes.filter(code => code !== REFERENCE)];
/** Les langues traduites depuis le français */
const OTHER_LANGS = LANGS.filter(code => code !== REFERENCE);

module.exports = { LANGS, OTHER_LANGS, REFERENCE, TRANSLATIONS_DIR };
