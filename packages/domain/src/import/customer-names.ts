import { normalizeSearchText } from "../sites/site-search.js";

/**
 * Deux noms de client se ressemblent-ils assez pour poser la question ?
 * (spec 015, R4)
 *
 * La règle ne fusionne jamais rien : elle sert à demander. Elle peut donc se
 * tromper, mais pas trop souvent, sinon plus personne ne lit les questions.
 */

/** Mots qui ne distinguent pas un client d'un autre, déjà normalisés. */
const GENERIC_WORDS: ReadonlySet<string> = new Set([
  ...["sarl", "sas", "sasu", "sa", "sci", "eurl", "snc", "selarl", "scp", "ste", "societe"],
  ...["cabinet", "cab", "agence", "groupe", "syndic", "syndicat", "gestion", "immobilier"],
  ...["immobiliere", "copropriete", "coproprietaires", "copro", "sdc", "residence", "immeuble"],
  ...["m", "mr", "mme", "monsieur", "madame"],
  ...["le", "la", "les", "l", "de", "du", "des", "d", "et"],
]);

/** Sous cette longueur, une lettre d'écart change vraiment le nom. */
const MIN_TYPO_LENGTH = 5;
/** À partir de cette longueur, deux lettres d'écart restent une faute de frappe. */
const LONG_NAME_LENGTH = 10;

export interface NameSignature {
  /** Mots distinctifs, dans l'ordre. Tous les mots si aucun ne l'est. */
  readonly words: readonly string[];
  readonly text: string;
  readonly numbers: string;
  /** Lettres présentes, un bit chacune : écarte vite les noms sans rapport. */
  readonly letters: number;
}

/** Prépare un nom une fois, pour le comparer à beaucoup d'autres. */
export function nameSignatureOf(name: string): NameSignature {
  const all = normalizeSearchText(name)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
  const distinctive = all.filter((word) => !GENERIC_WORDS.has(word));
  const words = distinctive.length > 0 ? distinctive : all;
  return {
    words,
    text: words.join(" "),
    numbers: words.filter((word) => /\p{N}/u.test(word)).join(" "),
    letters: lettersOf(words),
  };
}

function lettersOf(words: readonly string[]): number {
  let letters = 0;
  for (const char of words.join("")) {
    const rank = char.charCodeAt(0) - 97;
    // Chiffres et alphabets étrangers partagent le dernier bit.
    letters |= 1 << (rank >= 0 && rank < 26 ? rank : 26);
  }
  return letters;
}

function countBits(value: number): number {
  let count = 0;
  for (let rest = value; rest !== 0; rest &= rest - 1) {
    count += 1;
  }
  return count;
}

/** Distance d'édition, abandonnée dès qu'elle dépasse `limit`. */
function isWithinEdits(left: string, right: string, limit: number): boolean {
  if (Math.abs(left.length - right.length) > limit) {
    return false;
  }
  let previous = Array.from({ length: right.length + 1 }, (_value, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    let best = row;
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      const value = Math.min(
        (previous[column] ?? 0) + 1,
        (current[column - 1] ?? 0) + 1,
        (previous[column - 1] ?? 0) + cost,
      );
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > limit) {
      return false;
    }
    previous = current;
  }
  return (previous[right.length] ?? 0) <= limit;
}

export function areCloseNames(left: NameSignature, right: NameSignature): boolean {
  // « 12 rue des Lilas » et « 14 rue des Lilas » sont deux copropriétés.
  if (left.numbers !== right.numbers || left.words.length === 0 || right.words.length === 0) {
    return false;
  }
  const [small, large] = left.words.length <= right.words.length ? [left, right] : [right, left];
  // Un fichier de 5 000 clients fait douze millions de paires : les deux tests
  // de lettres ne changent aucune réponse, ils évitent le calcul complet.
  if (
    (small.letters & ~large.letters) === 0 &&
    small.words.every((word) => large.words.includes(word))
  ) {
    return true;
  }
  const length = Math.min(left.text.length, right.text.length);
  if (length < MIN_TYPO_LENGTH) {
    return false;
  }
  const limit = length >= LONG_NAME_LENGTH ? 2 : 1;
  // Une correction change au plus deux lettres de l'ensemble.
  return (
    Math.abs(left.text.length - right.text.length) <= limit &&
    countBits(left.letters ^ right.letters) <= 2 * limit &&
    isWithinEdits(left.text, right.text, limit)
  );
}
