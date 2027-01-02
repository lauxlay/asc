import {
  columnsUsedTwice,
  type FieldMapping,
  type FieldSynonyms,
  suggestFieldMapping,
} from "./field-mapping.js";

/** Colonnes du fichier des contrats (spec 016, R1). */

export const CONTRACT_IMPORT_FIELDS = [
  "contractReference",
  "startsOn",
  "endsOn",
  "contractType",
  "unitRef",
  "siteRef",
] as const;

export type ContractImportField = (typeof CONTRACT_IMPORT_FIELDS)[number];

export type ContractColumnMapping = FieldMapping<ContractImportField>;

export const REQUIRED_CONTRACT_IMPORT_FIELDS = [
  "contractReference",
  "startsOn",
] as const satisfies readonly ContractImportField[];

const SYNONYMS: FieldSynonyms<ContractImportField> = {
  contractReference: [
    "numero de contrat",
    "numero contrat",
    "numero du contrat",
    "n° contrat",
    "n° de contrat",
    "reference contrat",
    "reference du contrat",
    "ref contrat",
    "ref. contrat",
    "code contrat",
    "contrat",
  ],
  startsOn: [
    "date de debut",
    "date debut",
    "debut",
    "debut de contrat",
    "debut du contrat",
    "debut contrat",
    "date d'effet",
    "prise d'effet",
    "date de prise d'effet",
    "date de signature",
  ],
  endsOn: [
    "date de fin",
    "date fin",
    "fin",
    "fin de contrat",
    "fin du contrat",
    "fin contrat",
    "date d'echeance",
    "echeance",
    "terme",
  ],
  contractType: [
    "type de contrat",
    "type contrat",
    "type du contrat",
    "formule",
    "formule contrat",
  ],
  unitRef: [
    "code appareil",
    "reference appareil",
    "ref appareil",
    "ref. appareil",
    "id appareil",
    "numero appareil",
    "n° appareil",
    "appareils",
    "appareils couverts",
    "appareil",
    "repere",
  ],
  siteRef: [
    "reference immeuble",
    "reference de l'immeuble",
    "ref immeuble",
    "ref. immeuble",
    "code immeuble",
    "numero immeuble",
    "n° immeuble",
    "code site",
    "reference site",
    "ref site",
    "immeuble",
    "residence",
    "site",
  ],
};

export function suggestContractColumnMapping(headers: readonly string[]): ContractColumnMapping {
  return suggestFieldMapping(headers, CONTRACT_IMPORT_FIELDS, SYNONYMS);
}

export function missingRequiredContractFields(
  mapping: ContractColumnMapping,
): readonly ContractImportField[] {
  return REQUIRED_CONTRACT_IMPORT_FIELDS.filter((field) => mapping[field] === null);
}

export function duplicatedContractColumns(mapping: ContractColumnMapping): readonly number[] {
  return columnsUsedTwice(mapping, CONTRACT_IMPORT_FIELDS);
}
