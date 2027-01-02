import type { Site } from "@asc/domain";
import { z } from "zod";

/**
 * Contrats de l'API `sites` (immeubles).
 *
 * Ni `id` ni `tenantId` ne sont acceptés en entrée : l'identifiant est généré
 * par le serveur (UUID applicatif, ADR-001) et le tenant vient du jeton, jamais
 * du client.
 */

/** Champ d'adresse : non vide une fois les espaces de bord retirés. */
const addressField = z.string().trim().min(1);

/** Codes, clés, consignes : vide vaut `null`, jamais `""` (spec 015). */
const accessInfoField = z
  .string()
  .trim()
  .nullable()
  .transform((value) => (value === "" ? null : value));

export const siteResponseSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  customerId: z.string().nullable(),
  name: z.string(),
  addressLine: z.string(),
  postalCode: z.string(),
  city: z.string(),
  accessInfo: z.string().nullable(),
  usualTechnicianId: z.string().nullable(),
  originRefs: z.array(z.string()).readonly(),
}) satisfies z.ZodType<Site>;

export const createSiteRequestSchema = z.object({
  /** `null` = immeuble saisi avant que son client ne soit connu (spec 003, R1). */
  customerId: z.string().trim().min(1).nullable().default(null),
  name: addressField,
  addressLine: addressField,
  postalCode: addressField,
  city: addressField,
  accessInfo: accessInfoField.default(null),
});

/**
 * `PATCH` : seuls les champs fournis sont modifiés.
 *
 * Écrit en entier plutôt que dérivé de la création : `.partial()` garde les
 * valeurs par défaut, et renommer un immeuble le détachait de son client.
 */
export const updateSiteRequestSchema = z
  .object({
    customerId: z.string().trim().min(1).nullable(),
    name: addressField,
    addressLine: addressField,
    postalCode: addressField,
    city: addressField,
    accessInfo: accessInfoField,
    /** Technicien habituel (spec 020, R4) ; `null` = aucun. */
    usualTechnicianId: z.string().trim().min(1).nullable(),
  })
  .partial();

export const siteListResponseSchema = z.object({
  items: z.array(siteResponseSchema),
});

/**
 * Filtre de `GET /sites`.
 *
 * `q` absent ou blanc rend tout le parc (spec 002, R2.4) : un champ de
 * recherche vide ne doit pas vider la liste.
 */
export const siteListQuerySchema = z.object({
  q: z.string().optional(),
  /** Restreint la liste aux immeubles d'un client (spec 003). */
  customerId: z.string().trim().min(1).optional(),
});

export type SiteResponse = z.infer<typeof siteResponseSchema>;
export type CreateSiteRequest = z.infer<typeof createSiteRequestSchema>;
export type UpdateSiteRequest = z.infer<typeof updateSiteRequestSchema>;
export type SiteListResponse = z.infer<typeof siteListResponseSchema>;
export type SiteListQuery = z.infer<typeof siteListQuerySchema>;
