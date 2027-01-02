import { type ImportRun, importCountsOf, isoDate, NO_IMPORT_CHANGES } from "@asc/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ImportRunRepository } from "./import-run.repository.js";

/** Suite de tests de **contrat** du port `ImportRunRepository` (ADR-001). */

export interface ImportRunRepositoryHarness {
  readonly repository: ImportRunRepository;
  readonly cleanup?: () => Promise<void>;
}

const TENANT_A = "tenant-a";
const TENANT_B = "tenant-b";

const CHANGES: ImportRun["changes"] = {
  created: {
    ...NO_IMPORT_CHANGES.created,
    units: [{ id: "unit-1", imprint: { reference: "abc" } }],
    visitIds: ["visit-1"],
  },
  updated: {
    ...NO_IMPORT_CHANGES.updated,
    units: [
      {
        id: "unit-2",
        imprint: { lastVisitBeforeTakeoverOn: "jkl" },
        previous: { lastVisitBeforeTakeoverOn: isoDate("2026-11-20") },
      },
    ],
    customers: [{ id: "customer-1", imprint: { originRefs: "def" }, previous: { originRefs: [] } }],
    // `customerId` absent : l'import ne l'a pas changé, et cela doit survivre.
    sites: [{ id: "site-1", imprint: { accessInfo: "ghi" }, previous: { accessInfo: null } }],
  },
  movedVisits: [{ id: "visit-2", from: isoDate("2027-01-10"), to: isoDate("2027-02-01") }],
  kept: [{ id: "unit-3", imprint: { reference: "mno" } }],
};

function makeRun(overrides: Partial<ImportRun> = {}): ImportRun {
  return {
    id: "run-1",
    tenantId: TENANT_A,
    kind: "parc",
    fileName: "parc.xlsx",
    importedAt: "2027-01-02T09:00:00.000Z",
    importedBy: "user-1",
    cancelledAt: null,
    cancelledBy: null,
    counts: importCountsOf(CHANGES),
    changes: CHANGES,
    ...overrides,
  };
}

export function describeImportRunRepositoryContract(
  implementation: string,
  createHarness: () => Promise<ImportRunRepositoryHarness>,
): void {
  describe(`contrat ImportRunRepository — ${implementation}`, () => {
    let harness: ImportRunRepositoryHarness;
    let repository: ImportRunRepository;

    beforeEach(async () => {
      harness = await createHarness();
      repository = harness.repository;
    });

    afterEach(async () => {
      await harness.cleanup?.();
    });

    it("rend l'import enregistré à l'identique", async () => {
      await repository.save(makeRun());

      expect(await repository.findById(TENANT_A, "run-1")).toStrictEqual(makeRun());
    });

    it("rend null quand l'import n'existe pas", async () => {
      expect(await repository.findById(TENANT_A, "inconnu")).toBeNull();
      expect(await repository.findAll(TENANT_A)).toStrictEqual([]);
    });

    it("garde l'ordre, et remplace sans déplacer", async () => {
      await repository.save(makeRun({ id: "run-1" }));
      await repository.save(makeRun({ id: "run-2" }));
      const cancelled = makeRun({
        id: "run-1",
        cancelledAt: "2027-01-03T09:00:00.000Z",
        cancelledBy: "user-2",
        changes: NO_IMPORT_CHANGES,
      });
      await repository.save(cancelled);

      expect(await repository.findAll(TENANT_A)).toStrictEqual([
        cancelled,
        makeRun({ id: "run-2" }),
      ]);
    });

    it("isole les tenants", async () => {
      await repository.save(makeRun());

      expect(await repository.findById(TENANT_B, "run-1")).toBeNull();
      expect(await repository.findAll(TENANT_B)).toStrictEqual([]);
    });
  });
}
