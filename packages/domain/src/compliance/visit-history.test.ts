import { describe, expect, it } from "vitest";
import { isoDate } from "../date/iso-date.js";
import type { Unit, WorkOrder } from "../entities.js";
import { lastCompletedVisitOn } from "./deadlines.js";
import { completedVisitsOf } from "./visit-history.js";

/** Spec 014, R3 — ce qui compte comme une visite faite. */

const UNIT: Unit = {
  id: "unit-1",
  tenantId: "tenant-a",
  siteId: "site-1",
  equipmentType: "elevator",
  reference: "Ascenseur A",
  commissionedOn: null,
  lastStatutoryInspectionOn: null,
  lastVisitBeforeTakeoverOn: null,
  originRefs: [],
};

function makeVisit(overrides: Partial<WorkOrder> = {}): WorkOrder {
  return {
    id: "wo-1",
    tenantId: "tenant-a",
    reference: "OT-2026-00001",
    type: "visit",
    status: "done",
    priority: "normal",
    unitId: "unit-1",
    summary: "Visite périodique",
    onSiteContact: null,
    followUpOf: null,
    reportCount: 1,
    reportedAt: "2026-01-01T08:00:00.000Z",
    lastReportedAt: "2026-01-01T08:00:00.000Z",
    entrapment: null,
    assignee: null,
    scheduledOn: null,
    dueOn: isoDate("2026-02-05"),
    completedOn: isoDate("2026-02-03"),
    ...overrides,
  };
}

const lastOf = (unit: Unit, workOrders: readonly WorkOrder[]) =>
  lastCompletedVisitOn(completedVisitsOf(unit, workOrders), isoDate("2026-03-01"));

describe("completedVisitsOf", () => {
  it("retient une visite clôturée et datée", () => {
    expect(lastOf(UNIT, [makeVisit()])).toBe("2026-02-03");
  });

  it.each([
    ["une panne clôturée", { type: "breakdown" }],
    ["une réparation clôturée", { type: "repair" }],
    ["une visite en cours", { status: "in_progress" }],
    ["une visite annulée", { status: "cancelled" }],
    ["une visite clôturée sans date", { completedOn: null }],
    ["la visite d'un autre appareil", { unitId: "unit-2" }],
    ["la visite d'un autre tenant", { tenantId: "tenant-b" }],
  ] satisfies [string, Partial<WorkOrder>][])("ignore %s", (_label, overrides) => {
    expect(completedVisitsOf(UNIT, [makeVisit(overrides)])).toStrictEqual([]);
  });

  it("compte la dernière visite avant reprise", () => {
    const unit = { ...UNIT, lastVisitBeforeTakeoverOn: isoDate("2026-01-12") };

    expect(lastOf(unit, [])).toBe("2026-01-12");
    // La plus récente gagne, d'où qu'elle vienne.
    expect(lastOf(unit, [makeVisit()])).toBe("2026-02-03");
  });
});
