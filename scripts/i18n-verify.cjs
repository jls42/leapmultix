#!/usr/bin/env node
/*
 i18n-verify: scans code for getTranslation('...') and compares with assets/translations/*.json
 Outputs:
 - Missing keys per language
 - Unused keys per language (static heuristic)
 - Summary counts; exit 0 by default (use --strict to exit 1 on issues)
*/
const path = require('node:path');
const { LANGS } = require('./lib/languages.cjs');
const {
  loadTranslationKeys,
  collectUsedKeys,
  loadWhitelist,
  matchWhitelist,
} = require('./lib/i18n-keys.cjs');

function main() {
  const root = process.cwd();
  const transDir = path.join(root, 'assets', 'translations');
  const keys = loadTranslationKeys(transDir);
  const used = collectUsedKeys(root);
  const whitelist = loadWhitelist(path.join(root, 'scripts', 'i18n-whitelist.txt'));

  function computeMissing(lang) {
    const missing = [];
    for (const k of used) {
      if (matchWhitelist(k, whitelist)) continue;
      if (!keys[lang].has(k)) missing.push(k);
    }
    return missing.sort((a, b) => a.localeCompare(b));
  }
  function computeUnused(lang) {
    const unused = [];
    for (const k of keys[lang]) {
      if (matchWhitelist(k, whitelist)) continue;
      if (!used.has(k)) unused.push(k);
    }
    return unused.sort((a, b) => a.localeCompare(b));
  }

  const langs = LANGS;
  const missing = new Map(langs.map(lang => [lang, computeMissing(lang)]));
  const unused = new Map(langs.map(lang => [lang, computeUnused(lang)]));

  function print(lang) {
    console.log(`== ${lang.toUpperCase()} ==`);
    console.log(`Missing: ${missing.get(lang).length}`);
    if (missing.get(lang).length) console.log(missing.get(lang).slice(0, 50).join('\n'));
    console.log(`Unused: ${unused.get(lang).length}`);
    if (unused.get(lang).length) console.log(unused.get(lang).slice(0, 50).join('\n'));
  }
  langs.forEach(print);

  const strict = process.argv.includes('--strict');
  const issues = langs.reduce(
    (total, lang) => total + missing.get(lang).length + unused.get(lang).length,
    0
  );
  process.exit(strict && issues ? 1 : 0);
}

main();
