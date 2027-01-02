import type { Id, Placement } from "@asc/domain";
import type { JsonCollectionStore } from "../../storage/json-collection-store.js";
import type { PlacementRepository } from "./placement.repository.js";
import { placementSchema } from "./placement.schema.js";

const COLLECTION = "placements";

/** Adaptateur JSON du port `PlacementRepository` — implémentation Phase 0 (ADR-001). */
export class JsonPlacementRepository implements PlacementRepository {
  readonly #store: JsonCollectionStore;

  constructor(store: JsonCollectionStore) {
    this.#store = store;
  }

  async findAll(tenantId: Id): Promise<readonly Placement[]> {
    return this.#store.read({ tenantId, collection: COLLECTION }, placementSchema);
  }

  async save(placement: Placement): Promise<void> {
    await this.#update(placement.tenantId, (byId) => byId.set(placement.id, placement));
  }

  async saveCalculated(placements: readonly Placement[]): Promise<void> {
    const [first] = placements;
    if (first === undefined) {
      return;
    }
    await this.#update(first.tenantId, (byId) => {
      for (const placement of placements) {
        if (byId.get(placement.id)?.source !== "manual") {
          byId.set(placement.id, placement);
        }
      }
    });
  }

  async deleteMany(tenantId: Id, ids: readonly Id[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    await this.#update(tenantId, (byId) => {
      for (const id of ids) {
        byId.delete(id);
      }
    });
  }

  /** Une `Map` garde la place d'une clé déjà connue. */
  async #update(tenantId: Id, change: (byId: Map<Id, Placement>) => unknown): Promise<void> {
    await this.#store.update({ tenantId, collection: COLLECTION }, placementSchema, (existing) => {
      const byId = new Map(existing.map((placement) => [placement.id, placement]));
      change(byId);
      return [...byId.values()];
    });
  }
}
