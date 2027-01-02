import type { Sector } from "@asc/domain";
import { z } from "zod";

/** Contrats de l'API `sectors` (spec 020, R3). */

export const sectorResponseSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  postalCodes: z.array(z.string()).readonly(),
  originRefs: z.array(z.string()).readonly(),
}) satisfies z.ZodType<Sector>;

const sectorName = z.string().trim().min(1);
const postalCodes = z.array(
  z
    .string()
    .trim()
    .regex(/^\d{5}$/, "Un code postal a cinq chiffres"),
);

export const createSectorRequestSchema = z.object({
  name: sectorName,
  postalCodes: postalCodes.default([]),
});

export const updateSectorRequestSchema = z.object({ name: sectorName, postalCodes }).partial();

export const sectorListResponseSchema = z.object({ items: z.array(sectorResponseSchema) });

export type SectorResponse = z.infer<typeof sectorResponseSchema>;
export type SectorListResponse = z.infer<typeof sectorListResponseSchema>;
export type CreateSectorRequest = z.infer<typeof createSectorRequestSchema>;
export type UpdateSectorRequest = z.infer<typeof updateSectorRequestSchema>;
