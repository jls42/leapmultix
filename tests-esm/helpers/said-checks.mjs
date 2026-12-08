/**
 * Contrôles que les tests du texte dit de chaque langue ont en commun (tests-esm/voice/said-*) :
 * chaque fichier de langue les appelle avec ses propres données et garde ce qui lui est propre.
 */
import assert from 'node:assert/strict';
import { buildCorpus } from '../../scripts/voice/corpus.mjs';
import { saidText } from '../../scripts/voice/said-text.mjs';
import {
  compareTranscript,
  normalizeForComparison,
} from '../../scripts/voice/transcript-compare.mjs';

/**
 * Le texte dit d'une langue et son vrai corpus. Le texte dit passe par la porte commune : c'est
 * elle que generate.mjs appelle.
 * @param {string} lang
 * @returns {{said: (text: string) => string, corpus: Array<{text: string, family: string}>}}
 */
export function saidLanguage(lang) {
  return { said: text => saidText(text, lang), corpus: buildCorpus(lang) };
}

/**
 * Chaque phrase donne le texte dit attendu
 * @param {(text: string) => string} said
 * @param {Array<[string, string]>} cases - [phrase, texte dit attendu]
 */
export function assertSaid(said, cases) {
  for (const [text, expected] of cases) assert.equal(said(text), expected, text);
}

/**
 * Exemples écrits à la main : assez nombreux, tous tirés du corpus, chacun de la famille qu'il
 * annonce, et chaque famille du corpus représentée
 * @param {Array<{text: string, family?: string}>} examples - family : absente quand l'exemple
 *   ne l'annonce pas
 * @param {Array<{text: string, family: string}>} corpus
 * @param {number} [min]
 */
export function assertExamplesCoverCorpus(examples, corpus, min = 40) {
  assert.ok(examples.length >= min, `${examples.length} exemples`);
  const familyOf = new Map(corpus.map(({ text, family }) => [text, family]));
  for (const { text, family } of examples) {
    assert.ok(familyOf.has(text), `absente du corpus : ${text}`);
    if (family !== undefined) assert.equal(familyOf.get(text), family, text);
  }
  const covered = new Set(examples.map(({ text }) => familyOf.get(text)));
  for (const family of new Set(familyOf.values())) {
    assert.ok(covered.has(family), `famille sans exemple : ${family}`);
  }
}

/** Tout le corpus : redire un texte déjà dit ne le change plus */
export function assertIdempotent(said, corpus) {
  for (const { text } of corpus) {
    const once = said(text);
    assert.equal(said(once), once, text);
  }
}

/**
 * Tout le corpus : une phrase sans chiffre revient telle quelle
 * @returns {number} Nombre de phrases sans chiffre
 */
export function assertPlainUnchanged(said, corpus) {
  const plain = corpus.filter(({ text }) => !/\d/.test(text));
  for (const { text } of plain) assert.equal(said(text), text);
  return plain.length;
}

/**
 * Tout le corpus : un texte dit jamais vide, sans « undefined », « NaN » ni « null »
 * @param {(text: string) => string} said
 * @param {Array<{text: string}>} corpus
 * @param {RegExp} [broken] - Ce qu'un texte dit ne porte jamais ; à donner quand l'un de ces mots
 *   est un mot de la langue (« null », zéro en allemand)
 */
export function assertSpeakable(said, corpus, broken = /undefined|NaN|null/) {
  for (const { text } of corpus) {
    const spoken = said(text);
    assert.ok(spoken.trim().length > 0, text);
    assert.doesNotMatch(spoken, broken, `${text} → ${spoken}`);
  }
}

/**
 * Tout le corpus : le texte dit, relu pour la comparaison avec une transcription, redonne les
 * nombres de la phrase, dans l'ordre
 * @param {(text: string) => string} said
 * @param {Array<{text: string}>} corpus
 * @param {string} lang
 */
export function assertReadsBackNumbers(said, corpus, lang) {
  const numbers = text =>
    normalizeForComparison(text, lang)
      .filter(word => /^\d+$/.test(word))
      .join(' ');
  for (const { text } of corpus) assert.equal(numbers(said(text)), numbers(text), text);
}

/** Tout le corpus : le texte dit, entendu tel quel, n'est jamais un clip à réécouter */
export function assertSaidNeverFlagged(said, corpus, lang) {
  for (const { text } of corpus) {
    assert.equal(compareTranscript(text, said(text), lang).flagged, false, text);
  }
}

/**
 * Chaque nombre d'un tableau se dit comme attendu, avec les mêmes options
 * @param {(n: number, options?: Object) => string} numberWords
 * @param {Array<[number, string]>} pairs - [nombre, mots attendus]
 * @param {Object} [options]
 */
export function assertNumberWords(numberWords, pairs, options) {
  for (const [n, expected] of pairs) {
    assert.equal(numberWords(n, options), expected, `${n} ${JSON.stringify(options ?? {})}`);
  }
}

/** Hors de 0 à 9 999, ou autre chose qu'un entier : refusé par une RangeError */
export function assertRejectsBadNumbers(numberWords) {
  for (const bad of [-1, 10000, 1.5, Number.NaN, '7', null, undefined]) {
    assert.throws(() => numberWords(bad), RangeError, `accepté à tort : ${String(bad)}`);
  }
}
