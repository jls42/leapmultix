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
  isOfferedLanguage,
  isolateCalculations,
  languageCode,
  offeredLanguage,
  offeredLanguages,
  stripDirectionMarks,
} from '../../js/core/languages.js';

const files = fs
  .readdirSync('assets/translations')
  .filter(file => file.endsWith('.json'))
  .map(file => file.replace(/\.json$/, ''))
  .sort((a, b) => a.localeCompare(b));

/** Langues offertes aux joueurs, et celles qui attendent leur voix */
const OPEN = LANGUAGES.filter(language => language.open === true).map(language => language.code);
const CLOSED = LANGUAGE_CODES.filter(code => !OPEN.includes(code));

/** Nom d'une langue dans une autre, en minuscules (« portugais », « Portuguese » → « portuguese ») */
const nameIn = (code, lang) =>
  new Intl.DisplayNames([lang], { type: 'language' }).of(code).toLowerCase();
const read = file => fs.readFileSync(file, 'utf8');
const translation = lang => JSON.parse(read(`assets/translations/${lang}.json`));

/**
 * Ce que le site dit de ses langues. Ouvrir une langue (`open: true`) fait échouer ces tests
 * tant que chaque page ne la cite pas : c'est la liste de ce qu'il reste à écrire.
 */
describe('Langues ouvertes : les pages citent celles-là, et elles seules', () => {
  /** Le texte nomme chaque langue ouverte et aucune langue fermée, dans la langue donnée */
  const expectOpenOnly = (text, lang, where) => {
    const lower = text.toLowerCase();
    for (const code of OPEN) expect(`${where} : ${lower}`).toContain(nameIn(code, lang));
    for (const code of CLOSED) expect(`${where} : ${lower}`).not.toContain(nameIn(code, lang));
  };

  test.each(OPEN)('%s : la FAQ et « À propos » nomment les langues ouvertes', lang => {
    const texts = translation(lang);
    expectOpenOnly(texts.faq_a7, lang, 'faq_a7');
    expect(texts.faq_a7).toContain(String(OPEN.length));
    expectOpenOnly(texts.about_features_multilingual, lang, 'about_features_multilingual');
    // Toute langue ouverte a sa voix enregistrée : la FAQ et la ligne « voix » d'« À propos »
    // nomment chacune d'elles, et aucune langue fermée
    expectOpenOnly(texts.faq_a8, lang, 'faq_a8');
    expectOpenOnly(texts.about_features_voice, lang, 'about_features_voice');
  });

  test('la page d’accueil dit la même chose que la traduction française', () => {
    const page = read('index.html').replaceAll('&nbsp;', '\u00a0').replaceAll(/\s+/g, ' ');
    const texts = translation('fr');
    const flat = text => text.replaceAll(/\s+/g, ' ');
    // Dans la page (FAQ, « À propos ») et dans ses données pour les moteurs de recherche
    expect(page.split(flat(texts.faq_a7)).length - 1).toBe(2);
    expect(page).toContain(flat(texts.about_features_multilingual));
    expect(page).toContain(flat(texts.about_features_voice));
    const featured = /"Support multilingue \(([^)]*)\)"/.exec(page);
    expectOpenOnly(featured[1], 'fr', 'featureList');
  });

  test('la page parents, llms.txt et le README ne citent aucune langue fermée', () => {
    const parents = /<strong>Langues&nbsp;:<\/strong>[^<]*/.exec(read('parents.html'))[0];
    for (const code of CLOSED) expect(parents.toLowerCase()).not.toContain(nameIn(code, 'fr'));
    expectOpenOnly(read('llms.txt').split('\n').slice(0, 12).join(' '), 'en', 'llms.txt');
    const bullet = /^- \*\*Multilingue\*\*.*$/m.exec(read('README.fr.md'))[0];
    expectOpenOnly(bullet, 'fr', 'README.fr.md');
  });

  test('le plan du site annonce chaque page dans chaque langue ouverte', () => {
    // sitemap.xml est un fichier enregistré, écrit par « npm run build:sitemap » : une langue
    // ouverte sans le refaire manquerait aux moteurs de recherche
    const pages = read('sitemap.xml').split('<url>').slice(1);
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const announced = [...page.matchAll(/hreflang="([^"]+)"/g)]
        .map(match => match[1])
        .filter(code => code !== 'x-default');
      expect(announced).toEqual(OPEN);
    }
  });

  test('le service worker ne garde que les traductions des langues ouvertes', () => {
    const kept = [...read('sw.js').matchAll(/'\/assets\/translations\/([a-z]{2})\.json'/g)].map(
      match => match[1]
    );
    expect(kept.sort((a, b) => a.localeCompare(b))).toEqual(
      [...OPEN].sort((a, b) => a.localeCompare(b))
    );
  });

  test('la page hors ligne masque le bloc de chaque langue fermée, et d’elles seules', () => {
    const page = new DOMParser().parseFromString(read('offline.html'), 'text/html');
    const blocks = [...page.querySelectorAll('.offline-lang')];
    expect(blocks.map(block => block.lang)).toEqual([...LANGUAGE_CODES]);
    const masked = blocks.filter(block => block.hasAttribute('data-closed'));
    expect(masked.map(block => block.lang)).toEqual(CLOSED);
    for (const block of blocks) expect(block.hidden).toBe(block.hasAttribute('data-closed'));
  });
});

