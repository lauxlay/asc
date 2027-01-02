import type { Placement } from "@asc/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PlacementRepository } from "./placement.repository.js";

/** Suite de tests de **contrat** du port `PlacementRepository` (ADR-001). */

export interface PlacementRepositoryHarness {
  readonly repository: PlacementRepository;
  readonly cleanup?: () => Promise<void>;
}

const TENANT_A = "tenant-a";
const TENANT_B = "tenant-b";

function makePlacement(overrides: Partial<Placement> = {}): Placement {
  return {
    id: "site-1",
    tenantId: TENANT_A,
    point: { latitude: 45.767808, longitude: 4.836 },
    source: "address",
    reliable: true,
    address: "1 place de la Comédie, 69001 Lyon",
    matchedAddress: "1 Place de la Comédie 69001 Lyon",
    ...overrides,
  };
}

const notFound = makePlacement({
  id: "site-2",
  point: null,
  reliable: false,
  matchedAddress: null,
});

export function describePlacementRepositoryContract(
  implementation: string,
  createHarness: () => Promise<PlacementRepositoryHarness>,
): void {
  describe(`contrat PlacementRepository — ${implementation}`, () => {
    let harness: PlacementRepositoryHarness;
    let repository: PlacementRepository;

    beforeEach(async () => {
      harness = await createHarness();
      repository = harness.repository;
    });

    afterEach(async () => {
      await harness.cleanup?.();
    });

    it("rend une liste vide pour un tenant inconnu", async () => {
      expect(await repository.findAll(TENANT_A)).toEqual([]);
    });

    it("relit ce qu'il a écrit, introuvables compris", async () => {
      await repository.saveCalculated([makePlacement(), notFound]);
      expect(await repository.findAll(TENANT_A)).toEqual([makePlacement(), notFound]);
    });

    it("une position calculée remplace une position calculée", async () => {
      await repository.saveCalculated([notFound]);
      const found = makePlacement({ id: notFound.id });
      await repository.saveCalculated([found]);
      expect(await repository.findAll(TENANT_A)).toEqual([found]);
    });

    it("une position calculée ne remplace jamais une position placée à la main", async () => {
      const manual = makePlacement({ source: "manual", matchedAddress: null });
      await repository.save(manual);
      await repository.saveCalculated([makePlacement({ point: null }), notFound]);
      expect(await repository.findAll(TENANT_A)).toEqual([manual, notFound]);
    });

    it("une position placée à la main remplace tout", async () => {
      const manual = makePlacement({ source: "manual", matchedAddress: null });
      await repository.saveCalculated([makePlacement()]);
      await repository.save(manual);
      expect(await repository.findAll(TENANT_A)).toEqual([manual]);
    });

    it("supprime les identifiants demandés et ignore les inconnus", async () => {
      await repository.saveCalculated([makePlacement(), notFound]);
      await repository.deleteMany(TENANT_A, ["site-1", "inconnu"]);
      await repository.deleteMany(TENANT_A, []);
      expect(await repository.findAll(TENANT_A)).toEqual([notFound]);
    });

    it("isole les tenants", async () => {
      const other = makePlacement({ tenantId: TENANT_B, point: null });
      await repository.save(makePlacement());
      await repository.save(other);
      await repository.deleteMany(TENANT_A, ["site-1"]);
      expect(await repository.findAll(TENANT_A)).toEqual([]);
      expect(await repository.findAll(TENANT_B)).toEqual([other]);
    });
  });
}
