import type { Contract, Id } from "@asc/domain";
import type { JsonCollectionStore } from "../../storage/json-collection-store.js";
import type { ContractRepository } from "./contract.repository.js";
import { contractSchema } from "./contract.schema.js";

const COLLECTION = "contracts";

/**
 * Adaptateur JSON du port `ContractRepository` — implémentation Phase 0 (ADR-001).
 *
 * Sera remplacé par `SqliteContractRepository` en Phase 1 : la suite de tests
 * de contrat (`contract.repository.contract.ts`) valide alors l'équivalence.
 */
export class JsonContractRepository implements ContractRepository {
  readonly #store: JsonCollectionStore;

  constructor(store: JsonCollectionStore) {
    this.#store = store;
  }

  async findById(tenantId: Id, id: Id): Promise<Contract | null> {
    const contracts = await this.findAll(tenantId);
    return contracts.find((contract) => contract.id === id) ?? null;
  }

  async findAll(tenantId: Id): Promise<readonly Contract[]> {
    return this.#store.read({ tenantId, collection: COLLECTION }, contractSchema);
  }

  async save(contract: Contract): Promise<void> {
    await this.#store.update(
      { tenantId: contract.tenantId, collection: COLLECTION },
      contractSchema,
      (contracts) => {
        const index = contracts.findIndex((candidate) => candidate.id === contract.id);
        if (index === -1) {
          return [...contracts, contract];
        }
        return contracts.map((candidate, position) => (position === index ? contract : candidate));
      },
    );
  }

  async saveMany(contracts: readonly Contract[]): Promise<void> {
    const [first] = contracts;
    if (first === undefined) {
      return;
    }
    await this.#store.update(
      { tenantId: first.tenantId, collection: COLLECTION },
      contractSchema,
      // Une `Map` garde la place d'une clé déjà connue et ajoute les autres à
      // la fin : exactement l'ordre d'insertion promis par le port.
      (existing) => [
        ...new Map([...existing, ...contracts].map((item) => [item.id, item])).values(),
      ],
    );
  }

  async deleteById(tenantId: Id, id: Id): Promise<boolean> {
    let deleted = false;
    await this.#store.update({ tenantId, collection: COLLECTION }, contractSchema, (contracts) => {
      const remaining = contracts.filter((contract) => contract.id !== id);
      deleted = remaining.length !== contracts.length;
      return remaining;
    });
    return deleted;
  }

  async deleteMany(tenantId: Id, ids: readonly Id[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    const removed = new Set(ids);
    await this.#store.update({ tenantId, collection: COLLECTION }, contractSchema, (existing) =>
      existing.filter((item) => !removed.has(item.id)),
    );
  }
}
