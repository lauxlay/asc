import { describe, expect, it } from "vitest";
import { isoDate } from "../date/iso-date.js";
import type {
  Contact,
  Contract,
  Customer,
  Sector,
  Site,
  TeamMember,
  Unit,
  WorkOrder,
} from "../entities.js";
import { type ParkRecords, planImportCancellation } from "./import-cancellation.js";
import {
  changesNothing,
  type ImportRun,
  importChangesOf,
  importCountsOf,
  type SavedRecords,
} from "./import-run.js";

/** Spec 017 — ce qu'un import a changé, et si on peut le défaire. */

const fingerprintOf = (value: unknown) => JSON.stringify(value ?? null);

const customer: Customer = {
  id: "customer",
  tenantId: "tenant-a",
  name: "Cabinet Verdier",
  type: "managing_agent",
  originRefs: [],
};
const site: Site = {
  id: "site",
  tenantId: "tenant-a",
  customerId: "customer",
  name: "Le Lac",
  addressLine: "1 quai",
  postalCode: "74000",
  city: "Annecy",
  accessInfo: null,
  usualTechnicianId: null,
  originRefs: [],
};
const unit: Unit = {
  id: "unit",
  tenantId: "tenant-a",
  siteId: "site",
  equipmentType: "elevator",
  reference: "Ascenseur A",
  commissionedOn: null,
  lastStatutoryInspectionOn: null,
  lastVisitBeforeTakeoverOn: null,
  originRefs: [],
};
const contact: Contact = {
  id: "contact",
  tenantId: "tenant-a",
  customerId: "customer",
  siteId: "site",
  name: "Rosa Lopes",
  role: "Gardien",
  email: null,
  phone: "0600000000",
};
const contract: Contract = {
  id: "contract",
  tenantId: "tenant-a",
  reference: "CT-1",
  type: "minimal",
  unitIds: ["unit"],
  startsOn: isoDate("2020-01-01"),
  endsOn: null,
};
const visit: WorkOrder = {
  id: "visit",
  tenantId: "tenant-a",
  reference: "OT-2027-0001",
  type: "visit",
  status: "new",
  priority: "normal",
  unitId: "unit",
  summary: "Visite périodique",
  onSiteContact: null,
  followUpOf: null,
  reportCount: 1,
  reportedAt: "2027-01-02T10:00:00.000Z",
  lastReportedAt: "2027-01-02T10:00:00.000Z",
  entrapment: null,
  assignee: null,
  scheduledOn: null,
  dueOn: isoDate("2027-02-01"),
  completedOn: null,
};

const EMPTY: ParkRecords = {
  customers: [],
  contacts: [],
  sites: [],
  units: [],
  contracts: [],
  sectors: [],
  members: [],
  workOrders: [],
};
const FULL: ParkRecords = {
  customers: [customer],
  contacts: [contact],
  sites: [site],
  units: [unit],
  contracts: [contract],
  sectors: [],
  members: [],
  workOrders: [visit],
};

function makeRun(
  saved: SavedRecords,
  {
    visitIds = [],
    before = {},
    ...overrides
  }: Partial<ImportRun> & {
    visitIds?: readonly string[];
    before?: SavedRecords;
  } = {},
): ImportRun {
  const noted = importChangesOf(saved, before, [], fingerprintOf);
  const changes = { ...noted, created: { ...noted.created, visitIds } };
  return {
    id: "run",
    tenantId: "tenant-a",
    kind: "parc",
    fileName: "parc.csv",
    importedAt: "2027-01-02T09:00:00.000Z",
    importedBy: "user",
    cancelledAt: null,
    cancelledBy: null,
    counts: importCountsOf(changes),
    changes,
    ...overrides,
  };
}

const ALL: SavedRecords = {
  customers: [customer],
  contacts: [contact],
  sites: [site],
  units: [unit],
  contracts: [contract],
};
const wholeRun = makeRun(ALL, { visitIds: ["visit"] });

const plan = (run: ImportRun, park: ParkRecords, later: readonly ImportRun[] = []) =>
  planImportCancellation(run, later, park, fingerprintOf);

