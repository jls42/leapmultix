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

  test('coréen et japonais, ouverts : choisis dans le jeu ou réglés sur l’appareil, ils s’affichent', () => {
    let blocks = mountPage();
    expect(OPEN_LANGS).toEqual(expect.arrayContaining(['ja', 'ko']));
    expect(showOfflineLanguage(document, { languages: ['en-US'] }, storage('"ja"'))).toBe('ja');
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['ja']);
    expect(document.documentElement.lang).toBe('ja');
    blocks = mountPage();
    expect(showOfflineLanguage(document, { languages: ['nl-NL', 'ko-KR'] }, storage(null))).toBe(
      'ko'
    );
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['ko']);
    expect(document.documentElement.dir).toBe('ltr');
  });

  test('allemand et italien, ouverts : choisis dans le jeu ou réglés sur l’appareil, ils s’affichent', () => {
    let blocks = mountPage();
    expect(OPEN_LANGS).toEqual(expect.arrayContaining(['de', 'it']));
    expect(showOfflineLanguage(document, { languages: ['en-US'] }, storage('"de"'))).toBe('de');
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['de']);
    expect(document.documentElement.lang).toBe('de');
    blocks = mountPage();
    expect(showOfflineLanguage(document, { languages: ['nl-NL', 'it-IT'] }, storage(null))).toBe(
      'it'
    );
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['it']);
  });

  test('arabe, ouvert : choisi dans le jeu ou réglé sur l’appareil, il s’affiche de droite à gauche', () => {
    let blocks = mountPage();
    expect(OPEN_LANGS).toContain('ar');
    expect(showOfflineLanguage(document, { languages: ['en-US'] }, storage('"ar"'))).toBe('ar');
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['ar']);
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    blocks = mountPage();
    expect(showOfflineLanguage(document, { languages: ['nl-NL', 'ar-EG'] }, storage(null))).toBe(
      'ar'
    );
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['ar']);
  });

  test('hindi, ouvert : choisi dans le jeu ou réglé sur l’appareil, il s’affiche', () => {
    let blocks = mountPage();
    expect(OPEN_LANGS).toContain('hi');
    expect(showOfflineLanguage(document, { languages: ['en-US'] }, storage('"hi"'))).toBe('hi');
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['hi']);
    expect(document.documentElement.lang).toBe('hi');
    expect(document.documentElement.dir).toBe('ltr');
    blocks = mountPage();
    expect(showOfflineLanguage(document, { languages: ['nl-NL', 'hi-IN'] }, storage(null))).toBe(
      'hi'
    );
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['hi']);
  });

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
