/**
 * @jest-environment node
 */
/* eslint-env jest, node */
/**
 * Texte dit par la voix enregistrée (scripts/voice/said-text.mjs) : les nombres en 1
 * s'accordent avec le nom qui les suit, l'espagnol dit tous ses nombres en lettres, la liste
 * des mots qui suivent un nombre correspond exactement au corpus, et chaque texte imposé vise
 * une phrase du corpus.
 */
import fs from 'node:fs';
import { describe, test, expect } from '@jest/globals';
import {
  SAID_OVERRIDES,
  WORDS_AFTER_NUMBERS,
  hasAgreement,
  saidText,
  unknownOwnSaidTexts,
  unknownSaidWords,
  voiceSaidText,
  wordsAfterNumbers,
} from '../../scripts/voice/said-text.mjs';
import { buildCorpus } from '../../scripts/voice/corpus.mjs';

describe('Texte dit : accord des nombres en 1', () => {
  test.each([
    ['Combien font 1 fois 7\u00a0?', 'Combien font une fois 7\u00a0?'],
    ['1 fois combien égale 7\u00a0?', 'une fois combien égale 7\u00a0?'],
    ['7 fois 1 égale 7', '7 fois 1 égale 7'],
    ['Si j’ai 1 boîte de 21 pommes', 'Si j’ai une boîte de vingt et une pommes'],
    [
      '31 billes, 41 cases, 51 pommes, 61 billes',
      'trente et une billes, quarante et une cases, cinquante et une pommes, soixante et une billes',
    ],
    ['81 cases', 'quatre-vingt-une cases'],
    ['101 pommes et 121 billes', 'cent une pommes et cent vingt et une billes'],
    ['11 boîtes, 71 pommes, 91 billes', '11 boîtes, 71 pommes, 91 billes'],
    ['1 oiseau, puis 1 autre oiseau arrive', '1 oiseau, puis 1 autre oiseau arrive'],
    ['Raté ! La bonne réponse est 21.', 'Raté ! La bonne réponse est 21.'],
  ])('fr : %s', (text, said) => {
    expect(saidText(text, 'fr')).toBe(said);
  });

  test.each([
    ['Si tengo 1 caja de 21 manzanas', 'Si tengo una caja de veintiuna manzanas'],
    ['Hay 21 grupos de 1 niño', 'Hay veintiún grupos de un niño'],
    ['31 canicas y 71 globos', 'treinta y una canicas y setenta y un globos'],
    ['101 casillas, 121 saltos', 'ciento una casillas, ciento veintiún saltos'],
    ['11 cajas', 'once cajas'],
    ['¿Cuánto es 1 por 7?', '¿Cuánto es uno por siete?'],
    ['Hay 1 globo y 1 explota.', 'Hay un globo y uno explota.'],
  ])('es : %s', (text, said) => {
    expect(saidText(text, 'es')).toBe(said);
  });

  test('en : rien ne change', () => {
    expect(saidText('What is 1 times 7? 21 apples', 'en')).toBe('What is 1 times 7? 21 apples');
  });
});

describe('Texte dit : en espagnol, les nombres en lettres', () => {
  test.each([
    ['7 por 8 es igual a 54', 'siete por ocho es igual a cincuenta y cuatro'],
    ['¿90 dividido entre cuánto es 9?', '¿noventa dividido entre cuánto es nueve?'],
    [
      '¡Fallaste! La respuesta correcta es 56.',
      '¡Fallaste! La respuesta correcta es cincuenta y seis.',
    ],
    ['Tabla del 7', 'Tabla del siete'],
    ['Tengo 16 caramelos y me como 3.', 'Tengo dieciséis caramelos y me como tres.'],
    [
      '0, 15, 16, 21, 22, 30, 44, 99',
      'cero, quince, dieciséis, veintiuno, veintidós, treinta, cuarenta y cuatro, noventa y nueve',
    ],
    [
      '100, 101, 110, 121, 144, 200, 999',
      'cien, ciento uno, ciento diez, ciento veintiuno, ciento cuarenta y cuatro, doscientos, novecientos noventa y nueve',
    ],
    [
      '1000, 1001, 1100, 1250, 2213, 7041',
      'mil, mil uno, mil cien, mil doscientos cincuenta, dos mil doscientos trece, siete mil cuarenta y uno',
    ],
    ['2213 es divisible entre 3', 'dos mil doscientos trece es divisible entre tres'],
    ['Año 12026', 'Año 12026'],
  ])('%s', (text, said) => {
    expect(saidText(text, 'es')).toBe(said);
  });

  test('aucun chiffre ne reste dans le texte dit d’une phrase du corpus espagnol', () => {
    const left = buildCorpus('es')
      .map(phrase => saidText(phrase.text, 'es'))
      .filter(said => /\d/.test(said));
    expect(left).toEqual([]);
  });

  test.each([
    ['fr', 'Combien font 1 fois 7 ?', true],
    ['fr', '7 fois 8 égale 54', false],
    ['es', 'Si tengo 1 caja de 10 manzanas', true],
    ['es', 'Hay 21 grupos de 5 niños', true],
    ['es', '7 por 8 es igual a 54', false],
    ['es', '¿Cuánto es 1 por 7?', false],
    ['en', 'What is 1 times 7? 21 apples', false],
  ])('%s : « %s » porte un accord en genre : %s', (lang, text, expected) => {
    expect(hasAgreement(text, lang)).toBe(expected);
  });

  test('le français et l’anglais gardent leurs chiffres', () => {
    expect(saidText('7 fois 8 égale 54', 'fr')).toBe('7 fois 8 égale 54');
    expect(saidText('7 times 8 equals 54', 'en')).toBe('7 times 8 equals 54');
  });
});

