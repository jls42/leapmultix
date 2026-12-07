/**
 * Attendus écrits à la main des tests de la voix, rangés à côté d'eux en données
 * (tests-esm/voice/fixtures/<nom>.json) : un fichier par fichier de test, un tableau par nom.
 * Dans un tableau, une chaîne seule est une note pour qui lit (la règle que les cas suivants
 * illustrent) ; tout autre élément est un cas.
 */
import fs from 'node:fs';

/**
 * Tableaux d'attendus d'un fichier de test
 * @param {string} name - Nom du fichier, sans « .json »
 * @returns {{take: (table: string) => Array, unused: () => string[]}}
 */
export function expectedTables(name) {
  const file = new URL(`../voice/fixtures/${name}.json`, import.meta.url);
  const tables = new Map(Object.entries(JSON.parse(fs.readFileSync(file, 'utf8'))));
  const taken = new Set();
  return {
    /** Cas d'un tableau, sans ses notes ; à lire en tête du fichier de test, pas dans un test */
    take(table) {
      const rows = tables.get(table);
      if (!Array.isArray(rows)) throw new Error(`Tableau « ${table} » absent de ${name}.json`);
      const cases = rows.filter(row => typeof row !== 'string');
      if (cases.length === 0) throw new Error(`Tableau « ${table} » sans cas dans ${name}.json`);
      taken.add(table);
      return cases;
    },
    /** Tableaux qu'aucun test n'a lus : un attendu écrit doit servir */
    unused: () => [...tables.keys()].filter(table => !taken.has(table)),
  };
}
