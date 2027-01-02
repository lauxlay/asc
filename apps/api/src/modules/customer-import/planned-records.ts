import { randomUUID } from "node:crypto";
import { MAX_CSV_ROWS } from "@asc/contracts";
import {
  type Contact,
  type Customer,
  DomainError,
  type Id,
  type ImportIssue,
  type PlannedContact,
  type PlannedCustomer,
} from "@asc/domain";
import { UnprocessableEntityException } from "@nestjs/common";

/**
 * Passage d'un plan d'import aux fiches à enregistrer, commun aux deux imports
 * (spec 015). Rien n'est décidé ici : les règles vivent dans `@asc/domain`.
 */

export interface CustomerRecords {
  /** Clients nouveaux, et clients existants qui gagnent une référence. */
  readonly toSave: readonly Customer[];
  readonly idOf: (key: string) => Id;
}

export function customerRecordsOf(
  tenantId: Id,
  planned: readonly PlannedCustomer[],
  existing: readonly Customer[],
): CustomerRecords {
  const existingById = new Map(existing.map((customer) => [customer.id, customer]));
  const idByKey = new Map<string, Id>();
  const toSave: Customer[] = [];

  for (const customer of planned) {
    const known = customer.existingId === null ? undefined : existingById.get(customer.existingId);
    if (known !== undefined) {
      idByKey.set(customer.key, known.id);
      if (customer.changed) {
        toSave.push({ ...known, originRefs: customer.originRefs });
      }
      continue;
    }
    if (customer.type === null) {
      // Inatteignable : un client sans type est une erreur du plan, et un plan
      // en erreur n'est jamais exécuté.
      throw new DomainError(`Client sans type : ${customer.name}`);
    }
    const id = randomUUID();
    idByKey.set(customer.key, id);
    toSave.push({
      id,
      tenantId,
      name: customer.name,
      type: customer.type,
      originRefs: customer.originRefs,
    });
  }
  return { toSave, idOf: (key) => required(idByKey, key, "Client") };
}

export function contactRecordsOf(
  tenantId: Id,
  planned: readonly PlannedContact[],
  customerIdOf: (key: string) => Id,
  siteIdOf: (key: string) => Id,
): readonly Contact[] {
  return planned.map((contact) => ({
    id: randomUUID(),
    tenantId,
    customerId: customerIdOf(contact.customerKey),
    siteId: contact.siteKey === null ? null : siteIdOf(contact.siteKey),
    name: contact.name,
    role: contact.role,
    email: contact.email,
    phone: contact.phone,
  }));
}

/** Mieux vaut échouer bruyamment qu'écrire une fiche orpheline. */
export function required(ids: ReadonlyMap<string, Id>, key: string, label: string): Id {
  const id = ids.get(key);
  if (id === undefined) {
    throw new DomainError(`${label} introuvable pour la clé ${key}`);
  }
  return id;
}

export function assertRowCount(rowCount: number): void {
  if (rowCount > MAX_CSV_ROWS) {
    throw new UnprocessableEntityException({
      message: `Le fichier dépasse ${MAX_CSV_ROWS} lignes`,
      issues: [],
    });
  }
}

/** Tout ou rien : un seul problème, et rien n'est écrit (spec 004, R4.3). */
export function assertExecutable(issues: readonly ImportIssue[]): void {
  if (issues.length > 0) {
    throw new UnprocessableEntityException({
      message: "Le fichier comporte des erreurs : rien n'a été importé",
      issues,
    });
  }
}
