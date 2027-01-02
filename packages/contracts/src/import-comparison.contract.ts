import {
  COMPARED_FIELDS,
  DIFFERENCE_CHOICES,
  type DifferenceChoices,
  type ImportDifference,
} from "@asc/domain";
import { z } from "zod";

/** Comparaison d'un fichier redéposé avec le parc (spec 018), commune aux trois imports. */

/** Au-delà, une liste qui n'attend pas de réponse ne se lit plus. */
export const MAX_COMPARISON_ROWS = 20;

const differenceChoiceSchema = z.enum(DIFFERENCE_CHOICES);

/** Réponses par clé de différence ; elles voyagent avec le fichier. */
export const differenceChoicesShape = {
  differenceChoices: z.record(z.string(), differenceChoiceSchema).default({}),
} satisfies Record<string, z.ZodType<DifferenceChoices>>;

export const importDifferenceSchema = z.object({
  key: z.string(),
  subject: z.string(),
  field: z.enum(COMPARED_FIELDS),
  ours: z.string().nullable(),
  written: z.string().nullable(),
  lineNumber: z.number().int().positive(),
  kind: z.enum(["question", "update"]),
  choice: differenceChoiceSchema.nullable(),
}) satisfies z.ZodType<ImportDifference>;

export const importComparisonSchema = z.object({
  /** Toutes : chacune attend une réponse. */
  questions: z.array(importDifferenceSchema),
  /** Les premières valeurs mises à jour sans question, et leur nombre. */
  updates: z.array(importDifferenceSchema).max(MAX_COMPARISON_ROWS),
  updateCount: z.number().int().nonnegative(),
  /** Les premières fiches absentes du fichier, et leur nombre. */
  missing: z.array(z.string()).max(MAX_COMPARISON_ROWS),
  missingCount: z.number().int().nonnegative(),
});

export type ImportDifferenceResponse = z.infer<typeof importDifferenceSchema>;
export type ImportComparisonResponse = z.infer<typeof importComparisonSchema>;
