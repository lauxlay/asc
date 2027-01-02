import type { Id, Sector } from "@asc/domain";
import type { JsonCollectionStore } from "../../storage/json-collection-store.js";
import type { SectorRepository } from "./sector.repository.js";
import { sectorSchema } from "./sector.schema.js";

const COLLECTION = "sectors";

/** Adaptateur JSON du port `SectorRepository` — implémentation Phase 0 (ADR-001). */
export class JsonSectorRepository implements SectorRepository {
  readonly #store: JsonCollectionStore;

  constructor(store: JsonCollectionStore) {
    this.#store = store;
  }

  async findById(tenantId: Id, id: Id): Promise<Sector | null> {
    return (await this.findAll(tenantId)).find((sector) => sector.id === id) ?? null;
  }

  async findAll(tenantId: Id): Promise<readonly Sector[]> {
    return this.#store.read({ tenantId, collection: COLLECTION }, sectorSchema);
  }

  async save(sector: Sector): Promise<void> {
    await this.saveMany([sector]);
  }

  async saveMany(sectors: readonly Sector[]): Promise<void> {
    const [first] = sectors;
    if (first === undefined) {
      return;
    }
    await this.#store.update(
      { tenantId: first.tenantId, collection: COLLECTION },
      sectorSchema,
      // Une `Map` garde la place d'une clé déjà connue et ajoute les autres à la fin.
      (existing) => [...new Map([...existing, ...sectors].map((item) => [item.id, item])).values()],
    );
  }

  async deleteMany(tenantId: Id, ids: readonly Id[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    const removed = new Set(ids);
    await this.#store.update({ tenantId, collection: COLLECTION }, sectorSchema, (existing) =>
      existing.filter((item) => !removed.has(item.id)),
    );
  }
}