describe("ce qu'un import a changé (R1)", () => {
  it("compte les fiches créées et complétées", () => {
    const completed = { ...site, customerId: "customer", accessInfo: "4512" };
    const run = makeRun(
      { customers: [customer], sites: [completed], units: [unit] },
      { before: { sites: [{ ...site, customerId: null }] } },
    );

    expect(run.counts).toStrictEqual({
      customers: 1,
      contacts: 0,
      sites: 0,
      units: 1,
      contracts: 0,
      sectors: 0,
      members: 0,
      visits: 0,
      updated: 1,
      kept: 0,
    });
    // Seuls les champs changés, avec leur valeur d'avant.
    expect(run.changes.updated.sites[0]?.previous).toStrictEqual({
      customerId: null,
      accessInfo: null,
    });
    expect(Object.keys(run.changes.updated.sites[0]?.imprint ?? {})).toStrictEqual([
      "customerId",
      "accessInfo",
    ]);
  });

  it("reconnaît un import sans effet", () => {
    expect(changesNothing(makeRun({}).changes)).toBe(true);
    expect(changesNothing(makeRun({ units: [unit] }).changes)).toBe(false);
  });
});

describe("annulation possible (R2)", () => {
  it("retire toutes les fiches créées", () => {
    const cancellation = plan(wholeRun, FULL);

    expect(cancellation.blockers).toStrictEqual([]);
    expect(cancellation.blockingRuns).toStrictEqual([]);
    expect(cancellation.removed).toStrictEqual({
      customerIds: ["customer"],
      memberIds: [],
      sectorIds: [],
      contactIds: ["contact"],
      siteIds: ["site"],
      unitIds: ["unit"],
      contractIds: ["contract"],
      visitIds: ["visit"],
    });
  });

  it("remet les seuls champs que l'import avait changés", () => {
    const run = makeRun(
      {
        customers: [{ ...customer, originRefs: ["CL-1"] }],
        sites: [{ ...site, accessInfo: "4512" }],
      },
      { before: { customers: [customer], sites: [site] } },
    );
    // Renommé à la main depuis : ce n'est pas l'affaire de l'import.
    const renamed = { ...site, accessInfo: "4512", name: "Le Grand Lac" };

    const { blockers, restored } = plan(run, {
      ...EMPTY,
      customers: [{ ...customer, originRefs: ["CL-1"] }],
      sites: [renamed],
    });

    expect(blockers).toStrictEqual([]);
    expect(restored).toMatchObject({
      customers: [customer],
      sites: [{ ...site, name: "Le Grand Lac" }],
    });
  });

  it("ignore une fiche déjà supprimée à la main", () => {
    const cancellation = plan(wholeRun, { ...FULL, contacts: [], workOrders: [] });

    expect(cancellation.blockers).toStrictEqual([]);
    expect(cancellation.removed.contactIds).toStrictEqual([]);
  });

  it("ne regarde ni une date limite recalée, ni un champ ajouté au modèle depuis", () => {
    const cancellation = plan(wholeRun, {
      ...FULL,
      sites: [{ ...site, position: [45.9, 6.1] } as Site],
      workOrders: [{ ...visit, dueOn: isoDate("2027-01-20") }],
    });

    expect(cancellation.blockers).toStrictEqual([]);
  });

  it("laisse la panne d'un appareil quand seul le contrat s'annule", () => {
    const run = makeRun({ contracts: [contract] }, { visitIds: ["visit"] });
    const breakdown: WorkOrder = { ...visit, id: "panne", type: "breakdown" };

    expect(plan(run, { ...FULL, workOrders: [visit, breakdown] }).blockers).toStrictEqual([]);
  });
});

