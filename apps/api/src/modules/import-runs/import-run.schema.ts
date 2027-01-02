import {
  CONTRACT_TYPES,
  type Contact,
  type Contract,
  CUSTOMER_TYPES,
  type Customer,
  EQUIPMENT_TYPES,
  IMPORT_KINDS,
  type ImportRun,
  type ImprintedRecord,
  type IsoDate,
  isIsoDate,
  type Site,
  type TeamMember,
  type Unit,
  type UpdatedRecord,
} from "@asc/domain";
import { z } from "zod";
import { persistedUserSchema } from "../users/user.schema.js";

/** Schéma de **persistance** du journal des imports (spec 017). */

const id = z.string().min(1);
const count = z.number().int().nonnegative();

const imprintedRecordSchema = z.object({
  id,
  imprint: z.record(z.string(), z.string()),
}) satisfies z.ZodType<ImprintedRecord>;

const refsSchema = z.array(z.string()).readonly();
const isoDaySchema = z.custom<IsoDate>((value) => typeof value === "string" && isIsoDate(value), {
  message: "Date ISO invalide (attendu YYYY-MM-DD)",
});

/**
 * Valeurs d'avant (spec 018, R6). Sans valeur par défaut : un champ absent n'a
 * pas été changé par l'import, et l'annulation ne doit pas y toucher.
 */
const updatedCustomerSchema = imprintedRecordSchema.extend({
  previous: z.object({
    name: z.string().optional(),
    type: z.enum(CUSTOMER_TYPES).optional(),
    originRefs: refsSchema.optional(),
  }),
}) satisfies z.ZodType<UpdatedRecord<Customer>>;

const updatedContactSchema = imprintedRecordSchema.extend({
  previous: z.object({
    role: z.string().optional(),
    email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
  }),
}) satisfies z.ZodType<UpdatedRecord<Contact>>;

const updatedSiteSchema = imprintedRecordSchema.extend({
  previous: z.object({
    customerId: id.nullable().optional(),
    name: z.string().optional(),
    addressLine: z.string().optional(),
    postalCode: z.string().optional(),
    city: z.string().optional(),
    accessInfo: z.string().nullable().optional(),
    usualTechnicianId: id.nullable().optional(),
    originRefs: refsSchema.optional(),
  }),
}) satisfies z.ZodType<UpdatedRecord<Site>>;

const updatedUnitSchema = imprintedRecordSchema.extend({
  previous: z.object({
    equipmentType: z.enum(EQUIPMENT_TYPES).optional(),
    reference: z.string().optional(),
    commissionedOn: isoDaySchema.nullable().optional(),
    lastStatutoryInspectionOn: isoDaySchema.nullable().optional(),
    lastVisitBeforeTakeoverOn: isoDaySchema.nullable().optional(),
    originRefs: refsSchema.optional(),
  }),
}) satisfies z.ZodType<UpdatedRecord<Unit>>;

const updatedContractSchema = imprintedRecordSchema.extend({
  previous: z.object({
    type: z.enum(CONTRACT_TYPES).optional(),
    startsOn: isoDaySchema.optional(),
    endsOn: isoDaySchema.nullable().optional(),
    unitIds: z.array(id).readonly().optional(),
  }),
}) satisfies z.ZodType<UpdatedRecord<Contract>>;

const profile = persistedUserSchema.shape;

/** `removeDefault` : une valeur d'avant absente doit le rester. */
const updatedMemberSchema = imprintedRecordSchema.extend({
  previous: z.object({
    name: z.string().optional(),
    email: z.string().nullable().optional(),
    phone: profile.phone.removeDefault().optional(),
    sectorIds: profile.sectorIds.removeDefault().optional(),
    workingDays: profile.workingDays.removeDefault().optional(),
    startingPoint: profile.startingPoint.removeDefault().optional(),
    qualifications: profile.qualifications.removeDefault().optional(),
    originRefs: refsSchema.optional(),
  }),
}) satisfies z.ZodType<UpdatedRecord<TeamMember>>;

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
    /** Ajoutés par la spec 020, comme les listes vides par défaut plus bas. */
    sectors: count.default(0),
    members: count.default(0),
    updated: count,
    /** Ajouté par la spec 018, comme les trois listes vides par défaut plus bas. */
    kept: count.default(0),
  }),
  changes: z.object({
    created: z.object({
      customers: z.array(imprintedRecordSchema).readonly(),
      contacts: z.array(imprintedRecordSchema).readonly(),
      sites: z.array(imprintedRecordSchema).readonly(),
      units: z.array(imprintedRecordSchema).readonly(),
      contracts: z.array(imprintedRecordSchema).readonly(),
      sectors: z.array(imprintedRecordSchema).readonly().default([]),
      members: z.array(imprintedRecordSchema).readonly().default([]),
      visitIds: z.array(id).readonly(),
    }),
    updated: z.object({
      customers: z.array(updatedCustomerSchema).readonly(),
      contacts: z.array(updatedContactSchema).readonly().default([]),
      sites: z.array(updatedSiteSchema).readonly(),
      units: z.array(updatedUnitSchema).readonly().default([]),
      contracts: z.array(updatedContractSchema).readonly().default([]),
      members: z.array(updatedMemberSchema).readonly().default([]),
    }),
    movedVisits: z
      .array(z.object({ id, from: isoDaySchema, to: isoDaySchema }))
      .readonly()
      .default([]),
    kept: z.array(imprintedRecordSchema).readonly().default([]),
  }),
}) satisfies z.ZodType<ImportRun>;
