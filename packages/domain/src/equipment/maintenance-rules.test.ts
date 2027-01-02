import { describe, expect, it } from "vitest";
import { computeDeadlines } from "../compliance/deadlines.js";
import { addDays, isoDate } from "../date/iso-date.js";
import { type Contract, EQUIPMENT_TYPES, type Unit } from "../entities.js";
import { allowedPrioritiesFor, maintenanceRulesOf } from "./maintenance-rules.js";

/** Spec 011 — règles par type d'équipement. */

function makeGate(overrides: Partial<Unit> = {}): Unit {
  return {
    id: "gate-1",
    tenantId: "tenant-a",
    siteId: "site-1",
    equipmentType: "gate",
    reference: "Portail parking",
    commissionedOn: null,
    lastStatutoryInspectionOn: null,
    lastVisitBeforeTakeoverOn: null,
    originRefs: [],
    ...overrides,
  };
}

function makeContract(startsOn: string): Contract {
  return {
    id: "contract-1",
    tenantId: "tenant-a",
    reference: "CT-2026-001",
    type: "minimal",
    unitIds: ["gate-1"],
    startsOn: isoDate(startsOn),
    endsOn: null,
  };
}

describe("maintenanceRulesOf", () => {
  it.each(EQUIPMENT_TYPES.map((type) => [type] as const))(
    "génère les visites de %s avant la limite légale",
    (type) => {
      // La cadence de production doit toujours laisser une marge, pour tout type
      // ajouté plus tard. Départ au 1er septembre : le semestre le plus court.
      const rules = maintenanceRulesOf(type);
      const from = isoDate("2026-09-01");

      expect(addDays(from, rules.visitScheduleIntervalDays) < rules.nextVisitDueOn(from)).toBe(
        true,
      );
    },
  );
});

describe("échéances d'un portail", () => {
  it("tombe six mois après la prise d'effet du contrat", () => {
    const deadlines = computeDeadlines(
      makeGate(),
      makeContract("2026-01-15"),
      [],
      isoDate("2026-03-15"),
    );

    expect(deadlines).toStrictEqual([
      {
        tenantId: "tenant-a",
        unitId: "gate-1",
        kind: "visit_6m",
        dueOn: "2026-07-15",
        status: "ok",
      },
    ]);
  });

  it("repart de la dernière visite réalisée", () => {
    const visit = {
      id: "v-1",
      tenantId: "tenant-a",
      unitId: "gate-1",
      completedOn: isoDate("2026-06-10"),
    };
    const [deadline] = computeDeadlines(
      makeGate(),
      makeContract("2026-01-15"),
      [visit],
      isoDate("2026-07-01"),
    );

    expect(deadline?.dueOn).toBe("2026-12-10");
  });

  it("ramène une fin de mois au dernier jour existant", () => {
    const [deadline] = computeDeadlines(
      makeGate(),
      makeContract("2026-08-31"),
      [],
      isoDate("2026-09-01"),
    );

    expect(deadline?.dueOn).toBe("2027-02-28");
  });

  it.each([
    ["2026-06-14", "ok"],
    ["2026-06-15", "due_soon"],
    ["2026-07-15", "due_soon"],
    ["2026-07-16", "overdue"],
  ])("au %s, le statut est %s", (on, status) => {
    const [deadline] = computeDeadlines(makeGate(), makeContract("2026-01-15"), [], isoDate(on));

    expect(deadline?.status).toBe(status);
  });

  it("n'a jamais de quinquennal, même avec des dates renseignées", () => {
    const gate = makeGate({
      commissionedOn: isoDate("2010-01-01"),
      lastStatutoryInspectionOn: isoDate("2015-01-01"),
    });

    expect(computeDeadlines(gate, null, [], isoDate("2026-06-01"))).toStrictEqual([]);
  });
});

describe("allowedPrioritiesFor", () => {
  it("réserve « personne bloquée » aux ascenseurs", () => {
    expect(allowedPrioritiesFor("elevator")).toContain("entrapment");
    expect(allowedPrioritiesFor("gate")).toStrictEqual(["urgent", "normal"]);
  });
});