describe('Texte dit : en portugais du Brésil, les nombres en lettres et l’accord de 1 et de 2', () => {
  // Phrase de speak() → texte envoyé à la voix. L'opération se lit avec le nombre seul, au
  // masculin ; devant un nom féminin, « um » et « dois » s'accordent, seuls ou en fin de nombre
  const SAID = new Map([
    ['7 vezes 8 é igual a 54', 'sete vezes oito é igual a cinquenta e quatro'],
    ['1 vezes 7?', 'um vezes sete?'],
    ['2 vezes 3 é igual a 6', 'dois vezes três é igual a seis'],
    ['Quanto é 21 dividido por 3?', 'Quanto é vinte e um dividido por três?'],
    ['Errou! A resposta certa é 56.', 'Errou! A resposta certa é cinquenta e seis.'],
    ['Tabuada do 7', 'Tabuada do sete'],
    ['Tenho 1 caixa com 2 maçãs', 'Tenho uma caixa com duas maçãs'],
    ['Há 21 grupos de 22 crianças', 'Há vinte e um grupos de vinte e duas crianças'],
    ['Há 2 pássaros e 12 caixas', 'Há dois pássaros e doze caixas'],
    ['0, 14, 16, 17, 19', 'zero, quatorze, dezesseis, dezessete, dezenove'],
    ['21, 22, 30, 44, 99', 'vinte e um, vinte e dois, trinta, quarenta e quatro, noventa e nove'],
    ['100, 101, 108, 121', 'cem, cento e um, cento e oito, cento e vinte e um'],
    ['200, 345', 'duzentos, trezentos e quarenta e cinco'],
    ['1000, 1005, 1100', 'mil, mil e cinco, mil e cem'],
    ['1250, 2213', 'mil duzentos e cinquenta, dois mil duzentos e treze'],
    ['2300, 7041', 'dois mil e trezentos, sete mil e quarenta e um'],
    ['Ano 12026', 'Ano 12026'],
  ]);

  test('chaque phrase donne son texte dit', () => {
    const got = new Map([...SAID.keys()].map(text => [text, saidText(text, 'pt')]));
    expect(got).toEqual(SAID);
  });

  test('aucun chiffre ne reste dans le texte dit du corpus portugais', () => {
    const said = buildCorpus('pt').map(phrase => saidText(phrase.text, 'pt'));
    expect(said.filter(text => /\d/.test(text))).toEqual([]);
  });

  test('accord en genre : devant un nom féminin seulement', () => {
    const agrees = text => hasAgreement(text, 'pt');
    expect(['Tenho 1 caixa com 10 maçãs', 'Há 10 grupos de 2 crianças'].map(agrees)).toEqual([
      true,
      true,
    ]);
    expect(['2 vezes 7 é igual a 14', 'Há 2 pássaros em um galho'].map(agrees)).toEqual([
      false,
      false,
    ]);
  });
});

describe('Texte dit : en indonésien, les nombres en lettres, sans accord', () => {
  const SAID = new Map([
    ['7 kali 8 sama dengan 54', 'tujuh kali delapan sama dengan lima puluh empat'],
    ['Berapa 21 dibagi 3?', 'Berapa dua puluh satu dibagi tiga?'],
    ['Tabel perkalian 7', 'Tabel perkalian tujuh'],
    ['Ada 1 kotak berisi 2 apel', 'Ada satu kotak berisi dua apel'],
    ['0, 10, 11, 12, 19', 'nol, sepuluh, sebelas, dua belas, sembilan belas'],
    ['20, 21, 99', 'dua puluh, dua puluh satu, sembilan puluh sembilan'],
    ['100, 101, 111, 200', 'seratus, seratus satu, seratus sebelas, dua ratus'],
    ['345', 'tiga ratus empat puluh lima'],
    ['1000, 1011, 1100', 'seribu, seribu sebelas, seribu seratus'],
    ['2213, 7041', 'dua ribu dua ratus tiga belas, tujuh ribu empat puluh satu'],
    ['Tahun 12026', 'Tahun 12026'],
  ]);

  test('chaque phrase donne son texte dit', () => {
    const got = new Map([...SAID.keys()].map(text => [text, saidText(text, 'id')]));
    expect(got).toEqual(SAID);
  });

  test('le corpus indonésien dit ne garde aucun chiffre, et rien ne s’y accorde', () => {
    const corpus = buildCorpus('id');
    expect(corpus.map(phrase => saidText(phrase.text, 'id')).filter(t => /\d/.test(t))).toEqual([]);
    expect(corpus.filter(phrase => hasAgreement(phrase.text, 'id'))).toEqual([]);
  });
});

