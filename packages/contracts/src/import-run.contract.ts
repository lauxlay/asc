import { IMPORT_KINDS, type ImportCounts } from "@asc/domain";
import { z } from "zod";

/** Contrats du journal des imports (spec 017). */

const count = z.number().int().nonnegative();

export const importKindSchema = z.enum(IMPORT_KINDS);

export const importCountsSchema = z.object({
  customers: count,
  contacts: count,
  sites: count,
  units: count,
  contracts: count,
  visits: count,
  sectors: count,
  members: count,
  updated: count,
  kept: count,
}) satisfies z.ZodType<ImportCounts>;

export const importRunResponseSchema = z.object({
  id: z.string(),
  kind: importKindSchema,
  fileName: z.string().nullable(),
  importedAt: z.string(),
  /** Nom de l'auteur, et non son identifiant : c'est lui qu'on affiche. */
  importedByName: z.string(),
  counts: importCountsSchema,
  cancelledAt: z.string().nullable(),
  cancelledByName: z.string().nullable(),
});

export const importRunListResponseSchema = z.object({
  items: z.array(importRunResponseSchema),
});

/** Nombre d'obstacles détaillés : au-delà, la liste n'apprend plus rien. */
export const MAX_CANCELLATION_BLOCKERS = 20;

/** Ce que l'annulation ferait, ou ce qui l'empêche (R4). */
export const importCancellationResponseSchema = z.object({
  canCancel: z.boolean(),
  /** Imports suivants à annuler d'abord. */
  blockingRuns: z.array(importRunResponseSchema),
  blockers: z.array(z.string()).max(MAX_CANCELLATION_BLOCKERS),
  blockerCount: count,
  /** Fiches qui seraient supprimées ; `updated` = remises comme avant, `kept` = choix oubliés. */
  counts: importCountsSchema,
});

export type ImportRunResponse = z.infer<typeof importRunResponseSchema>;
export type ImportRunListResponse = z.infer<typeof importRunListResponseSchema>;
export type ImportCancellationResponse = z.infer<typeof importCancellationResponseSchema>;
