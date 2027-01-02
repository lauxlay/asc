import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JsonCollectionStore } from "../../storage/json-collection-store.js";
import { InMemoryPlacementRepository } from "./in-memory-placement.repository.js";
import { JsonPlacementRepository } from "./json-placement.repository.js";
import { describePlacementRepositoryContract } from "./placement.repository.contract.js";

/** La même suite de contrat, exécutée contre les deux implémentations du port (ADR-001). */

describePlacementRepositoryContract("JsonPlacementRepository", async () => {
  const rootDir = await mkdtemp(join(tmpdir(), "asc-placements-"));
  return {
    repository: new JsonPlacementRepository(new JsonCollectionStore(rootDir)),
    cleanup: () => rm(rootDir, { recursive: true, force: true }),
  };
});

describePlacementRepositoryContract("InMemoryPlacementRepository", async () => ({
  repository: new InMemoryPlacementRepository(),
}));