describe.each(['fr', 'es', 'pt', 'id'])('%s : mots qui suivent un nombre', lang => {
  const corpus = buildCorpus(lang);
  const seen = new Set(corpus.flatMap(phrase => wordsAfterNumbers(phrase.text)));
  const classified = Object.values(WORDS_AFTER_NUMBERS[lang]).flat();

  test('chaque mot du corpus est classé (féminin, masculin ou autre)', () => {
    expect([...seen].filter(word => !classified.includes(word))).toEqual([]);
  });

  test('chaque mot classé existe dans le corpus (liste exacte)', () => {
    expect(classified.filter(word => !seen.has(word))).toEqual([]);
  });

  test('un mot n’a qu’un genre', () => {
    expect(new Set(classified).size).toBe(classified.length);
  });
});

describe('Texte dit : textes imposés', () => {
  test('la phrase visée est dite telle qu’imposée, les autres ne changent pas', () => {
    expect(saidText('108 divisé par 12 égale 9', 'fr')).toBe(
      'Cent huit divisé par douze égale neuf'
    );
    expect(saidText('96 divisé par 12 égale 8', 'fr')).toBe('96 divisé par 12 égale 8');
    expect(saidText('108 divisé par 12 égale 9', 'en')).toBe('108 divisé par 12 égale 9');
  });

  test('français : « de » élidé devant « une » et devant le « 1 » d’un nom masculin', () => {
    expect(saidText("Si j'ai 9 boîtes de 1 pomme, combien de pommes ai-je ?", 'fr')).toBe(
      "Si j'ai 9 boîtes d'une pomme, combien de pommes ai-je ?"
    );
    expect(saidText('Une fusée fait 10 sauts de 1 case. Quelle distance totale ?', 'fr')).toBe(
      "Une fusée fait 10 sauts d'une case. Quelle distance totale ?"
    );
    expect(saidText("Il y a 10 groupes de 1 enfant. Combien d'enfants au total ?", 'fr')).toBe(
      "Il y a 10 groupes d'un enfant. Combien d'enfants au total ?"
    );
    // Rien d'autre ne bouge : « de 21 », « 1 groupe » en tête, « de » devant un autre mot
    expect(saidText("Si j'ai 9 boîtes de 21 pommes, combien de pommes ai-je ?", 'fr')).toBe(
      "Si j'ai 9 boîtes de vingt et une pommes, combien de pommes ai-je ?"
    );
    expect(saidText("Il y a 1 groupe de 10 enfants. Combien d'enfants au total ?", 'fr')).toBe(
      "Il y a 1 groupe de 10 enfants. Combien d'enfants au total ?"
    );
    expect(saidText('10 moins 9 égale 1', 'fr')).toBe('10 moins 9 égale 1');
    expect(saidText('Il y a 2 paquets de 1 égale', 'fr')).toBe('Il y a 2 paquets de 1 égale');
  });

  test('français : aucun « de une », « de un » ni « de 1 » devant un nom dans le corpus dit', () => {
    const left = buildCorpus('fr')
      .map(phrase => saidText(phrase.text, 'fr'))
      .filter(
        said => /(?<![\p{L}\p{N}])de (une?|1)\s+\p{L}/u.test(said) && !/de 1 égale/.test(said)
      );
    expect(left).toEqual([]);
  });

  test('texte dit propre à une voix : lui pour sa phrase, celui de la langue pour les autres', () => {
    const marie = {
      saidOverrides: {
        'Combien font 49 moins 41 ?': 'Combien font quarante-neuf moins quarante et un ?',
      },
    };
    expect(voiceSaidText(marie, 'Combien font 49 moins 41 ?', 'fr')).toBe(
      'Combien font quarante-neuf moins quarante et un ?'
    );
    expect(voiceSaidText(marie, 'Combien font 1 fois 7 ?', 'fr')).toBe('Combien font une fois 7 ?');
    // Sans texte propre (ou vide, ou hérité d'Object), celui de la langue
    expect(voiceSaidText({}, 'Combien font 1 fois 7 ?', 'fr')).toBe('Combien font une fois 7 ?');
    expect(voiceSaidText(null, '108 divisé par 12 égale 9', 'fr')).toBe(
      'Cent huit divisé par douze égale neuf'
    );
    expect(voiceSaidText({ saidOverrides: { 'Mode Quiz': ' ' } }, 'Mode Quiz', 'fr')).toBe(
      'Mode Quiz'
    );
    expect(voiceSaidText({ saidOverrides: {} }, 'constructor', 'fr')).toBe('constructor');
  });

  test('mots écrits autrement pour une voix : mot entier, casse comprise, après son texte propre', () => {
    const sulafat = {
      saidWords: { plus: 'plusse' },
      saidOverrides: { 'Combien font 38 moins 1 ?': 'Combien font 38 moins un ?' },
    };
    expect(voiceSaidText(sulafat, 'Combien font 7 plus 10 ?', 'fr')).toBe(
      'Combien font 7 plusse 10 ?'
    );
    expect(voiceSaidText(sulafat, '2 plus combien égale 5 ?', 'fr')).toBe(
      '2 plusse combien égale 5 ?'
    );
    expect(voiceSaidText(sulafat, 'Combien font 38 moins 1 ?', 'fr')).toBe(
      'Combien font 38 moins un ?'
    );
    // Mot entier et casse exacte : « plusieurs » et « Plus » restent tels quels
    expect(voiceSaidText(sulafat, 'Plus plusieurs plus', 'fr')).toBe('Plus plusieurs plusse');
    // Le texte propre d'une phrase passe lui aussi par les mots écrits autrement
    const withOwn = {
      ...sulafat,
      saidOverrides: { 'Combien font 2 plus 12 ?': 'Combien font deux plus douze ?' },
    };
    expect(voiceSaidText(withOwn, 'Combien font 2 plus 12 ?', 'fr')).toBe(
      'Combien font deux plusse douze ?'
    );
    expect(voiceSaidText({ saidWords: {} }, 'constructor', 'fr')).toBe('constructor');
    expect(voiceSaidText({ saidWords: { plus: 'plusse' } }, 'Combien font 1 fois 7 ?', 'fr')).toBe(
      'Combien font une fois 7 ?'
    );
  });

  test('mot écrit autrement absent du corpus, ou sans graphie : relevé', () => {
    const phrases = [{ text: 'Combien font 7 plus 10 ?' }, { text: '2 fois 3 égale 6' }];
    const voice = { saidWords: { plus: 'plusse', pluss: 'x', fois: ' ', égale: 3 } };
    expect(unknownSaidWords(voice, phrases)).toEqual(['pluss', 'fois', 'égale']);
    expect(unknownSaidWords({}, phrases)).toEqual([]);
  });

  test('voix déclarées : leurs textes propres et leurs mots écrits autrement visent le corpus', () => {
    const declared = [
      ...Object.entries(JSON.parse(fs.readFileSync('scripts/voice/voices.json', 'utf8'))),
      ...Object.entries(
        JSON.parse(fs.readFileSync('scripts/voice/alternatives.json', 'utf8'))
      ).flatMap(([lang, voices]) => voices.map(voice => [lang, voice])),
    ];
    for (const [lang, voice] of declared) {
      const corpus = buildCorpus(lang);
      expect([voice.version, unknownOwnSaidTexts(voice, corpus)]).toEqual([voice.version, []]);
      expect([voice.version, unknownSaidWords(voice, corpus)]).toEqual([voice.version, []]);
    }
  });

  test('texte dit propre pour une phrase absente du corpus : relevé', () => {
    const phrases = [{ text: 'Combien font 49 moins 41 ?' }];
    const voice = {
      saidOverrides: { 'Combien font 49 moins 41 ?': 'a', 'Combien font 99 moins 1 ?': 'b' },
    };
    expect(unknownOwnSaidTexts(voice, phrases)).toEqual(['Combien font 99 moins 1 ?']);
    expect(unknownOwnSaidTexts({}, phrases)).toEqual([]);
  });

  test('un texte qui ressemble à une propriété d’objet n’est jamais remplacé', () => {
    for (const text of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(saidText(text, 'fr')).toBe(text);
    }
  });

  test.each(Object.keys(SAID_OVERRIDES))(
    '%s : chaque texte imposé vise une phrase du corpus, et dit autre chose',
    lang => {
      const corpus = new Set(buildCorpus(lang).map(entry => entry.text));
      for (const [text, said] of SAID_OVERRIDES[lang]) {
        expect(corpus.has(text)).toBe(true);
        expect(said.trim()).not.toBe('');
        expect(said).not.toBe(text);
      }
    }
  );
});