describe("annulation refusée (R3)", () => {
  it.each<[string, Partial<ParkRecords>, string]>([
    [
      "un contact corrigé",
      { contacts: [{ ...contact, phone: "0611111111" }] },
      "Modifié depuis : le contact « Rosa Lopes »",
    ],
    [
      "une dernière visite saisie",
      { units: [{ ...unit, lastVisitBeforeTakeoverOn: isoDate("2026-12-01") }] },
      "Modifié depuis : l'appareil « Ascenseur A » (Le Lac)",
    ],
    [
      "une visite planifiée",
      { workOrders: [{ ...visit, assignee: "tech", scheduledOn: isoDate("2027-01-20") }] },
      "Déjà utilisée : la visite OT-2027-0001",
    ],
    [
      "une visite annulée",
      { workOrders: [{ ...visit, status: "cancelled" }] },
      "Déjà utilisée : la visite OT-2027-0001",
    ],
    [
      "un contact ajouté",
      { contacts: [contact, { ...contact, id: "autre", name: "Léa Roux" }] },
      "Ajouté depuis : le contact « Léa Roux »",
    ],
    [
      "un immeuble rattaché à un client importé",
      { sites: [site, { ...site, id: "autre", name: "Le Parc" }] },
      "Ajouté depuis : l'immeuble « Le Parc », rattaché à un client de l'import",
    ],
    [
      "un appareil ajouté",
      { units: [unit, { ...unit, id: "autre", reference: "Portail" }] },
      "Ajouté depuis : l'appareil « Portail » (Le Lac)",
    ],
    [
      "un contrat ajouté",
      { contracts: [contract, { ...contract, id: "autre", reference: "CT-2" }] },
      "Ajouté depuis : le contrat « CT-2 »",
    ],
    [
      "une panne",
      { workOrders: [visit, { ...visit, id: "p", type: "breakdown", reference: "OT-9" }] },
      "Ajouté depuis : l'OT OT-9",
    ],
  ])("%s", (_cas, changed, expected) => {
    expect(plan(wholeRun, { ...FULL, ...changed }).blockers).toStrictEqual([expected]);
  });

  it("une visite générée plus tard, que son contrat laisserait orpheline", () => {
    const run = makeRun({ contracts: [contract] }, { visitIds: ["visit"] });
    const later = { ...visit, id: "v2", reference: "OT-2", reportedAt: "2027-02-01T08:00:00.000Z" };
    const older = { ...visit, id: "v0", reference: "OT-0", reportedAt: "2026-06-01T08:00:00.000Z" };

    expect(plan(run, { ...FULL, workOrders: [visit, later, older] }).blockers).toStrictEqual([
      "Ajouté depuis : la visite OT-2",
    ]);
    // Un autre contrat couvre l'appareil : ses visites ne regardent pas l'import.
    const covered = { ...contract, id: "c2", reference: "CT-2", endsOn: isoDate("2021-01-01") };
    expect(
      plan(run, { ...FULL, contracts: [contract, covered], workOrders: [visit, later] }).blockers,
    ).toStrictEqual([]);
  });

  it("un contact dont l'immeuble perdrait le client", () => {
    const run = makeRun({ sites: [site] }, { before: { sites: [{ ...site, customerId: null }] } });

    expect(plan(run, { ...EMPTY, ...FULL, contracts: [], workOrders: [] }).blockers).toStrictEqual([
      "Ajouté depuis : le contact « Rosa Lopes »",
    ]);
  });

  it("un champ complété par l'import puis changé à la main", () => {
    const run = makeRun(
      { sites: [{ ...site, accessInfo: "4512" }] },
      { before: { sites: [site] } },
    );

    expect(
      plan(run, { ...EMPTY, sites: [{ ...site, accessInfo: "9999" }] }).blockers,
    ).toStrictEqual(["Modifié depuis : l'immeuble « Le Lac »"]);
  });
});

describe("imports suivants (R3.4)", () => {
  const customersRun = makeRun({ customers: [customer] }, { id: "clients" });
  const parcRun = makeRun(
    {
      customers: [{ ...customer, originRefs: ["CL-1"] }],
      sites: [site, { ...site, id: "site-2" }],
      units: [unit],
      contacts: [contact],
    },
    { id: "parc", before: { customers: [customer] } },
  );
  const park = {
    ...FULL,
    customers: [{ ...customer, originRefs: ["CL-1"] }],
    sites: [site, { ...site, id: "site-2" }],
  };

  it("nomme l'import une seule fois, sans lister ses fiches", () => {
    const cancellation = plan(customersRun, park, [parcRun]);

    expect(cancellation.blockingRuns).toStrictEqual([parcRun]);
    expect(cancellation.blockers).toStrictEqual([]);
  });

  it("ne cite pas un import déjà annulé", () => {
    const cancelled = { ...parcRun, cancelledAt: "2027-01-02T11:00:00.000Z" };
    const cancellation = plan(customersRun, { ...EMPTY, customers: [customer] }, [cancelled]);

    expect(cancellation.blockingRuns).toStrictEqual([]);
    expect(cancellation.removed.customerIds).toStrictEqual(["customer"]);
  });
});

