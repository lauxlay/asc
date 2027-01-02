import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JsonCollectionStore } from "../../storage/json-collection-store.js";
import { InMemorySectorRepository } from "./in-memory-sector.repository.js";
import { JsonSectorRepository } from "./json-sector.repository.js";
import { describeSectorRepositoryContract } from "./sector.repository.contract.js";

describeSectorRepositoryContract("JsonSectorRepository", async () => {
  const rootDir = await mkdtemp(join(tmpdir(), "asc-sectors-"));
  return {
    repository: new JsonSectorRepository(new JsonCollectionStore(rootDir)),
    cleanup: () => rm(rootDir, { recursive: true, force: true }),
  };
});

describeSectorRepositoryContract("InMemorySectorRepository", async () => ({
  repository: new InMemorySectorRepository(),
}));
