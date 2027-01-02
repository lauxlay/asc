import type { CustomerAnswers, CustomerDecision, CustomerMatch } from "@asc/domain";
import { z } from "zod";
import { customerTypeSchema } from "./customer.contract.js";

/**
 * Éléments communs aux deux imports (spec 015) : problèmes du fichier, et
 * questions posées quand un nom de client ressemble à un autre.
 */

export const importIssueSchema = z.object({
  /** `null` pour une erreur portant sur le fichier entier. */
  lineNumber: z.number().int().positive().nullable(),
  message: z.string(),
});

export const customerDecisionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("create") }),
  z.object({ kind: z.literal("existing"), customerId: z.string().min(1) }),
  z.object({ kind: z.literal("planned"), key: z.string().min(1) }),
]) satisfies z.ZodType<CustomerDecision>;

export const customerMatchSchema = z.object({
  key: z.string(),
  name: z.string(),
  originRef: z.string().nullable(),
  lineNumber: z.number().int().positive(),
  candidates: z.array(z.object({ name: z.string(), decision: customerDecisionSchema })),
  decision: customerDecisionSchema.nullable(),
}) satisfies z.ZodType<CustomerMatch>;

/**
 * Réponses de l'utilisateur. Absentes = aucune question tranchée.
 *
 * Elles voyagent avec le fichier : le serveur ne garde aucun état d'import
 * (spec 004).
 */
export const customerAnswersSchema = z.object({
  decisions: z.record(z.string(), customerDecisionSchema).default({}),
  defaultCustomerType: customerTypeSchema.nullable().default(null),
}) satisfies z.ZodType<CustomerAnswers>;

export type ImportIssue = z.infer<typeof importIssueSchema>;
