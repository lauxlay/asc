import type { CustomerColumnMapping } from "@asc/domain";
import { z } from "zod";
import { customerTypeSchema } from "./customer.contract.js";
import {
  customerAnswersSchema,
  customerMatchSchema,
  importIssueSchema,
} from "./customer-matching.contract.js";
import { differenceChoicesShape, importComparisonSchema } from "./import-comparison.contract.js";
import { columnIndex, csvSchema, importFileNameSchema } from "./parc-import.contract.js";

/** Contrats de l'import des clients et contacts (spec 015). */

export const customerColumnMappingSchema = z.object({
  customerName: columnIndex,
  customerOriginRef: columnIndex,
  customerType: columnIndex,
  contactName: columnIndex,
  contactRole: columnIndex,
  contactEmail: columnIndex,
  contactPhone: columnIndex,
}) satisfies z.ZodType<CustomerColumnMapping>;

/** Client d'aperçu, avec ses contacts à créer. */
export const customerImportPreviewRowSchema = z.object({
  key: z.string(),
  name: z.string(),
  originRefs: z.array(z.string()),
  type: customerTypeSchema.nullable(),
  /** `false` = client déjà enregistré. */
  isNew: z.boolean(),
  contactNames: z.array(z.string()),
});

/** `mapping` absent = laisser le serveur proposer sa correspondance. */
export const analyzeCustomerImportRequestSchema = z.object({
  csv: csvSchema,
  mapping: customerColumnMappingSchema.nullable().default(null),
  ...customerAnswersSchema.shape,
  ...differenceChoicesShape,
});

export const analyzeCustomerImportResponseSchema = z.object({
  headers: z.array(z.string()),
  mapping: customerColumnMappingSchema,
  rowCount: z.number().int().nonnegative(),
  createdCustomerCount: z.number().int().nonnegative(),
  reusedCustomerCount: z.number().int().nonnegative(),
  createdContactCount: z.number().int().nonnegative(),
  /** Contacts du fichier déjà enregistrés. */
  keptContactCount: z.number().int().nonnegative(),
  untypedCustomerCount: z.number().int().nonnegative(),
  customerMatches: z.array(customerMatchSchema),
  comparison: importComparisonSchema,
  issues: z.array(importIssueSchema),
  notices: z.array(importIssueSchema),
  preview: z.array(customerImportPreviewRowSchema),
});

export const commitCustomerImportRequestSchema = z.object({
  csv: csvSchema,
  fileName: importFileNameSchema,
  mapping: customerColumnMappingSchema,
  ...customerAnswersSchema.shape,
  ...differenceChoicesShape,
});

export const commitCustomerImportResponseSchema = z.object({
  /** Fiches déjà là et mises à jour (spec 018). */
  updatedRecordCount: z.number().int().nonnegative(),
  createdCustomerCount: z.number().int().nonnegative(),
  reusedCustomerCount: z.number().int().nonnegative(),
  createdContactCount: z.number().int().nonnegative(),
});

export type AnalyzeCustomerImportRequest = z.infer<typeof analyzeCustomerImportRequestSchema>;
export type AnalyzeCustomerImportResponse = z.infer<typeof analyzeCustomerImportResponseSchema>;
export type CommitCustomerImportRequest = z.infer<typeof commitCustomerImportRequestSchema>;
export type CommitCustomerImportResponse = z.infer<typeof commitCustomerImportResponseSchema>;
