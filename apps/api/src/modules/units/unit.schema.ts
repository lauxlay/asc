import { EQUIPMENT_TYPES, type IsoDate, isIsoDate, type Unit } from "@asc/domain";
import { z } from "zod";

/**
 * Schéma de **persistance** d'un appareil.
 *
 * Un fichier lu depuis le disque est une donnée entrante : elle est parsée
 * comme n'importe quelle frontière (07-phase0-fondations.md). Ce schéma décrit
 * le format sur disque, distinct des schémas d'API de `packages/contracts`.
 */

const isoDateSchema = z.custom<IsoDate>((value) => typeof value === "string" && isIsoDate(value), {
  message: "Date ISO invalide (attendu YYYY-MM-DD)",
});

export const unitSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  siteId: z.string().min(1),
  /** Ajouté au lot L1.10 : tout appareil antérieur est un ascenseur (spec 011, R6). */
  equipmentType: z.enum(EQUIPMENT_TYPES).default("elevator"),
  /**
   * Ajouté au lot L1.1 : absent des fichiers écrits avant. Le défaut est une
   * valeur visiblement provisoire, à corriger par l'utilisateur — inventer un
   * repère plausible serait pire que d'avouer qu'on ne le connaît pas.
   */
  reference: z.string().min(1).default("Sans repère"),
  commissionedOn: isoDateSchema.nullable(),
  lastStatutoryInspectionOn: isoDateSchema.nullable(),
  /** Ajouté au lot L1.13 : inconnue sur tout appareil antérieur (spec 014). */
  lastVisitBeforeTakeoverOn: isoDateSchema.nullable().default(null),
  /** Ajouté au lot L1.17 : absent des fichiers écrits avant (spec 015). */
  originRefs: z.array(z.string().min(1)).readonly().default([]),
}) satisfies z.ZodType<Unit>;

/** Le schéma et l'entité du domaine ne peuvent pas diverger sans casser le typecheck. */
export type PersistedUnit = z.infer<typeof unitSchema>;
