import { describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import { formatMessage, messageArguments, pluralCategory } from '../../js/core/message-format.js';
import { GAME_LANGS } from '../helpers/languages.mjs';

const BOITES = '{n, plural, one {# boîte} other {# boîtes}}';

function readTranslations(lang) {
  return JSON.parse(fs.readFileSync(`assets/translations/${lang}.json`, 'utf8'));
}

describe('core/message-format', () => {
  describe('pluralCategory', () => {
    it('suit les règles de chaque langue : 0 est au singulier en français seulement', () => {
      expect(pluralCategory(0, 'fr')).toBe('one');
      expect(pluralCategory(1, 'fr')).toBe('one');
      expect(pluralCategory(2, 'fr')).toBe('other');
      expect(pluralCategory(0, 'en')).toBe('other');
      expect(pluralCategory(1, 'en')).toBe('one');
      expect(pluralCategory(1, 'es')).toBe('one');
      expect(pluralCategory(21, 'es')).toBe('other');
    });

    it('garde ces règles sans Intl.PluralRules', () => {
      const original = Intl.PluralRules;
      Intl.PluralRules = undefined;
      try {
        // Langues encore jamais demandées : aucune règle en cache
        expect(pluralCategory(0, 'fr-CA')).toBe('one');
        expect(pluralCategory(0, 'en-GB')).toBe('other');
        expect(pluralCategory(1, 'es-MX')).toBe('one');
      } finally {
        Intl.PluralRules = original;
      }
    });
  });

  describe('formatMessage', () => {
    it('remplace chaque paramètre, même répété', () => {
      expect(formatMessage('{a} + {b} = {a}', { a: 2, b: 3 })).toBe('2 + 3 = 2');
    });

    it('laisse tel quel un paramètre absent', () => {
      expect(formatMessage('Bonjour {name} !', {})).toBe('Bonjour {name} !');
    });

    it('accorde au singulier et au pluriel, selon la langue', () => {
      expect(formatMessage(BOITES, { n: 1 }, 'fr')).toBe('1 boîte');
      expect(formatMessage(BOITES, { n: 0 }, 'fr')).toBe('0 boîte');
      expect(formatMessage(BOITES, { n: 7 }, 'fr')).toBe('7 boîtes');
      expect(formatMessage('{n, plural, one {# box} other {# boxes}}', { n: 0 }, 'en')).toBe(
        '0 boxes'
      );
    });

    it('préfère une valeur exacte à la catégorie', () => {
      const template = '{n, plural, =0 {aucun ballon} one {# ballon} other {# ballons}}';
      expect(formatMessage(template, { n: 0 }, 'fr')).toBe('aucun ballon');
      expect(formatMessage(template, { n: 1 }, 'fr')).toBe('1 ballon');
    });

    it('remplit les paramètres écrits dans une branche', () => {
      const template = '{n, plural, one {# bille pour {who}} other {# billes pour {who}}}';
      expect(formatMessage(template, { n: 2, who: 'Léa' }, 'fr')).toBe('2 billes pour Léa');
    });

    it('donne à chaque pluriel imbriqué son propre #', () => {
      const template =
        '{b, plural, one {# oiseau {a, plural, one {rejoint # ami} other {rejoint # amis}}} other {# oiseaux}}';
      expect(formatMessage(template, { a: 3, b: 1 }, 'fr')).toBe('1 oiseau rejoint 3 amis');
    });

    it('ne relit jamais une valeur insérée comme un gabarit', () => {
      expect(formatMessage('{x} et {n, plural, other {# fois}}', { x: '{n}', n: '#{x}' })).toBe(
        '{n} et #{x} fois'
      );
    });

    it('rend tel quel un gabarit mal formé', () => {
      expect(formatMessage('reste {n', { n: 1 })).toBe('reste {n');
      expect(formatMessage('{n, plural, one {x}', { n: 1 })).toBe('{n, plural, one {x}');
      expect(formatMessage('{n, plural, bizarre {x}}', { n: 1 })).toBe('{n, plural, bizarre {x}}');
      expect(formatMessage('{n, plural, one {x}}', { n: 5 }, 'fr')).toBe('{n, plural, one {x}}');
    });

    it('garde en coréen la particule de thème que le nombre demande', () => {
      const short = expression => formatMessage('{expression}(는/은)?', { expression }, 'ko');
      // Lecture finie par une voyelle (이, 사, 오, 구) : 는 ; par une consonne : 은
      expect(['14 더하기 19', '6 곱하기 2', '8 빼기 4', '20 나누기 5'].map(short)).toEqual([
        '14 더하기 19는?',
        '6 곱하기 2는?',
        '8 빼기 4는?',
        '20 나누기 5는?',
      ]);
      expect(
        ['6 곱하기 7', '43 빼기 13', '9 더하기 1', '40 빼기 30', '5 빼기 5', '2 빼기 2'].map(short)
      ).toEqual([
        '6 곱하기 7은?',
        '43 빼기 13은?',
        '9 더하기 1은?',
        '40 빼기 30은?',
        '5 빼기 5는?',
        '2 빼기 2는?',
      ]);
      expect(short('3 빼기 3')).toBe('3 빼기 3은?');
      expect(short('10 빼기 10')).toBe('10 빼기 10은?');
    });

    it('garde en coréen la particule que le nombre demande', () => {
      const gap = '{a} 곱하기 얼마가 {result}(와/과) 같을까요?';
      const particle = result => formatMessage(gap, { a: 8, result }, 'ko').split(' ').at(-2);
      // Lecture finie par une voyelle (이, 사, 오, 구) : 와 ; par une consonne : 과
      expect([2, 4, 5, 9, 12, 32].map(particle)).toEqual([
        '2와',
        '4와',
        '5와',
        '9와',
        '12와',
        '32와',
      ]);
      expect([0, 1, 3, 6, 7, 8, 10, 30, 31, 100].map(particle)).toEqual([
        '0과',
        '1과',
        '3과',
        '6과',
        '7과',
        '8과',
        '10과',
        '30과',
        '31과',
        '100과',
      ]);
      // Une autre langue, ou une parenthèse qui ne suit pas un nombre, reste telle quelle
      expect(formatMessage('{n}(와/과)', { n: 32 }, 'fr')).toBe('32(와/과)');
      expect(formatMessage('사과(와/과) 배', {}, 'ko')).toBe('사과(와/과) 배');
    });

    it('accepte un texte vide ou des paramètres absents', () => {
      expect(formatMessage(undefined)).toBe('');
      expect(formatMessage('sans accolade', null)).toBe('sans accolade');
    });
  });

  describe('messageArguments', () => {
    it('liste les paramètres, pluriels et branches compris, sans les sélecteurs', () => {
      expect(messageArguments('{b} puis {a}')).toEqual(['a', 'b']);
      expect(messageArguments(`${BOITES} pour {who} et {n}`)).toEqual(['n', 'who']);
      expect(messageArguments('{n, plural, one {# box} other {{x} boxes}}')).toEqual(['n', 'x']);
      expect(messageArguments('Only one {item} left')).toEqual(['item']);
    });
  });

  describe('énoncés traduits', () => {
    const LANGS = GAME_LANGS;
    const KEYS = [
      'problem_templates',
      'problem_templates_addition',
      'problem_templates_subtraction',
    ];

    it.each(LANGS)('%s : aucun énoncé ne garde d’accolade, au singulier comme au pluriel', lang => {
      const translations = readTranslations(lang);
      for (const key of KEYS) {
        for (const template of translations[key]) {
          for (const n of [1, 2, 11]) {
            const params = { table: n, num: n, a: n, b: n };
            expect(formatMessage(template, params, lang)).not.toMatch(/[{}#]/);
          }
        }
      }
    });

    it('accorde les énoncés au singulier dans les trois langues', () => {
      const [fr, en, es] = LANGS.map(readTranslations);
      expect(formatMessage(fr.problem_templates[0], { table: 7, num: 1 }, 'fr')).toBe(
        "Si j'ai 1 boîte de 7 pommes, combien de pommes ai-je\u00a0?"
      );
      expect(formatMessage(en.problem_templates[1], { table: 1, num: 8 }, 'en')).toBe(
        'There is 1 group of 8 children. How many children in total?'
      );
      expect(formatMessage(es.problem_templates_subtraction[1], { a: 5, b: 1 }, 'es')).toBe(
        'Hay 5 globos y 1 explota. ¿Cuántos globos quedan?'
      );
    });
  });
});
