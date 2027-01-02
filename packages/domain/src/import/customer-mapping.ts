import {
  columnsUsedTwice,
  type FieldMapping,
  type FieldSynonyms,
  suggestFieldMapping,
} from "./field-mapping.js";

/** Colonnes du fichier des clients et contacts (spec 015, R1). */

export const CUSTOMER_IMPORT_FIELDS = [
  "customerName",
  "customerOriginRef",
  "customerType",
  "contactName",
  "contactRole",
  "contactEmail",
  "contactPhone",
] as const;

export type CustomerImportField = (typeof CUSTOMER_IMPORT_FIELDS)[number];

export type CustomerColumnMapping = FieldMapping<CustomerImportField>;

/** Seul le nom est obligatoire : le reste peut manquer dans un vieux fichier. */
export const REQUIRED_CUSTOMER_IMPORT_FIELDS = [
  "customerName",
] as const satisfies readonly CustomerImportField[];

const SYNONYMS: FieldSynonyms<CustomerImportField> = {
  customerName: [
    "nom du client",
    "nom client",
    "client",
    "raison sociale",
    "syndic",
    "donneur d'ordre",
    "societe",
    "nom",
  ],
  customerOriginRef: [
    "reference client",
    "ref client",
    "ref. client",
    "code client",
    "numero client",
    "n° client",
    "code syndic",
    "reference",
    "code",
  ],
  customerType: ["type de client", "type client", "categorie", "type"],
  contactName: [
    "nom du contact",
    "nom contact",
    "contact",
    "interlocuteur",
    "gestionnaire",
    "responsable",
  ],
  contactRole: ["fonction", "role", "qualite", "fonction du contact", "role du contact"],
  contactEmail: [
    "email",
    "e-mail",
    "mail",
    "courriel",
    "adresse email",
    "adresse e-mail",
    "adresse mail",
    "email du contact",
    "email contact",
  ],
  contactPhone: [
    "telephone",
    "tel",
    "tel.",
    "telephone du contact",
    "telephone contact",
    "portable",
    "mobile",
    "n° de telephone",
  ],
};

export function suggestCustomerColumnMapping(headers: readonly string[]): CustomerColumnMapping {
  return suggestFieldMapping(headers, CUSTOMER_IMPORT_FIELDS, SYNONYMS);
}

export function missingRequiredCustomerFields(
  mapping: CustomerColumnMapping,
): readonly CustomerImportField[] {
  return REQUIRED_CUSTOMER_IMPORT_FIELDS.filter((field) => mapping[field] === null);
}

export function duplicatedCustomerColumns(mapping: CustomerColumnMapping): readonly number[] {
  return columnsUsedTwice(mapping, CUSTOMER_IMPORT_FIELDS);
}
