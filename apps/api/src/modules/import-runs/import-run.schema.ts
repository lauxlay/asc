import {
  type CreatedRecord,
  IMPORT_KINDS,
  type ImportRun,
  type PreviousCustomer,
  type PreviousSite,
  type UpdatedRecord,
} from "@asc/domain";
import { z } from "zod";

/** Schéma de **persistance** du journal des imports (spec 017). */

const id = z.string().min(1);
const count = z.number().int().nonnegative();

const createdRecordSchema = z.object({
  id,
  imprint: z.record(z.string(), z.string()),
}) satisfies z.ZodType<CreatedRecord>;

const updatedCustomerSchema = createdRecordSchema.extend({
  previous: z.object({ originRefs: z.array(z.string()).readonly() }),
}) satisfies z.ZodType<UpdatedRecord<PreviousCustomer>>;

/** Sans valeur par défaut : un champ absent n'a pas été changé par l'import. */
const updatedSiteSchema = createdRecordSchema.extend({
  previous: z.object({
    customerId: id.nullable().optional(),
    accessInfo: z.string().nullable().optional(),
    originRefs: z.array(z.string()).readonly().optional(),
  }),
}) satisfies z.ZodType<UpdatedRecord<PreviousSite>>;

export const importRunSchema = z.object({
  id,
  tenantId: id,
  kind: z.enum(IMPORT_KINDS),
  fileName: z.string().nullable(),
  importedAt: z.iso.datetime(),
  importedBy: id,
  cancelledAt: z.iso.datetime().nullable(),
  cancelledBy: id.nullable(),
  counts: z.object({
    customers: count,
    contacts: count,
    sites: count,
    units: count,
    contracts: count,
    visits: count,
    updated: count,
  }),
  changes: z.object({
    created: z.object({
      customers: z.array(createdRecordSchema).readonly(),
      contacts: z.array(createdRecordSchema).readonly(),
      sites: z.array(createdRecordSchema).readonly(),
      units: z.array(createdRecordSchema).readonly(),
      contracts: z.array(createdRecordSchema).readonly(),
      visitIds: z.array(id).readonly(),
    }),
    updated: z.object({
      customers: z.array(updatedCustomerSchema).readonly(),
      sites: z.array(updatedSiteSchema).readonly(),
    }),
  }),
}) satisfies z.ZodType<ImportRun>;
