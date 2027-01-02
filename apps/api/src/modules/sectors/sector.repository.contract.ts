import type { Sector } from "@asc/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SectorRepository } from "./sector.repository.js";

/** Suite de tests de contrat du port `SectorRepository` (ADR-001). */

export interface SectorRepositoryHarness {
  readonly repository: SectorRepository;
  readonly cleanup?: () => Promise<void>;
}

const TENANT_A = "tenant-a";
const TENANT_B = "tenant-b";

function makeSector(overrides: Partial<Sector> = {}): Sector {
  return {
    id: "sector-1",
    tenantId: TENANT_A,
    name: "Nord",
    postalCodes: ["69004"],
    originRefs: ["NORD"],
    ...overrides,
  };
}

export function describeSectorRepositoryContract(
  implementation: string,
  createHarness: () => Promise<SectorRepositoryHarness>,
): void {
  describe(`contrat SectorRepository — ${implementation}`, () => {
    let harness: SectorRepositoryHarness;
    let repository: SectorRepository;

    beforeEach(async () => {
      harness = await createHarness();
      repository = harness.repository;
    });

    afterEach(async () => {
      await harness.cleanup?.();
    });

    it("rend null ou une liste vide quand rien n'existe", async () => {
      expect(await repository.findById(TENANT_A, "inconnu")).toBeNull();
      expect(await repository.findAll(TENANT_A)).toStrictEqual([]);
    });

    it("retrouve un secteur enregistré, et le remplace sans le doubler", async () => {
      await repository.save(makeSector());
      expect(await repository.findById(TENANT_A, "sector-1")).toStrictEqual(makeSector());

      await repository.save(makeSector({ name: "Lyon nord" }));
      expect(await repository.findAll(TENANT_A)).toStrictEqual([makeSector({ name: "Lyon nord" })]);
    });

    it("enregistre et supprime toute une liste", async () => {
      await repository.saveMany([makeSector(), makeSector({ id: "sector-2", name: "Sud" })]);
      await repository.saveMany([]);
      await repository.deleteMany(TENANT_A, ["sector-1", "inconnu"]);
      await repository.deleteMany(TENANT_A, []);

      expect((await repository.findAll(TENANT_A)).map(({ id }) => id)).toStrictEqual(["sector-2"]);
    });

    it("isole les tenants", async () => {
      await repository.save(makeSector());
      await repository.deleteMany(TENANT_B, ["sector-1"]);

      expect(await repository.findById(TENANT_B, "sector-1")).toBeNull();
      expect(await repository.findAll(TENANT_B)).toStrictEqual([]);
      expect(await repository.findAll(TENANT_A)).toHaveLength(1);
    });
  });
}
