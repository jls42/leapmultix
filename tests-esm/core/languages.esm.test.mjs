/**
 * La liste des langues du jeu (js/core/languages.js) : elle vaut pour tout le jeu, donc elle
 * doit dire vrai. Chaque langue a son fichier de traduction, et chaque fichier sa langue.
 */
import fs from 'node:fs';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_CODES,
  LANGUAGES,
  gameLanguage,
  hasRecordedVoice,
  isGameLanguage,
  isolateCalculations,
  languageCode,
  stripDirectionMarks,
} from '../../js/core/languages.js';

const files = fs
  .readdirSync('assets/translations')
  .filter(file => file.endsWith('.json'))
  .map(file => file.replace(/\.json$/, ''))
  .sort((a, b) => a.localeCompare(b));

describe('Langues du jeu', () => {
  test('une langue par fichier de traduction, et un fichier par langue', () => {
    expect([...LANGUAGE_CODES].sort((a, b) => a.localeCompare(b))).toEqual(files);
  });

  test('le plan du site annonce chaque page dans chaque langue du jeu', () => {
    // sitemap.xml est un fichier enregistré, écrit par « npm run build:sitemap » : une langue
    // ajoutée sans le refaire manquerait aux moteurs de recherche
    const pages = fs.readFileSync('sitemap.xml', 'utf8').split('<url>').slice(1);
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const announced = [...page.matchAll(/hreflang="([^"]+)"/g)]
        .map(match => match[1])
        .filter(code => code !== 'x-default')
        .sort((a, b) => a.localeCompare(b));
      expect(announced).toEqual(files);
    }
  });

  test('voix enregistrée : les langues du registre sont celles des voix du jeu', () => {
    // Une voix publiée dans une langue de plus : le registre doit le dire, sinon l'appli ne
    // la proposerait pas au téléchargement
    const voices = Object.keys(JSON.parse(fs.readFileSync('scripts/voice/voices.json', 'utf8')));
    expect(LANGUAGE_CODES.filter(code => hasRecordedVoice(code))).toEqual(voices);
    expect(hasRecordedVoice('pt-BR')).toBe(true);
    expect(hasRecordedVoice('de-AT')).toBe(false);
    expect(hasRecordedVoice('tr')).toBe(false);
    expect(hasRecordedVoice(null)).toBe(false);
  });

  test('codes de deux lettres, sans doublon, le français en tête', () => {
    expect(new Set(LANGUAGE_CODES).size).toBe(LANGUAGE_CODES.length);
    for (const code of LANGUAGE_CODES) expect(code).toMatch(/^[a-z]{2}$/);
    expect(LANGUAGE_CODES.at(0)).toBe(DEFAULT_LANGUAGE);
  });

  test.each(LANGUAGES)('$code : un nom, un sens de lecture, une langue pour la voix', language => {
    expect(language.name.trim()).not.toBe('');
    expect(['ltr', 'rtl']).toContain(language.dir);
    // La voix de l'appareil reçoit une étiquette de la même langue (« pt » → « pt-BR »)
    expect(languageCode(language.speech)).toBe(language.code);
    expect(language.speech).toMatch(/^[a-z]{2}-[A-Z]{2}$/);
    expect(Object.isFrozen(language)).toBe(true);
  });

  test("l'arabe se lit de droite à gauche, et lui seul", () => {
    expect(LANGUAGES.filter(language => language.dir === 'rtl').map(l => l.code)).toEqual(['ar']);
  });

  test('une demande quelconque mène à une langue du jeu, jamais à la valeur reçue', () => {
    expect(gameLanguage('pt-BR').code).toBe('pt');
    expect(gameLanguage('DE').code).toBe('de');
    expect(gameLanguage('zh-Hans-CN').code).toBe('zh');
    for (const unknown of ['xx', '', null, undefined, 42, '../../secret', 'frfr'])
      expect(gameLanguage(unknown).code).toBe(DEFAULT_LANGUAGE);
    expect(isGameLanguage('ja-JP')).toBe(true);
    expect(isGameLanguage('tlh')).toBe(false);
  });

  test('un calcul cité dans une phrase est isolé de gauche à droite, et lui seul', () => {
    const LRI = '\u2066';
    const PDI = '\u2069';
    const phrase = 'من 3\u00a0×\u00a01 إلى 3\u00a0×\u00a010 (مثلًا 3\u00a0×\u00a08\u00a0=\u00a024)';
    expect(isolateCalculations(phrase)).toBe(
      `من ${LRI}3\u00a0×\u00a01${PDI} إلى ${LRI}3\u00a0×\u00a010${PDI} (مثلًا ${LRI}3\u00a0×\u00a08\u00a0=\u00a024${PDI})`
    );
    expect(isolateCalculations('7 × ? = 56')).toBe(`${LRI}7 × ? = 56${PDI}`);
    // Un nombre seul, une date ou un score ne sont pas des calculs
    for (const plain of ['20 نوفمبر 2026', 'النتيجة: 0', '3 أو 6 أو 9', '0/10'])
      expect(isolateCalculations(plain)).toBe(plain);
    expect(stripDirectionMarks(isolateCalculations(phrase))).toBe(phrase);
  });
});
