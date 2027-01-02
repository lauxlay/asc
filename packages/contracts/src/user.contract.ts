import { type TeamMember, type User, WEEKDAYS } from "@asc/domain";
import { z } from "zod";
import { userRoleSchema } from "./auth.contract.js";
import { isoDateSchema } from "./iso-date.schema.js";

/**
 * Contrats de l'API `users` : comptes (spec 008, R1) et fiches d'équipe
 * (spec 020).
 *
 * Le mot de passe ne figure sur **aucune** réponse, ni en clair ni haché : il
 * entre à la création et n'en ressort jamais.
 */

/**
 * Longueur minimale du mot de passe initial.
 *
 * Douze caractères et aucune contrainte de composition : c'est la
 * recommandation ANSSI, et les règles de symboles obligatoires produisent des
 * mots de passe plus courts et plus prévisibles.
 */
export const MIN_PASSWORD_LENGTH = 12;

/** Identité seule : ce qu'une ligne du planning a le droit de montrer (spec 020, R10). */
export const userIdentitySchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  email: z.string().nullable(),
  name: z.string(),
  role: userRoleSchema,
  active: z.boolean(),
}) satisfies z.ZodType<User>;

const weekdaySchema = z.literal(WEEKDAYS);

export const qualificationSchema = z.object({
  name: z.string().trim().min(1),
  expiresOn: isoDateSchema.nullable(),
});

export const userResponseSchema = userIdentitySchema.extend({
  hasAccount: z.boolean(),
  isFieldWorker: z.boolean(),
  phone: z.string().nullable(),
  sectorIds: z.array(z.string()).readonly(),
  workingDays: z.array(weekdaySchema).readonly(),
  startingPoint: z.string().nullable(),
  qualifications: z.array(qualificationSchema).readonly(),
  originRefs: z.array(z.string()).readonly(),
}) satisfies z.ZodType<TeamMember>;

/** Vide vaut `null`, jamais `""`. */
const optionalText = z
  .string()
  .trim()
  .nullable()
  .transform((value) => (value === "" ? null : value));

const accountShape = {
  email: z.string().trim().min(1).email(),
  password: z.string().min(MIN_PASSWORD_LENGTH),
};

/**
 * Création : le mot de passe initial est **choisi par l'administrateur et
 * transmis hors de l'outil** (R1.4). Ni invitation par e-mail, ni lien de
 * réinitialisation — la Phase 0 n'a pas de service d'e-mail.
 */
export const createUserRequestSchema = z.object({
  ...accountShape,
  name: z.string().trim().min(1),
  role: userRoleSchema,
  /** Absent : sur le terrain si c'est un technicien (spec 020, R1.1). */
  isFieldWorker: z.boolean().optional(),
});

/** Ouvre le compte d'une personne reprise d'un fichier (spec 020, R2.2). */
export const openAccountRequestSchema = z.object(accountShape);

/**
 * `PATCH` : désactiver, réactiver, corriger un nom, tenir la fiche d'équipe.
 *
 * L'email n'est pas modifiable — c'est l'identité de connexion. Le rôle non
 * plus : il ne gouverne aucune permission aujourd'hui (registre des décisions,
 * A2), le laisser changer donnerait une illusion de contrôle.
 */
export const updateUserRequestSchema = z
  .object({
    name: z.string().trim().min(1),
    active: z.boolean(),
    isFieldWorker: z.boolean(),
    phone: optionalText,
    sectorIds: z.array(z.string().min(1)),
    workingDays: z.array(weekdaySchema),
    startingPoint: optionalText,
    qualifications: z.array(qualificationSchema),
  })
  .partial();

export const userListResponseSchema = z.object({
  items: z.array(userResponseSchema),
});

export type UserIdentity = z.infer<typeof userIdentitySchema>;
export type UserResponse = z.infer<typeof userResponseSchema>;
export type OpenAccountRequest = z.infer<typeof openAccountRequestSchema>;
export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;
export type UserListResponse = z.infer<typeof userListResponseSchema>;
