import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JsonCollectionStore } from "../../storage/json-collection-store.js";
import { describeImportRunRepositoryContract } from "./import-run.repository.contract.js";
import { InMemoryImportRunRepository } from "./in-memory-import-run.repository.js";
import { JsonImportRunRepository } from "./json-import-run.repository.js";

/**
 * La même suite de contrat, exécutée contre les deux implémentations du port.
 * Le jour où `SqliteImportRunRepository` arrive, il suffit d'ajouter une ligne
 * ici : c'est la garantie de migration de l'ADR-001.
 */

describeImportRunRepositoryContract("JsonImportRunRepository", async () => {
  const rootDir = await mkdtemp(join(tmpdir(), "asc-import-runs-"));
  return {
    repository: new JsonImportRunRepository(new JsonCollectionStore(rootDir)),
    cleanup: () => rm(rootDir, { recursive: true, force: true }),
  };
});

describeImportRunRepositoryContract("InMemoryImportRunRepository", async () => ({
  repository: new InMemoryImportRunRepository(),
}));
