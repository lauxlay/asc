import type { CustomerType } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";
import type { CsvRow } from "./csv.js";

/** Lecture des cellules, commune aux deux imports. */

/** Problème d'un fichier, avec sa ligne ; `null` = le fichier entier. */
export interface ImportIssue {
  readonly lineNumber: number | null;
  readonly message: string;
}

export function cellOf(row: CsvRow, column: number | null): string {
  return column === null ? "" : (row.cells[column] ?? "");
}

/** Désignations reconnues, déjà normalisées (spec 015, R5.1). */
const CUSTOMER_TYPE_NAMES: ReadonlyMap<string, CustomerType> = new Map([
  ["syndic", "managing_agent"],
  ["syndic professionnel", "managing_agent"],
  ["syndic de copropriete", "managing_agent"],
  ["cabinet", "managing_agent"],
  ["gestionnaire", "managing_agent"],
  ["copropriete", "condominium"],
  ["copro", "condominium"],
  ["sdc", "condominium"],
  ["syndicat des coproprietaires", "condominium"],
  ["syndicat de coproprietaires", "condominium"],
  ["syndic benevole", "condominium"],
  ["professionnel", "business"],
  ["entreprise", "business"],
  ["societe", "business"],
  ["commerce", "business"],
  ["hotel", "business"],
  ["bailleur", "business"],
  ["bailleur social", "business"],
  ["particulier", "individual"],
  ["proprietaire", "individual"],
]);

/** Vide = non renseigné (`null`) ; `undefined` = désignation inconnue. */
export function readCustomerType(raw: string): CustomerType | null | undefined {
  return raw === "" ? null : CUSTOMER_TYPE_NAMES.get(normalizeSearchText(raw));
}

/**
 * Téléphone tel qu'écrit, sauf le zéro qu'Excel efface : neuf chiffres sans
 * zéro en tête le retrouvent (spec 015, R6.6).
 */
export function readPhone(raw: string): string | null {
  if (raw === "") {
    return null;
  }
  return /^[1-9]\d{8}$/.test(raw) ? `0${raw}` : raw;
}
