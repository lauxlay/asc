import type { Sector } from "@asc/domain";
import { z } from "zod";

/** Schéma de **persistance** d'un secteur (spec 020). */
export const sectorSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  name: z.string().min(1),
  postalCodes: z.array(z.string().min(1)).readonly(),
  originRefs: z.array(z.string().min(1)).readonly(),
}) satisfies z.ZodType<Sector>;