describe("annuler un réimport (spec 018, R6)", () => {
  const changedUnit = { ...unit, lastVisitBeforeTakeoverOn: isoDate("2026-12-28") };
  const moved = { ...visit, dueOn: isoDate("2027-02-08") };
  const noted = makeRun({ units: [changedUnit] }, { before: { units: [unit] } });
  const run: ImportRun = {
    ...noted,
    changes: {
      ...noted.changes,
      movedVisits: [{ id: "visit", from: isoDate("2027-02-01"), to: isoDate("2027-02-08") }],
    },
  };
  const park = { ...FULL, units: [changedUnit], workOrders: [moved] };

  it("remet la valeur et la date des visites recalées", () => {
    const { blockers, restored } = plan(run, park);

    expect(blockers).toStrictEqual([]);
    expect(restored).toMatchObject({ units: [unit], visits: [visit] });
  });

  it("se reprend si elle a été interrompue, fiches déjà remises comme avant", () => {
    expect(plan(run, { ...park, units: [unit], workOrders: [visit] })).toMatchObject({
      blockers: [],
      restored: { units: [unit], visits: [] },
    });
  });

  it("laisse sa date à une visite planifiée depuis, sans bloquer", () => {
    const planned = { ...moved, assignee: "tech", scheduledOn: isoDate("2027-02-05") };
    const { blockers, restored } = plan(run, { ...park, workOrders: [planned] });

    expect(blockers).toStrictEqual([]);
    expect(restored.visits).toStrictEqual([]);
  });

  it("refuse si le contrat d'avant en chevauche un plus récent", () => {
    const shortened = { ...contract, endsOn: isoDate("2026-12-31") };
    const next = { ...contract, id: "c2", reference: "CT-2", startsOn: isoDate("2027-01-01") };
    const shortening = makeRun({ contracts: [shortened] }, { before: { contracts: [contract] } });

    expect(plan(shortening, { ...FULL, contracts: [shortened, next] }).blockers).toStrictEqual([
      "Ajouté depuis : le contrat « CT-2 », sur la période d'avant de « CT-1 »",
    ]);
  });

  it("refuse si une visite est née pour un appareil que le contrat perdrait", () => {
    const before = { ...contract, unitIds: [] };
    const widening = makeRun({ contracts: [contract] }, { before: { contracts: [before] } });

    expect(plan(widening, FULL).blockers).toStrictEqual(["Ajouté depuis : la visite OT-2027-0001"]);
  });
});

/** Spec 020, R8. */
describe("annuler l'import de l'équipe", () => {
  const sector: Sector = {
    id: "sector",
    tenantId: "tenant-a",
    name: "Nord",
    postalCodes: [],
    originRefs: ["Nord"],
  };
  const marc: TeamMember = {
    id: "marc",
    tenantId: "tenant-a",
    email: null,
    name: "Marc Vidal",
    role: "technician",
    active: true,
    hasAccount: false,
    isFieldWorker: true,
    phone: null,
    sectorIds: ["sector"],
    workingDays: [],
    startingPoint: null,
    qualifications: [],
    originRefs: [],
  };
  const lea: TeamMember = { ...marc, id: "lea", name: "Léa Brun", sectorIds: [] };
  const run = makeRun({ sectors: [sector], members: [marc] }, { kind: "team" });
  const team: ParkRecords = { ...FULL, sectors: [sector], members: [marc, lea] };
  const plan = (park: ParkRecords, of = run) => planImportCancellation(of, [], park, fingerprintOf);

  it("retire personnes et secteurs tant que rien n'a servi", () => {
    expect(plan(team)).toMatchObject({
      blockers: [],
      removed: { memberIds: ["marc"], sectorIds: ["sector"] },
    });
  });

  it.each([
    ["compte ouvert", { members: [{ ...marc, hasAccount: true }] }, "la fiche de Marc Vidal"],
    [
      "OT confié",
      { workOrders: [{ ...visit, assignee: "marc", scheduledOn: isoDate("2027-01-04") }] },
      "confié à Marc Vidal",
    ],
    [
      "technicien habituel",
      { sites: [{ ...site, usualTechnicianId: "marc" }] },
      "est le technicien habituel",
    ],
    ["secteur repris", { members: [marc, { ...lea, sectorIds: ["sector"] }] }, "Léa Brun"],
    [
      "secteur complété",
      { sectors: [{ ...sector, postalCodes: ["69004"] }] },
      "le secteur « Nord »",
    ],
  ])("refuse après : %s", (_label, change, message) => {
    expect(plan({ ...team, ...change }).blockers).toStrictEqual([expect.stringContaining(message)]);
  });

  it("remet une fiche mise à jour comme avant", () => {
    const changed = { ...lea, sectorIds: ["sector"], phone: "0600000002" };
    const update = makeRun(
      { sectors: [sector], members: [changed] },
      { kind: "team", before: { members: [lea] } },
    );
    expect(plan({ ...team, members: [changed] }, update)).toMatchObject({
      blockers: [],
      removed: { memberIds: [], sectorIds: ["sector"] },
      restored: { members: [lea] },
    });
  });
});
