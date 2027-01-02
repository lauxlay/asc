import { type IsoDate, isIsoDate, isoDate } from "../date/iso-date.js";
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

const FRENCH_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/**
 * Lit une date de cellule (spec 004, R6).
 *
 * `undefined` signale une valeur invalide, à distinguer de `null` qui est une
 * date légitimement inconnue.
 */
export function readDate(raw: string): IsoDate | null | undefined {
  if (raw === "") {
    return null;
  }
  const french = FRENCH_DATE.exec(raw);
  const candidate = french === null ? raw : `${french[3]}-${french[2]}-${french[1]}`;
  return isIsoDate(candidate) ? isoDate(candidate) : undefined;
}

/** Excel efface le zéro des départements 01 à 09 (spec 016, R9). */
export function readPostalCode(raw: string): string {
  return /^[1-9]\d{3}$/.test(raw) ? `0${raw}` : raw;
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
