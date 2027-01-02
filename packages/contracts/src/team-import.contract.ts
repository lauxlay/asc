import type { TeamColumnMapping } from "@asc/domain";
import { z } from "zod";
import { importIssueSchema } from "./customer-matching.contract.js";
import { differenceChoicesShape, importComparisonSchema } from "./import-comparison.contract.js";
import { columnIndex, csvSchema, importFileNameSchema } from "./parc-import.contract.js";

/** Contrats de l'import de l'équipe (spec 020, R6). */

export const teamColumnMappingSchema = z.object({
  memberName: columnIndex,
  memberFirstName: columnIndex,
  memberOriginRef: columnIndex,
  memberEmail: columnIndex,
  memberPhone: columnIndex,
  sector: columnIndex,
  workingDays: columnIndex,
  startingPoint: columnIndex,
  qualification: columnIndex,
  qualificationExpiresOn: columnIndex,
}) satisfies z.ZodType<TeamColumnMapping>;

const count = z.number().int().nonnegative();

/** Personne d'aperçu, telle que l'import l'a comprise. */
export const teamImportPreviewRowSchema = z.object({
  name: z.string(),
  originRefs: z.array(z.string()),
  sectorNames: z.array(z.string()),
  /** « lundi au vendredi » ; `null` = non renseigné. */
  workingDays: z.string().nullable(),
  qualificationNames: z.array(z.string()),
});

/** `mapping` absent = laisser le serveur proposer sa correspondance. */
export const analyzeTeamImportRequestSchema = z.object({
  csv: csvSchema,
  mapping: teamColumnMappingSchema.nullable().default(null),
  ...differenceChoicesShape,
});

export const analyzeTeamImportResponseSchema = z.object({
  headers: z.array(z.string()),
  mapping: teamColumnMappingSchema,
  rowCount: count,
  createdMemberCount: count,
  /** Personnes du fichier déjà dans l'équipe. */
  reusedMemberCount: count,
  createdSectorCount: count,
  comparison: importComparisonSchema,
  issues: z.array(importIssueSchema),
  /** À savoir, sans bloquer l'import. */
  notices: z.array(importIssueSchema),
  /** Les premières personnes à créer. */
  preview: z.array(teamImportPreviewRowSchema),
});

export const commitTeamImportRequestSchema = z.object({
  csv: csvSchema,
  fileName: importFileNameSchema,
  mapping: teamColumnMappingSchema,
  ...differenceChoicesShape,
});

export const commitTeamImportResponseSchema = z.object({
  createdMemberCount: count,
  reusedMemberCount: count,
  createdSectorCount: count,
  updatedRecordCount: count,
});

export type AnalyzeTeamImportRequest = z.infer<typeof analyzeTeamImportRequestSchema>;
export type AnalyzeTeamImportResponse = z.infer<typeof analyzeTeamImportResponseSchema>;
export type CommitTeamImportRequest = z.infer<typeof commitTeamImportRequestSchema>;
export type CommitTeamImportResponse = z.infer<typeof commitTeamImportResponseSchema>;
