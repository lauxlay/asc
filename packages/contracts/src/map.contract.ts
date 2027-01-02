import { type GeoPoint, LOCATION_STATUSES, type SiteLocation } from "@asc/domain";
import { z } from "zod";
import { complianceRowStatusSchema } from "./compliance.contract.js";
import { isoDateSchema } from "./iso-date.schema.js";
import { equipmentTypeSchema } from "./unit.contract.js";

/** Contrats de la carte et des positions (spec 019). */

/** Corps de `PUT /sites/:id/location` et `PUT /units/:id/location`. */
export const geoPointSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
}) satisfies z.ZodType<GeoPoint>;

export const siteLocationSchema = z.object({
  status: z.enum(LOCATION_STATUSES),
  point: geoPointSchema.nullable(),
  source: z.enum(["address", "manual"]).nullable(),
  matchedAddress: z.string().nullable(),
}) satisfies z.ZodType<SiteLocation>;

/** Rendu par toutes les routes de position : celle de l'immeuble et de ses appareils placés à part. */
export const siteLocationResponseSchema = z.object({
  location: siteLocationSchema,
  ownUnitPoints: z.array(z.object({ unitId: z.string(), point: geoPointSchema })),
  /** `false` = service d'adresses coupé ou en panne : « en attente » peut durer. */
  isAddressServiceAvailable: z.boolean(),
});

export const mapUnitSchema = z.object({
  id: z.string(),
  reference: z.string(),
  equipmentType: equipmentTypeSchema,
  status: complianceRowStatusSchema,
  /** Date limite de la prochaine visite, `null` si elle n'est pas calculable. */
  visitDueOn: isoDateSchema.nullable(),
  /** Position propre, `null` = celle de l'immeuble. */
  point: geoPointSchema.nullable(),
});

export const mapSiteSchema = z.object({
  id: z.string(),
  name: z.string(),
  addressLine: z.string(),
  postalCode: z.string(),
  city: z.string(),
  customerId: z.string().nullable(),
  customerName: z.string().nullable(),
  location: siteLocationSchema,
  units: z.array(mapUnitSchema),
});

/** Réponse de `GET /map`. */
export const mapResponseSchema = z.object({
  evaluatedOn: isoDateSchema,
  isAddressServiceAvailable: z.boolean(),
  sites: z.array(mapSiteSchema),
});

export type GeoPointRequest = z.infer<typeof geoPointSchema>;
export type SiteLocationResponse = z.infer<typeof siteLocationResponseSchema>;
export type MapResponse = z.infer<typeof mapResponseSchema>;
export type MapSiteResponse = z.infer<typeof mapSiteSchema>;
