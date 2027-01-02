import type { Id, ImportRun } from "@asc/domain";
import type { ImportRunRepository } from "./import-run.repository.js";

/** Adaptateur mémoire du port `ImportRunRepository`, pour les tests. */
export class InMemoryImportRunRepository implements ImportRunRepository {
  readonly #runs = new Map<string, ImportRun>();

  static #keyOf(tenantId: Id, id: Id): string {
    return `${tenantId} ${id}`;
  }

  async findById(tenantId: Id, id: Id): Promise<ImportRun | null> {
    return this.#runs.get(InMemoryImportRunRepository.#keyOf(tenantId, id)) ?? null;
  }

  async findAll(tenantId: Id): Promise<readonly ImportRun[]> {
    return [...this.#runs.values()].filter((run) => run.tenantId === tenantId);
  }

  async save(run: ImportRun): Promise<void> {
    this.#runs.set(InMemoryImportRunRepository.#keyOf(run.tenantId, run.id), run);
  }
}
