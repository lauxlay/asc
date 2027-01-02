import { type ContractAnswers, type ContractColumnMapping, PAST_END_MEANINGS } from "@asc/domain";
import { z } from "zod";
import { importIssueSchema } from "./customer-matching.contract.js";
import { differenceChoicesShape, importComparisonSchema } from "./import-comparison.contract.js";
import { isoDateSchema } from "./iso-date.schema.js";
import { contractTypeSchema } from "./maintenance-contract.contract.js";
import { columnIndex, csvSchema, importFileNameSchema } from "./parc-import.contract.js";

/** Contrats de l'import des contrats d'entretien (spec 016). */

export const contractColumnMappingSchema = z.object({
  contractReference: columnIndex,
  startsOn: columnIndex,
  endsOn: columnIndex,
  contractType: columnIndex,
  unitRef: columnIndex,
  siteRef: columnIndex,
}) satisfies z.ZodType<ContractColumnMapping>;

/** Réponses de l'utilisateur ; elles voyagent avec le fichier. */
export const contractAnswersSchema = z.object({
  defaultContractType: contractTypeSchema.nullable().default(null),
  pastEndMeaning: z.enum(PAST_END_MEANINGS).nullable().default(null),
}) satisfies z.ZodType<ContractAnswers>;

export const contractImportPreviewRowSchema = z.object({
  reference: z.string(),
  type: contractTypeSchema.nullable(),
  startsOn: isoDateSchema,
  endsOn: isoDateSchema.nullable(),
  unitCount: z.number().int().nonnegative(),
  lineNumber: z.number().int().positive(),
});

/** `mapping` absent = laisser le serveur proposer sa correspondance. */
export const analyzeContractImportRequestSchema = z.object({
  csv: csvSchema,
  mapping: contractColumnMappingSchema.nullable().default(null),
  ...contractAnswersSchema.shape,
  ...differenceChoicesShape,
});

export const analyzeContractImportResponseSchema = z.object({
  headers: z.array(z.string()),
  mapping: contractColumnMappingSchema,
  rowCount: z.number().int().nonnegative(),
  createdContractCount: z.number().int().nonnegative(),
  /** Contrats du fichier déjà enregistrés. */
  keptContractCount: z.number().int().nonnegative(),
  coveredUnitCount: z.number().int().nonnegative(),
  untypedContractCount: z.number().int().nonnegative(),
  pastEndContractCount: z.number().int().nonnegative(),
  comparison: importComparisonSchema,
  issues: z.array(importIssueSchema),
  notices: z.array(importIssueSchema),
  preview: z.array(contractImportPreviewRowSchema),
});

export const commitContractImportRequestSchema = z.object({
  csv: csvSchema,
  fileName: importFileNameSchema,
  mapping: contractColumnMappingSchema,
  ...contractAnswersSchema.shape,
  ...differenceChoicesShape,
});

export const commitContractImportResponseSchema = z.object({
  /** Fiches déjà là et mises à jour (spec 018). */
  updatedRecordCount: z.number().int().nonnegative(),
  createdContractCount: z.number().int().nonnegative(),
  keptContractCount: z.number().int().nonnegative(),
  /** `null` = contrats enregistrés, mais visites à relancer (R7.4). */
  createdVisitCount: z.number().int().nonnegative().nullable(),
});

export type AnalyzeContractImportRequest = z.infer<typeof analyzeContractImportRequestSchema>;
export type AnalyzeContractImportResponse = z.infer<typeof analyzeContractImportResponseSchema>;
export type CommitContractImportRequest = z.infer<typeof commitContractImportRequestSchema>;
export type CommitContractImportResponse = z.infer<typeof commitContractImportResponseSchema>;