describe('Langues du jeu', () => {
  test('une langue par fichier de traduction, et un fichier par langue', () => {
    expect([...LANGUAGE_CODES].sort((a, b) => a.localeCompare(b))).toEqual(files);
  });

  test('voix enregistrée : les langues du registre sont celles des voix du jeu', () => {
    // Une voix publiée dans une langue de plus : le registre doit le dire, sinon l'appli ne
    // la proposerait pas au téléchargement
    const voices = Object.keys(JSON.parse(fs.readFileSync('scripts/voice/voices.json', 'utf8')));
    expect(LANGUAGE_CODES.filter(code => hasRecordedVoice(code))).toEqual(voices);
    expect(hasRecordedVoice('pt-BR')).toBe(true);
    expect(hasRecordedVoice('nl-BE')).toBe(false);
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

  test('une langue offerte, ou le français : une langue fermée ne se choisit pas', () => {
    const site = { hostname: 'leapmultix.jls42.org', search: '' };
    expect(offeredLanguages(site).map(language => language.code)).toEqual(OPEN);
    expect(offeredLanguage('pt-BR', site).code).toBe('pt');
    expect(isOfferedLanguage('en-GB', site)).toBe(true);
    for (const code of CLOSED) {
      expect(isOfferedLanguage(code, site)).toBe(false);
      // Restée dans un stockage, demandée par l'appareil : elle se lit comme le français
      expect(offeredLanguage(code, site).code).toBe(DEFAULT_LANGUAGE);
      // Le registre, lui, la connaît toujours : les scripts de voix et les tests en ont besoin
      expect(gameLanguage(code).code).toBe(code);
    }
    for (const unknown of ['xx', '', null, undefined, 42]) {
      expect(offeredLanguage(unknown, site).code).toBe(DEFAULT_LANGUAGE);
    }
    // Sans adresse (scripts sous Node) : les langues ouvertes, rien de plus
    expect(offeredLanguages(undefined).map(language => language.code)).toEqual(OPEN);
  });

  test('porte d’essai : « ?langues=toutes », sur un poste de développement seulement', () => {
    const all = LANGUAGES.map(language => language.code);
    for (const hostname of ['localhost', '127.0.0.1', '[::1]']) {
      const local = { hostname, search: '?langues=toutes' };
      expect(offeredLanguages(local).map(language => language.code)).toEqual(all);
      expect(offeredLanguage('ko', local).code).toBe('ko');
    }
    // Ni sur le site, ni sur un hôte qui lui ressemble, ni avec une autre valeur
    for (const location of [
      { hostname: 'leapmultix.jls42.org', search: '?langues=toutes' },
      { hostname: 'localhost.example.org', search: '?langues=toutes' },
      { hostname: 'localhost', search: '?langues=oui' },
      { hostname: 'localhost', search: '' },
    ]) {
      expect(offeredLanguages(location).map(language => language.code)).toEqual(OPEN);
    }
  });

  test('une langue ne s’ouvre qu’avec sa voix enregistrée', () => {
    expect(OPEN.length).toBeGreaterThan(0);
    expect(OPEN).toContain(DEFAULT_LANGUAGE);
    for (const code of OPEN) expect(hasRecordedVoice(code)).toBe(true);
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
