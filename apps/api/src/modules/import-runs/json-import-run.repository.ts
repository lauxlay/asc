import type { Id, ImportRun } from "@asc/domain";
import type { JsonCollectionStore } from "../../storage/json-collection-store.js";
import type { ImportRunRepository } from "./import-run.repository.js";
import { importRunSchema } from "./import-run.schema.js";

const COLLECTION = "import_runs";

/** Adaptateur JSON du port `ImportRunRepository` — implémentation Phase 0 (ADR-001). */
export class JsonImportRunRepository implements ImportRunRepository {
  readonly #store: JsonCollectionStore;

  constructor(store: JsonCollectionStore) {
    this.#store = store;
  }

  async findById(tenantId: Id, id: Id): Promise<ImportRun | null> {
    return (await this.findAll(tenantId)).find((run) => run.id === id) ?? null;
  }

  async findAll(tenantId: Id): Promise<readonly ImportRun[]> {
    return this.#store.read({ tenantId, collection: COLLECTION }, importRunSchema);
  }

  async save(run: ImportRun): Promise<void> {
    await this.#store.update(
      { tenantId: run.tenantId, collection: COLLECTION },
      importRunSchema,
      // Une `Map` garde la place d'une clé déjà connue.
      (existing) => [...new Map([...existing, run].map((item) => [item.id, item])).values()],
    );
  }
}
