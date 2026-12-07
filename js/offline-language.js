/**
 * Page hors ligne (offline.html) : elle porte un bloc par langue du jeu. Ce module ne laisse
 * que celui du joueur : la langue choisie dans le jeu, sinon la première langue de l'appareil
 * que le jeu offre. Sans lui (module absent du cache), tous les blocs des langues offertes
 * restent affichés. Le bloc d'une langue encore fermée (« data-closed ») reste masqué.
 * Sans dépendance : la page doit s'afficher même quand presque rien n'est en cache.
 */

/**
 * Langue enregistrée par le jeu, ou une chaîne vide
 * @param {Storage|undefined} storage
 * @returns {string}
 */
function storedLanguage(storage) {
  try {
    const raw = storage?.getItem('language') ?? '';
    // Le jeu enregistre du JSON (« "fr" ») ; une valeur brute se lit telle quelle
    return String(raw).replaceAll('"', '');
  } catch {
    // Stockage interdit (navigation privée stricte) : la langue de l'appareil décidera
    return '';
  }
}

/**
 * Ne laisse affiché que le bloc de la langue du joueur
 * @param {Document} doc
 * @param {{languages?: readonly string[]}} nav
 * @param {Storage|undefined} storage
 * @returns {string|null} La langue retenue, ou null si aucun bloc ne lui répond
 */
export function showOfflineLanguage(doc, nav, storage) {
  const blocks = [...doc.querySelectorAll('.offline-lang:not([data-closed])')];
  const wanted = [storedLanguage(storage), ...(nav?.languages ?? [])].map(
    tag => String(tag).toLowerCase().split('-')[0]
  );
  const available = new Set(blocks.map(block => block.lang));
  const chosen = wanted.find(code => available.has(code));
  if (!chosen) return null;
  for (const block of blocks) {
    block.hidden = block.lang !== chosen;
    // Le bloc resté seul porte l'action principale de la page
    if (!block.hidden) block.querySelector('.btn')?.classList.remove('btn-secondary');
  }
  const shown = blocks.find(block => !block.hidden);
  doc.documentElement.lang = chosen;
  doc.documentElement.dir = shown.dir || 'ltr';
  doc.documentElement.dataset.offlineLang = chosen;
  return chosen;
}

if (typeof document !== 'undefined' && document.querySelector('.offline-lang')) {
  let storage;
  try {
    storage = globalThis.localStorage;
  } catch {
    // Accès au stockage refusé : la langue de l'appareil suffit
    storage = undefined;
  }
  showOfflineLanguage(document, globalThis.navigator, storage);
}
