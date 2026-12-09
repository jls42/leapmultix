/**
 * Page hors ligne : un bloc par langue du jeu, et le module qui ne laisse que celui du joueur
 * (js/offline-language.js). Sans le module, tous les blocs des langues offertes restent
 * lisibles ; celui d'une langue encore fermée reste masqué, avec ou sans le module.
 */
import fs from 'node:fs';
import { CLOSED_LANGS, GAME_LANGS, OPEN_LANGS } from './helpers/languages.mjs';

const PAGE = fs.readFileSync('offline.html', 'utf8');
const { showOfflineLanguage } = await import('../js/offline-language.js');

/** La page hors ligne lue comme un navigateur la lit, posée dans le document du test */
function mountPage() {
  const page = new DOMParser().parseFromString(PAGE, 'text/html');
  document.body.replaceChildren(...page.body.children);
  delete document.documentElement.dataset.offlineLang;
  return [...document.querySelectorAll('.offline-lang')];
}

const storage = value => ({ getItem: () => value });

describe('Page hors ligne', () => {
  test('un bloc par langue du jeu, dans l’ordre, chacun avec titre, texte et bouton', () => {
    const blocks = mountPage();
    expect(blocks.map(block => block.lang)).toEqual(GAME_LANGS);
    for (const block of blocks) {
      expect(block.querySelector('h1, h2').textContent.trim()).not.toBe('');
      expect(block.querySelector('p').textContent.trim().length).toBeGreaterThan(20);
      expect(block.querySelector('a.btn').getAttribute('href')).toBe('/');
    }
    expect(blocks.filter(block => block.dir === 'rtl').map(block => block.lang)).toEqual(['ar']);
  });

  test('la langue choisie dans le jeu passe avant celle de l’appareil', () => {
    const blocks = mountPage();
    expect(showOfflineLanguage(document, { languages: ['en-US'] }, storage('"pt"'))).toBe('pt');
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['pt']);
    expect(document.documentElement.lang).toBe('pt');
    expect(document.documentElement.dataset.offlineLang).toBe('pt');
    // Le bloc resté seul porte le bouton principal
    expect(document.querySelector('[lang="pt"] .btn').classList.contains('btn-secondary')).toBe(
      false
    );
  });

  test('une langue encore fermée, choisie ou réglée sur l’appareil, ne s’affiche pas', () => {
    const blocks = mountPage();
    expect(CLOSED_LANGS).toEqual(expect.arrayContaining(['nl', 'pl']));
    // Restée dans le stockage : la langue de l'appareil décide
    expect(showOfflineLanguage(document, { languages: ['en-US'] }, storage('"nl"'))).toBe('en');
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['en']);
    // Réglée sur l'appareil : la langue offerte qui suit
    mountPage();
    expect(showOfflineLanguage(document, { languages: ['pl-PL', 'es-ES'] }, storage(null))).toBe(
      'es'
    );
    expect(document.documentElement.dir).toBe('ltr');
  });

  // Langues ouvertes après la v120 : choisie dans le jeu (stockage), puis réglée sur l'appareil
  // derrière une langue fermée ; le sens d'écriture suit le bloc affiché
  test.each([
    ['ja', ['nl-NL', 'ko-KR'], 'ko', 'ltr'],
    ['de', ['nl-NL', 'it-IT'], 'it', 'ltr'],
    ['ar', ['nl-NL', 'ar-EG'], 'ar', 'rtl'],
    ['hi', ['nl-NL', 'hi-IN'], 'hi', 'ltr'],
  ])(
    'ouverte : %s choisie dans le jeu, puis %j sur l’appareil donne « %s » (%s)',
    (stored, deviceLanguages, fromDevice, dir) => {
      expect(OPEN_LANGS).toEqual(expect.arrayContaining([stored, fromDevice]));
      let blocks = mountPage();
      const shown = () => blocks.filter(block => !block.hidden).map(block => block.lang);
      expect(
        showOfflineLanguage(document, { languages: ['en-US'] }, storage(JSON.stringify(stored)))
      ).toBe(stored);
      expect(shown()).toEqual([stored]);
      expect(document.documentElement.lang).toBe(stored);
      expect(document.documentElement.dir).toBe(stored === 'ar' ? 'rtl' : 'ltr');
      blocks = mountPage();
      expect(showOfflineLanguage(document, { languages: deviceLanguages }, storage(null))).toBe(
        fromDevice
      );
      expect(shown()).toEqual([fromDevice]);
      expect(document.documentElement.dir).toBe(dir);
    }
  );

  test('sans langue enregistrée : la première langue de l’appareil que le jeu parle', () => {
    const blocks = mountPage();
    expect(
      showOfflineLanguage(document, { languages: ['tr-TR', 'es-MX', 'fr-FR'] }, storage(null))
    ).toBe('es');
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['es']);
    expect(document.documentElement.dir).toBe('ltr');
  });

  test('aucune langue connue, ou stockage interdit : les blocs des langues offertes restent affichés', () => {
    const blocks = mountPage();
    const forbidden = {
      getItem() {
        throw new Error('stockage interdit');
      },
    };
    expect(showOfflineLanguage(document, { languages: ['tr-TR'] }, forbidden)).toBeNull();
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(OPEN_LANGS);
    expect(document.documentElement.dataset.offlineLang).toBeUndefined();
  });
});
