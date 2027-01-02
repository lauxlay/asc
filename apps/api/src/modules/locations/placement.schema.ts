import type { Placement } from "@asc/domain";
import { z } from "zod";

/** Schéma de **persistance** d'une position (spec 019). */
export const placementSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  point: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .nullable(),
  source: z.enum(["address", "manual"]),
  reliable: z.boolean(),
  address: z.string(),
  matchedAddress: z.string().nullable(),
}) satisfies z.ZodType<Placement>;
