import type { Id, Placement } from "@asc/domain";
import type { PlacementRepository } from "./placement.repository.js";

/** Adaptateur mémoire du port `PlacementRepository`, pour les tests. */
export class InMemoryPlacementRepository implements PlacementRepository {
  readonly #byKey = new Map<string, Placement>();

  static #keyOf(tenantId: Id, id: Id): string {
    return `${tenantId} ${id}`;
  }

  async findAll(tenantId: Id): Promise<readonly Placement[]> {
    return [...this.#byKey.values()].filter((placement) => placement.tenantId === tenantId);
  }

  async save(placement: Placement): Promise<void> {
    this.#byKey.set(
      InMemoryPlacementRepository.#keyOf(placement.tenantId, placement.id),
      placement,
    );
  }

  async saveCalculated(placements: readonly Placement[]): Promise<void> {
    for (const placement of placements) {
      const key = InMemoryPlacementRepository.#keyOf(placement.tenantId, placement.id);
      if (this.#byKey.get(key)?.source !== "manual") {
        this.#byKey.set(key, placement);
      }
    }
  }

  async deleteMany(tenantId: Id, ids: readonly Id[]): Promise<void> {
    for (const id of ids) {
      this.#byKey.delete(InMemoryPlacementRepository.#keyOf(tenantId, id));
    }
  }
}
