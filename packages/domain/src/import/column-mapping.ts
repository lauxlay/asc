import {
  columnsUsedTwice,
  type FieldMapping,
  type FieldSynonyms,
  suggestFieldMapping,
} from "./field-mapping.js";

/**
 * Correspondance assistée entre les colonnes d'un fichier et les champs du
 * parc (spec 004, R2).
 *
 * Les exports de parc nomment leurs colonnes comme ils veulent. Deviner évite
 * à l'utilisateur de tout réaffecter à la main, sans jamais lui retirer le
 * dernier mot : la suggestion est modifiable.
 */

/** Champs alimentables depuis le fichier. */
export const IMPORT_FIELDS = [
  "siteName",
  "addressLine",
  "postalCode",
  "city",
  "reference",
  "equipmentType",
  "commissionedOn",
  "lastStatutoryInspectionOn",
  "lastVisitBeforeTakeoverOn",
  // Ajoutés par la spec 015, R2 : client, gardien et accès de l'immeuble.
  "siteOriginRef",
  "unitOriginRef",
  "customerOriginRef",
  "customerName",
  "accessInfo",
  "guardianName",
  "guardianPhone",
  // Ajouté par la spec 020, R7.
  "usualTechnician",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

/** Champs sans lesquels une ligne ne décrit ni un immeuble ni un appareil (R2.5). */
export const REQUIRED_IMPORT_FIELDS = [
  "siteName",
  "addressLine",
  "postalCode",
  "city",
  "reference",
] as const satisfies readonly ImportField[];

/**
 * Correspondance : pour chaque champ, l'index de la colonne du fichier qui
 * l'alimente, ou `null` si aucune.
 */
export type ColumnMapping = FieldMapping<ImportField>;

/**
 * Noms reconnus par champ (spec 004, R2.2), comparés après normalisation —
 * sans casse, sans accents, espaces réduits.
 *
 * L'ordre compte : le premier synonyme trouvé gagne, donc les intitulés les
 * plus spécifiques passent avant les plus vagues (`nom` en dernier recours).
 */
const SYNONYMS: FieldSynonyms<ImportField> = {
  siteName: ["immeuble", "residence", "site", "batiment", "nom de l'immeuble", "nom"],
  addressLine: ["adresse", "voie", "rue", "numero et voie", "n° et voie"],
  postalCode: ["code postal", "cp", "codepostal", "code post"],
  city: ["ville", "commune", "localite"],
  reference: [
    "repere",
    "reference",
    "numero appareil",
    "n° appareil",
    "numero d'appareil",
    "appareil",
    "ascenseur",
  ],
  // « type » seul est exclu : les exports s'en servent pour la technologie
  // (hydraulique, électrique), et chaque ligne deviendrait une erreur.
  equipmentType: [
    "type d'appareil",
    "type appareil",
    "type d'equipement",
    "type equipement",
    "equipement",
  ],
  commissionedOn: ["date de mise en service", "mise en service", "miseenservice", "installation"],
  lastStatutoryInspectionOn: [
    "dernier controle technique",
    "controle technique",
    "quinquennal",
    "dernier controle",
  ],
  lastVisitBeforeTakeoverOn: [
    "derniere visite",
    "date derniere visite",
    "date de derniere visite",
    "date de la derniere visite",
    "derniere visite d'entretien",
    "dernier entretien",
    "date dernier entretien",
    "dernier passage",
  ],
  siteOriginRef: [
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
  ],
  // « N° appareil » n'arrive ici que si une autre colonne porte déjà le repère.
  unitOriginRef: [
    "reference d'origine",
    "reference appareil",
    "ref appareil",
    "ref. appareil",
    "code appareil",
    "id appareil",
    "numero appareil",
    "n° appareil",
  ],
  customerOriginRef: [
    "reference client",
    "ref client",
    "ref. client",
    "code client",
    "numero client",
    "n° client",
    "code syndic",
  ],
  customerName: ["nom du client", "nom client", "client", "syndic", "donneur d'ordre"],
  accessInfo: [
    "code d'acces",
    "codes d'acces",
    "code acces",
    "acces",
    "digicode",
    "code porte",
    "consignes d'acces",
  ],
  guardianName: ["gardien", "nom du gardien", "gardienne", "concierge"],
  guardianPhone: [
    "telephone gardien",
    "telephone du gardien",
    "tel gardien",
    "tel. gardien",
    "portable gardien",
  ],
  usualTechnician: [
    "technicien habituel",
    "technicien attitre",
    "technicien d'entretien",
    "nom du technicien",
    "technicien",
    "intervenant habituel",
  ],
};

/** Devine la correspondance à partir des noms de colonnes (R2.1 à R2.4). */
export function suggestColumnMapping(headers: readonly string[]): ColumnMapping {
  return suggestFieldMapping(headers, IMPORT_FIELDS, SYNONYMS);
}

/** Champs obligatoires laissés sans colonne (R2.5). */
export function missingRequiredFields(mapping: ColumnMapping): readonly ImportField[] {
  return REQUIRED_IMPORT_FIELDS.filter((field) => mapping[field] === null);
}

/** Colonnes affectées à plus d'un champ (R2.4). */
export function duplicatedColumns(mapping: ColumnMapping): readonly number[] {
  return columnsUsedTwice(mapping, IMPORT_FIELDS);
}
