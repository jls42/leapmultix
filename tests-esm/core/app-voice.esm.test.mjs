/* eslint-env jest, node */
/**
 * Voix par langue de l'appli Android, vue du jeu (js/core/app-voice.js) : le plugin n'existe
 * que dans l'appli, et la langue de la toute première ouverture y suit le téléphone. Sur le
 * site, rien n'est écrit.
 */
import { describe, test, expect, jest } from '@jest/globals';

const { appVoice, chooseFirstLanguage, preferredLanguage, APP_VOICE_PLUGIN, APP_VOICE_EVENT } =
  await import('../../js/core/app-voice.js');

/** Un stockage en mémoire, avec les deux lectures que le module utilise */
function fakeStorage({ language = null, players = {} } = {}) {
  const saved = [];
  return {
    saved,
    get: (key, fallback) => (key === 'language' && language !== null ? language : fallback),
    loadPlayers: () => players,
    saveLanguage: lang => saved.push(lang),
  };
}

describe('La langue du téléphone', () => {
  test.each([
    [['fr-FR', 'en-US'], 'fr'],
    [['en-GB'], 'en'],
    [['es-419', 'en-US'], 'es'],
    [['tr-TR', 'es-ES', 'fr-FR'], 'es'],
    [['tr-TR', 'vi-VN'], 'en'],
    // Coréen et japonais, ouverts en v121 : la première langue de l'appareil que le jeu offre
    [['ko-KR', 'es-ES'], 'ko'],
    [['ja-JP'], 'ja'],
    [['tr-TR', 'ja-JP', 'ko-KR'], 'ja'],
    // Allemand et italien, ouverts en v122
    [['de-DE', 'es-ES'], 'de'],
    [['it-IT'], 'it'],
    [['de-AT', 'it-CH'], 'de'],
    // Arabe, ouvert en v125
    [['ar-SA', 'es-ES'], 'ar'],
    [['ar-EG'], 'ar'],
    // Hindi, ouvert en v128
    [['hi-IN', 'es-ES'], 'hi'],
    [['hi'], 'hi'],
    [['nl-NL', 'hi-IN', 'it-IT'], 'hi'],
    // Une langue encore fermée ne compte pas : la langue offerte qui suit, sinon l'anglais
    [['nl-NL', 'es-ES'], 'es'],
    [['zh-CN'], 'en'],
    [['nl-NL', 'zh-CN', 'pl-PL'], 'en'],
    [['nl-NL', 'sv-SE', 'ko-KR'], 'ko'],
    [['nl-NL', 'ro-RO', 'it-IT'], 'it'],
    [[], 'en'],
    [undefined, 'en'],
  ])('%j donne « %s »', (languages, expected) => {
    expect(preferredLanguage(languages)).toBe(expected);
  });
});

describe('La langue de la toute première ouverture', () => {
  test('dans l’appli, sans langue ni joueur : celle du téléphone, enregistrée', () => {
    const storage = fakeStorage();
    expect(chooseFirstLanguage({ inApp: true, storage, languages: ['es-ES'] })).toBe('es');
    expect(storage.saved).toEqual(['es']);
  });

  test('sur le site, rien n’est écrit, quelle que soit la langue du navigateur', () => {
    const storage = fakeStorage();
    expect(chooseFirstLanguage({ inApp: false, storage, languages: ['es-ES'] })).toBeNull();
    expect(storage.saved).toEqual([]);
  });

  test('une langue déjà choisie reste', () => {
    const storage = fakeStorage({ language: 'fr' });
    expect(chooseFirstLanguage({ inApp: true, storage, languages: ['en-US'] })).toBeNull();
    expect(storage.saved).toEqual([]);
  });

  test('un joueur déjà là garde le français du jeu, même sur un téléphone anglais', () => {
    const storage = fakeStorage({ players: { lea: { nickname: 'Léa' } } });
    expect(chooseFirstLanguage({ inApp: true, storage, languages: ['en-US'] })).toBeNull();
    expect(storage.saved).toEqual([]);
  });
});

describe('Le plugin de l’appli', () => {
  test('absent d’un navigateur', () => {
    expect(appVoice({})).toBeNull();
    expect(appVoice({ Capacitor: { PluginHeaders: [{ name: 'LeapMultixSpeech' }] } })).toBeNull();
  });

  test('dans l’appli : les appels et les changements passent par le pont', async () => {
    const addListener = jest.fn();
    const nativePromise = jest.fn(async () => ({ state: 'missing' }));
    const voice = appVoice({
      Capacitor: {
        PluginHeaders: [{ name: APP_VOICE_PLUGIN }],
        nativePromise,
        Plugins: { [APP_VOICE_PLUGIN]: { addListener } },
      },
    });
    await expect(voice.call('status', { lang: 'es' })).resolves.toEqual({ state: 'missing' });
    expect(nativePromise).toHaveBeenCalledWith(APP_VOICE_PLUGIN, 'status', { lang: 'es' });
    const handler = () => {};
    voice.onChange(handler);
    expect(addListener).toHaveBeenCalledWith(APP_VOICE_EVENT, handler);
  });
});
