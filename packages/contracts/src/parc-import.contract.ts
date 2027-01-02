import type { ColumnMapping } from "@asc/domain";
import { z } from "zod";
import {
  customerAnswersSchema,
  customerMatchSchema,
  importIssueSchema,
} from "./customer-matching.contract.js";
import { differenceChoicesShape, importComparisonSchema } from "./import-comparison.contract.js";
import { isoDateSchema } from "./iso-date.schema.js";
import { equipmentTypeSchema } from "./unit.contract.js";

/**
 * Contrats de l'import de parc (spec 004).
 *
 * Le fichier voyage en texte dans le corps JSON : pas de multipart à parser ni
 * de fichier temporaire à stocker et à nettoyer. L'analyse ne garde aucun état
 * — le navigateur renvoie le même CSV à la confirmation, avec la
 * correspondance validée.
 */

/**
 * Bornes du fichier accepté.
 *
 * 800 000 caractères tiennent sous la limite de corps par défaut de Fastify
 * (1 Mo) une fois encodés en JSON, et couvrent très largement le parc d'une
 * PME : 1 500 appareils pèsent environ 120 Ko.
 */
export const MAX_CSV_LENGTH = 800_000;
export const MAX_CSV_ROWS = 5_000;

export const csvSchema = z
  .string()
  .min(1, "Le fichier est vide")
  .max(MAX_CSV_LENGTH, `Le fichier dépasse ${MAX_CSV_LENGTH} caractères`);

/** Nom du fichier déposé, pour le journal des imports (spec 017). */
export const importFileNameSchema = z.string().trim().min(1).max(255).nullable().default(null);

/** Index de colonne, ou `null` quand le champ n'est alimenté par aucune. */
export const columnIndex = z.number().int().nonnegative().nullable();

export const columnMappingSchema = z.object({
  siteName: columnIndex,
  addressLine: columnIndex,
  postalCode: columnIndex,
  city: columnIndex,
  reference: columnIndex,
  /** Ajouté par la spec 011 : facultatif, pour les clients déjà ouverts. */
  equipmentType: columnIndex.default(null),
  commissionedOn: columnIndex,
  lastStatutoryInspectionOn: columnIndex,
  /** Ajouté par la spec 014 : facultatif, comme le type d'appareil. */
  lastVisitBeforeTakeoverOn: columnIndex.default(null),
  /** Ajoutés par la spec 015 : tous facultatifs. */
  siteOriginRef: columnIndex.default(null),
  unitOriginRef: columnIndex.default(null),
  customerOriginRef: columnIndex.default(null),
  customerName: columnIndex.default(null),
  accessInfo: columnIndex.default(null),
  guardianName: columnIndex.default(null),
  guardianPhone: columnIndex.default(null),
  /** Ajouté par la spec 020 : facultatif. */
  usualTechnician: columnIndex.default(null),
}) satisfies z.ZodType<ColumnMapping>;

/** Ligne d'aperçu : ce que l'import créerait, tel qu'il l'a compris. */
export const importPreviewRowSchema = z.object({
  lineNumber: z.number().int().positive(),
  siteName: z.string(),
  addressLine: z.string(),
  postalCode: z.string(),
  city: z.string(),
  reference: z.string(),
  equipmentType: equipmentTypeSchema,
  commissionedOn: isoDateSchema.nullable(),
  lastStatutoryInspectionOn: isoDateSchema.nullable(),
  lastVisitBeforeTakeoverOn: isoDateSchema.nullable(),
  /** Nom du client, ou `null` si la ligne n'en donne pas. */
  customerName: z.string().nullable(),
  /** `false` = l'appareil rejoint un immeuble déjà au parc. */
  siteIsNew: z.boolean(),
});

/** `mapping` absent = laisser le serveur proposer sa correspondance. */
export const analyzeImportRequestSchema = z.object({
  csv: csvSchema,
  mapping: columnMappingSchema.nullable().default(null),
  ...customerAnswersSchema.shape,
  ...differenceChoicesShape,
});

export const analyzeImportResponseSchema = z.object({
  separator: z.string(),
  headers: z.array(z.string()),
  /** Correspondance effectivement appliquée : celle fournie, ou la suggestion. */
  mapping: columnMappingSchema,
  /** Correspondance devinée, pour permettre de revenir à la proposition. */
  suggestedMapping: columnMappingSchema,
  rowCount: z.number().int().nonnegative(),
  createdSiteCount: z.number().int().nonnegative(),
  reusedSiteCount: z.number().int().nonnegative(),
  /** Appareils à créer. */
  unitCount: z.number().int().nonnegative(),
  /** Appareils du fichier déjà au parc. */
  reusedUnitCount: z.number().int().nonnegative(),
  createdCustomerCount: z.number().int().nonnegative(),
  createdContactCount: z.number().int().nonnegative(),
  /** Clients à créer dont le fichier ne dit pas le type (spec 015, R5). */
  untypedCustomerCount: z.number().int().nonnegative(),
  customerMatches: z.array(customerMatchSchema),
  comparison: importComparisonSchema,
  issues: z.array(importIssueSchema),
  /** À savoir, sans bloquer l'import. */
  notices: z.array(importIssueSchema),
  preview: z.array(importPreviewRowSchema),
});

export const commitImportRequestSchema = z.object({
  csv: csvSchema,
  fileName: importFileNameSchema,
  mapping: columnMappingSchema,
  ...customerAnswersSchema.shape,
  ...differenceChoicesShape,
});

export const commitImportResponseSchema = z.object({
  /** Fiches déjà là et mises à jour (spec 018). */
  updatedRecordCount: z.number().int().nonnegative(),
  createdSiteCount: z.number().int().nonnegative(),
  reusedSiteCount: z.number().int().nonnegative(),
  createdUnitCount: z.number().int().nonnegative(),
  createdCustomerCount: z.number().int().nonnegative(),
  createdContactCount: z.number().int().nonnegative(),
});

export type ImportPreviewRow = z.infer<typeof importPreviewRowSchema>;
export type AnalyzeImportRequest = z.infer<typeof analyzeImportRequestSchema>;
export type AnalyzeImportResponse = z.infer<typeof analyzeImportResponseSchema>;
export type CommitImportRequest = z.infer<typeof commitImportRequestSchema>;
export type CommitImportResponse = z.infer<typeof commitImportResponseSchema>;
