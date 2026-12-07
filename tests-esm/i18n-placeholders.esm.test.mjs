import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import { formatMessage, messageArguments } from '../js/core/message-format.js';
import { GAME_LANGS } from './helpers/languages.mjs';

// Les paramètres d'un message sont les mêmes dans toutes les langues. Les noms sont lus
// par le formateur du jeu : « {n, plural, one {# boîte} other {# boîtes}} » compte pour
// « n », et ses branches ne sont pas prises pour des paramètres.

const LANGS = GAME_LANGS;

function flatten(obj, prefix = '', acc = {}) {
  for (const [key, value] of Object.entries(obj || {})) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) flatten(value, path, acc);
    else acc[path] = value;
  }
  return acc;
}

/** Paramètres d'une valeur : une chaîne, ou toutes les variantes d'un tableau */
function argumentsOf(value) {
  const texts = Array.isArray(value) ? value : [value];
  const names = new Set(texts.flatMap(text => messageArguments(String(text ?? ''))));
  return [...names].sort((a, b) => a.localeCompare(b));
}

describe('i18n : paramètres des messages', () => {
  const locales = Object.fromEntries(
    LANGS.map(lang => [
      lang,
      flatten(JSON.parse(fs.readFileSync(`assets/translations/${lang}.json`, 'utf8'))),
    ])
  );

  test('chaque message a les mêmes paramètres dans toutes les langues', () => {
    const mismatches = [];
    for (const key of Object.keys(locales.fr)) {
      const reference = argumentsOf(locales.fr[key]);
      for (const lang of LANGS.filter(code => code !== 'fr')) {
        const other = argumentsOf(locales[lang][key]);
        if (JSON.stringify(other) !== JSON.stringify(reference)) {
          mismatches.push(`${key} : fr ${reference.join(',')} ≠ ${lang} ${other.join(',')}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  // Phrases courtes bâties autour d'un nombre : le jeu met ce nombre en valeur ou l'attache
  // à ses voisins, il doit donc y être écrit en chiffres, une seule fois, à tout compte
  // (chaque langue a ses catégories de pluriel : 1, 2, 3, 5, 11, 21, 100, 101…)
  test.each(LANGS)('%s : les phrases à nombre écrivent leur nombre une fois', lang => {
    const counts = [1, 2, 3, 4, 5, 7, 11, 12, 20, 21, 22, 100, 101, 102, 111, 1000, 5000];
    const keys = [
      ['arcade_final_score', 'score'],
      ['division_items_to_share', 'n'],
      ['division_share_in_groups', 'n'],
      ['division_group_n', 'n'],
      ['division_per_group', 'n'],
    ];
    const wrong = [];
    for (const [key, name] of keys) {
      for (const count of counts) {
        const text = formatMessage(locales[lang][key], { [name]: count }, lang);
        const numbers = text.match(/\d+/g) ?? [];
        if (numbers.length !== 1 || numbers[0] !== String(count) || /[{}#]/.test(text)) {
          wrong.push(`${key} (${count}) : ${text}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  test('les énoncés au pluriel gardent leurs deux paramètres', () => {
    expect(argumentsOf(locales.fr.problem_templates)).toEqual(['num', 'table']);
    expect(argumentsOf(locales.en.problem_templates_addition)).toEqual(['a', 'b']);
  });
});
