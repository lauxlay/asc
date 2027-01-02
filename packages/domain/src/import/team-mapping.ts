import {
  columnsUsedTwice,
  type FieldMapping,
  type FieldSynonyms,
  suggestFieldMapping,
} from "./field-mapping.js";

/** Colonnes du fichier de l'équipe (spec 020, R6). */

export const TEAM_IMPORT_FIELDS = [
  "memberName",
  "memberFirstName",
  "memberOriginRef",
  "memberEmail",
  "memberPhone",
  "sector",
  "workingDays",
  "startingPoint",
  "qualification",
  "qualificationExpiresOn",
] as const;

export type TeamImportField = (typeof TEAM_IMPORT_FIELDS)[number];

export type TeamColumnMapping = FieldMapping<TeamImportField>;

export const REQUIRED_TEAM_IMPORT_FIELDS = [
  "memberName",
] as const satisfies readonly TeamImportField[];

const SYNONYMS: FieldSynonyms<TeamImportField> = {
  memberName: [
    "nom du technicien",
    "nom technicien",
    "technicien",
    "nom et prenom",
    "nom prenom",
    "prenom nom",
    "intervenant",
    "salarie",
    "collaborateur",
    "nom",
  ],
  memberFirstName: ["prenom", "prenom du technicien"],
  memberOriginRef: [
    "matricule",
    "code technicien",
    "numero technicien",
    "n° technicien",
    "ref technicien",
    "code intervenant",
    "reference",
    "code",
  ],
  memberEmail: ["email", "e-mail", "mail", "courriel", "adresse email", "adresse e-mail"],
  memberPhone: ["telephone", "tel", "tel.", "portable", "mobile", "n° de telephone"],
  sector: ["secteur", "secteurs", "zone", "zones", "secteur d'intervention"],
  workingDays: ["jours travailles", "jours de travail", "jours de presence", "jours"],
  startingPoint: ["point de depart", "lieu de depart", "depot", "agence"],
  qualification: [
    "habilitation",
    "habilitations",
    "competence",
    "competences",
    "qualification",
    "qualifications",
  ],
  qualificationExpiresOn: [
    "fin d'habilitation",
    "fin habilitation",
    "date de fin d'habilitation",
    "fin de validite",
    "date de fin",
    "valable jusqu'au",
    "date d'expiration",
    "expiration",
    "validite",
  ],
};

export function suggestTeamColumnMapping(headers: readonly string[]): TeamColumnMapping {
  return suggestFieldMapping(headers, TEAM_IMPORT_FIELDS, SYNONYMS);
}

export function duplicatedTeamColumns(mapping: TeamColumnMapping): readonly number[] {
  return columnsUsedTwice(mapping, TEAM_IMPORT_FIELDS);
}
