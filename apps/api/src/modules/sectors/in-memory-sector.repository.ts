import type { Id, Sector } from "@asc/domain";
import type { SectorRepository } from "./sector.repository.js";

/** Adaptateur mémoire du port `SectorRepository` — tests uniquement, rien ne survit. */
export class InMemorySectorRepository implements SectorRepository {
  readonly #sectors = new Map<string, Sector>();

  static #keyOf(tenantId: Id, id: Id): string {
    return `${tenantId} ${id}`;
  }

  async findById(tenantId: Id, id: Id): Promise<Sector | null> {
    return this.#sectors.get(InMemorySectorRepository.#keyOf(tenantId, id)) ?? null;
  }

  async findAll(tenantId: Id): Promise<readonly Sector[]> {
    return [...this.#sectors.values()].filter((sector) => sector.tenantId === tenantId);
  }

  async save(sector: Sector): Promise<void> {
    this.#sectors.set(InMemorySectorRepository.#keyOf(sector.tenantId, sector.id), { ...sector });
  }

  async saveMany(sectors: readonly Sector[]): Promise<void> {
    for (const sector of sectors) {
      await this.save(sector);
    }
  }

  async deleteMany(tenantId: Id, ids: readonly Id[]): Promise<void> {
    for (const id of ids) {
      this.#sectors.delete(InMemorySectorRepository.#keyOf(tenantId, id));
    }
  }
}
