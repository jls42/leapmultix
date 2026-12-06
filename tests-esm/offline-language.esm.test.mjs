/**
 * Page hors ligne : un bloc par langue du jeu, et le module qui ne laisse que celui du joueur
 * (js/offline-language.js). Sans le module, tous les blocs restent lisibles.
 */
import fs from 'node:fs';
import { GAME_LANGS } from './helpers/languages.mjs';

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
    expect(showOfflineLanguage(document, { languages: ['en-US'] }, storage('"ja"'))).toBe('ja');
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['ja']);
    expect(document.documentElement.lang).toBe('ja');
    expect(document.documentElement.dataset.offlineLang).toBe('ja');
    // Le bloc resté seul porte le bouton principal
    expect(document.querySelector('[lang="ja"] .btn').classList.contains('btn-secondary')).toBe(
      false
    );
  });

  test('sans langue enregistrée : la première langue de l’appareil que le jeu parle', () => {
    const blocks = mountPage();
    expect(
      showOfflineLanguage(document, { languages: ['tr-TR', 'ar-EG', 'fr-FR'] }, storage(null))
    ).toBe('ar');
    expect(blocks.filter(block => !block.hidden).map(block => block.lang)).toEqual(['ar']);
    expect(document.documentElement.dir).toBe('rtl');
  });

  test('aucune langue connue, ou stockage interdit : tous les blocs restent affichés', () => {
    const blocks = mountPage();
    const forbidden = {
      getItem() {
        throw new Error('stockage interdit');
      },
    };
    expect(showOfflineLanguage(document, { languages: ['tr-TR'] }, forbidden)).toBeNull();
    expect(blocks.every(block => !block.hidden)).toBe(true);
    expect(document.documentElement.dataset.offlineLang).toBeUndefined();
  });
});
