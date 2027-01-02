import { type IsoDate, isIsoDate, USER_ROLES, WEEKDAYS } from "@asc/domain";
import { z } from "zod";
import type { PersistedUser } from "./user.repository.js";

/**
 * Schéma de persistance d'un utilisateur — le format sur disque, pas l'API.
 *
 * `name` et `active` arrivent au lot L1.7 sur une collection déjà écrite : ils
 * portent donc un défaut, sans quoi l'API ne redémarrerait plus sur le stock
 * existant (ADR-002, volume persistant). Le nom par défaut est **visiblement
 * provisoire** plutôt que plausible — mieux vaut un trou qu'on voit.
 */
export const persistedUserSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  email: z.string().min(1).nullable(),
  name: z.string().min(1).default("Sans nom"),
  role: z.enum(USER_ROLES),
  active: z.boolean().default(true),
  passwordHash: z.string().min(1).nullable(),
  /**
   * Ajoutés au lot L1.20 (spec 020). Sur le terrain par défaut : jusque-là,
   * tout compte actif avait sa ligne au planning, et aucune ne doit disparaître.
   */
  isFieldWorker: z.boolean().default(true),
  phone: z.string().min(1).nullable().default(null),
  sectorIds: z.array(z.string().min(1)).readonly().default([]),
  workingDays: z.array(z.literal(WEEKDAYS)).readonly().default([]),
  startingPoint: z.string().min(1).nullable().default(null),
  qualifications: z
    .array(
      z.object({
        name: z.string().min(1),
        expiresOn: z
          .custom<IsoDate>((value) => typeof value === "string" && isIsoDate(value), {
            message: "Date ISO invalide (attendu YYYY-MM-DD)",
          })
          .nullable(),
      }),
    )
    .readonly()
    .default([]),
  originRefs: z.array(z.string().min(1)).readonly().default([]),
}) satisfies z.ZodType<PersistedUser>;
