/**
 * L'appli Android vue du site (js/core/android-app.js) : où le lien vers Google Play a un
 * sens, et quand l'annonce de l'ouverture peut s'ouvrir. Jamais dans l'appli, qui embarque le
 * site et se reconnaît à son plugin de voix, jamais sur iPhone ni sur iPad.
 */
import { describe, expect, test } from '@jest/globals';

const {
  ANDROID,
  ANNOUNCE_END,
  COMPUTER,
  appOfferPlatform,
  currentDevice,
  isAppleMobile,
  shouldAnnounce,
} = await import('../../js/core/android-app.js');
const { APP_VOICE_PLUGIN } = await import('../../js/core/app-voice.js');

const AGENTS = {
  androidPhone:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
  samsung:
    'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  linux: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  chromebook:
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  oldIpad:
    'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1',
};

/** Ce que l'appli Android pose dans la page : ses plugins (MainActivity les enregistre tous) */
const APP_BRIDGE = {
  PluginHeaders: [{ name: APP_VOICE_PLUGIN }, { name: 'LeapMultixSpeech' }],
  nativePromise: () => Promise.resolve({}),
};

describe('Où le lien vers l’appli a un sens', () => {
  test.each([
    ['téléphone Android', AGENTS.androidPhone, 0, ANDROID],
    ['tablette Android', AGENTS.androidTablet, 5, ANDROID],
    ['Firefox sur Android', AGENTS.androidFirefox, 5, ANDROID],
    ['Samsung Internet', AGENTS.samsung, 5, ANDROID],
    ['ordinateur Windows', AGENTS.windows, 0, COMPUTER],
    ['Mac', AGENTS.mac, 0, COMPUTER],
    ['ordinateur Linux', AGENTS.linux, 0, COMPUTER],
    ['Chromebook', AGENTS.chromebook, 0, COMPUTER],
    ['iPhone', AGENTS.iphone, 5, null],
    ['Chrome sur iPhone', AGENTS.iphoneChrome, 5, null],
    ['ancien iPad', AGENTS.oldIpad, 5, null],
    // Un iPad récent se présente comme un Mac : son écran tactile le trahit
    ['iPad qui se dit Mac', AGENTS.mac, 5, null],
  ])('%s', (_name, userAgent, maxTouchPoints, expected) => {
    expect(appOfferPlatform({ inApp: false, userAgent, maxTouchPoints })).toBe(expected);
  });

  test('dans l’appli, nulle part, quel que soit l’appareil qu’elle annonce', () => {
    for (const userAgent of [AGENTS.androidPhone, AGENTS.androidTablet, AGENTS.windows]) {
      expect(appOfferPlatform({ inApp: true, userAgent, maxTouchPoints: 5 })).toBeNull();
    }
  });

  test('iPhone et iPad, et eux seuls, sont des appareils Apple mobiles', () => {
    expect(isAppleMobile({ userAgent: AGENTS.iphone })).toBe(true);
    expect(isAppleMobile({ userAgent: AGENTS.mac, maxTouchPoints: 5 })).toBe(true);
    expect(isAppleMobile({ userAgent: AGENTS.mac, maxTouchPoints: 0 })).toBe(false);
    expect(isAppleMobile({ userAgent: AGENTS.androidPhone, maxTouchPoints: 5 })).toBe(false);
    expect(isAppleMobile()).toBe(false);
  });
});

describe('L’appareil de la page', () => {
  test('l’appli se reconnaît à son plugin de voix, comme au premier lancement', () => {
    const navigator = { userAgent: AGENTS.androidPhone, maxTouchPoints: 5 };
    expect(currentDevice({ navigator, Capacitor: APP_BRIDGE })).toEqual({
      inApp: true,
      userAgent: AGENTS.androidPhone,
      maxTouchPoints: 5,
      automated: false,
    });
    expect(currentDevice({ navigator }).inApp).toBe(false);
    // Le pont de Capacitor sans le plugin de l'appli (autre appli, autre version) : le site
    expect(
      currentDevice({ navigator, Capacitor: { PluginHeaders: [{ name: 'LeapMultixSpeech' }] } })
        .inApp
    ).toBe(false);
  });

  test('un navigateur piloté par un programme (tests, outils de capture) se signale', () => {
    expect(currentDevice({ navigator: { userAgent: '', webdriver: true } }).automated).toBe(true);
    expect(currentDevice({ navigator: { userAgent: '' } }).automated).toBe(false);
    expect(currentDevice({})).toEqual({
      inApp: false,
      userAgent: '',
      maxTouchPoints: 0,
      automated: false,
    });
  });
});

describe('Quand l’annonce peut s’ouvrir', () => {
  const opening = new Date(2026, 11, 11, 18, 0);

  test.each([
    ['Android', ANDROID, true],
    ['ordinateur', COMPUTER, true],
    ['appli, iPhone ou iPad', null, false],
  ])('%s', (_name, platform, expected) => {
    expect(shouldAnnounce({ platform, now: opening, announced: false })).toBe(expected);
  });

  test('une seule fois : déjà montrée dans ce navigateur, elle ne revient pas', () => {
    expect(shouldAnnounce({ platform: ANDROID, now: opening, announced: true })).toBe(false);
  });

  test('jamais aux navigateurs pilotés', () => {
    expect(
      shouldAnnounce({ platform: COMPUTER, now: opening, announced: false, automated: true })
    ).toBe(false);
  });

  test('jusqu’au 31 janvier 2027 inclus, heure de l’appareil', () => {
    expect(ANNOUNCE_END).toEqual(new Date(2027, 1, 1, 0, 0, 0));
    const lastMoment = new Date(2027, 0, 31, 23, 59, 59);
    const firstAfter = new Date(2027, 1, 1, 0, 0, 0);
    expect(shouldAnnounce({ platform: ANDROID, now: lastMoment, announced: false })).toBe(true);
    expect(shouldAnnounce({ platform: ANDROID, now: firstAfter, announced: false })).toBe(false);
    expect(
      shouldAnnounce({ platform: COMPUTER, now: new Date(2027, 5, 1), announced: false })
    ).toBe(false);
  });
});
