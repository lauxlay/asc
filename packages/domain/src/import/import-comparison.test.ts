import { describe, expect, it } from "vitest";
import { isoDate } from "../date/iso-date.js";
import type { Contact, Contract, Customer, Site, Unit } from "../entities.js";
import { suggestColumnMapping } from "./column-mapping.js";
import { buildContractImportPlan } from "./contract-import-plan.js";
import { suggestContractColumnMapping } from "./contract-mapping.js";
import { parseCsv } from "./csv.js";
import { buildCustomerImportPlan } from "./customer-import-plan.js";
import { suggestCustomerColumnMapping } from "./customer-mapping.js";
import {
  type ComparisonResult,
  type DifferenceChoice,
  type DifferenceChoices,
  importBaselineOf,
} from "./import-comparison.js";
import { buildImportPlan } from "./import-plan.js";
import {
  forgetRecord,
  type ImportKind,
  type ImportRun,
  type ImprintedRecord,
  importChangesOf,
  importCountsOf,
  NO_IMPORT_CHANGES,
  type SavedRecords,
} from "./import-run.js";

/** Spec 018 — réimporter un fichier mis à jour. */

const fingerprintOf = (value: unknown) => JSON.stringify(value ?? null);
const TODAY = isoDate("2027-01-02");

const SITE: Site = {
  id: "site",
  tenantId: "tenant-a",
  customerId: null,
  name: "Le Lac",
  addressLine: "1 quai du Lac",
  postalCode: "74000",
  city: "Annecy",
  accessInfo: "4512",
  usualTechnicianId: null,
  originRefs: ["IM-1"],
};
const UNIT: Unit = {
  id: "unit",
  tenantId: "tenant-a",
  siteId: "site",
  equipmentType: "elevator",
  reference: "Ascenseur A",
  commissionedOn: null,
  lastStatutoryInspectionOn: null,
  lastVisitBeforeTakeoverOn: isoDate("2026-11-20"),
  originRefs: ["AP-1"],
};
const UNIT_B: Unit = { ...UNIT, id: "unit-b", reference: "Ascenseur B", originRefs: ["AP-2"] };
const CUSTOMER: Customer = {
  id: "customer",
  tenantId: "tenant-a",
  name: "Cabinet Verdier",
  type: "managing_agent",
  originRefs: ["CL-1"],
};
const CONTACT: Contact = {
  id: "contact",
  tenantId: "tenant-a",
  customerId: "customer",
  siteId: null,
  name: "Inès Aubry",
  role: "Gestionnaire",
  email: null,
  phone: "0612000001",
};
const CONTRACT: Contract = {
  id: "contract",
  tenantId: "tenant-a",
  reference: "CT-1",
  type: "minimal",
  startsOn: isoDate("2020-01-01"),
  endsOn: null,
  unitIds: ["unit"],
};

function makeRun(
  kind: ImportKind,
  saved: SavedRecords,
  kept: readonly ImprintedRecord[] = [],
  before: SavedRecords = {},
): ImportRun {
  const changes = importChangesOf(saved, before, kept, fingerprintOf);
  return {
    id: `run-${kind}`,
    tenantId: "tenant-a",
    kind,
    fileName: null,
    importedAt: "2026-12-01T09:00:00.000Z",
    importedBy: "user",
    cancelledAt: null,
    cancelledBy: null,
    counts: importCountsOf(changes),
    changes,
  };
}

const contextOf = (runs: readonly ImportRun[], choices: DifferenceChoices = {}) => ({
  baseline: importBaselineOf(runs),
  choices,
  fingerprintOf,
});

const answerAll = (
  { differences }: ComparisonResult,
  choice: DifferenceChoice,
): DifferenceChoices => Object.fromEntries(differences.map(({ key }) => [key, choice]));

const shown = ({ differences }: ComparisonResult) =>
  differences.map(({ kind, field, ours, written }) => [kind, field, ours, written]);

const PARC_HEADER =
  "Réf immeuble;Immeuble;Adresse;CP;Ville;Repère;Code appareil;Dernière visite;Code d'accès;Type";

interface Row {
  readonly ref?: string;
  readonly name?: string;
  readonly address?: string;
  readonly mark?: string;
  readonly unitRef?: string;
  readonly visit?: string;
  readonly access?: string;
  readonly type?: string;
}

const parcRow = ({
  ref = "IM-1",
  name = "Le Lac",
  address = "1 quai du Lac",
  mark = "Ascenseur A",
  unitRef = "AP-1",
  visit = "20/11/2026",
  access = "4512",
  type = "",
}: Row = {}) =>
  [ref, name, address, "74000", "Annecy", mark, unitRef, visit, access, type].join(";");

const IMPORTED = makeRun("parc", { sites: [SITE], units: [UNIT] });

function parcPlan(
  rows: readonly Row[],
  {
    sites = [SITE],
    units = [UNIT],
    runs = [IMPORTED],
    choices = {},
  }: {
    sites?: readonly Site[];
    units?: readonly Unit[];
    runs?: readonly ImportRun[];
    choices?: DifferenceChoices;
  } = {},
) {
  const table = parseCsv([PARC_HEADER, ...rows.map(parcRow)].join("\n"));
  return buildImportPlan(table, suggestColumnMapping(table.headers), sites, units, TODAY, {
    customers: [],
    contacts: [],
    answers: { decisions: {}, defaultCustomerType: null },
    comparison: contextOf(runs, choices),
  });
}

describe("qui a changé ? (le principe)", () => {
  const mine = { ...UNIT, lastVisitBeforeTakeoverOn: isoDate("2026-12-10") };

  it("rien, quand le fichier est le même", () => {
    const plan = parcPlan([{}]);

    expect(plan).toMatchObject({ issues: [], units: [], updatedUnits: [], reusedUnitCount: 1 });
    expect(plan.sites[0]?.changed).toBe(false);
    expect(plan.comparison).toStrictEqual({ differences: [], kept: [], missing: [] });
  });

  it("le fichier seul : la valeur est mise à jour, et montrée", () => {
    const plan = parcPlan([{ visit: "28/12/2026" }]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.updatedUnits).toStrictEqual([{ ...UNIT, lastVisitBeforeTakeoverOn: "2026-12-28" }]);
    expect(shown(plan.comparison)).toStrictEqual([
      ["update", "lastVisitBeforeTakeoverOn", "2026-11-20", "2026-12-28"],
    ]);
  });

  it("nous seuls : la nôtre est gardée, sans question", () => {
    const plan = parcPlan([{}], { units: [mine] });

    expect(plan).toMatchObject({ issues: [], updatedUnits: [] });
    expect(plan.comparison.differences).toStrictEqual([]);
  });

  it("les deux : question, et rien ne s'applique d'ici là", () => {
    const plan = parcPlan([{ visit: "28/12/2026" }], { units: [mine] });

    expect(plan.issues).toHaveLength(1);
    expect(plan.updatedUnits).toStrictEqual([]);
    expect(shown(plan.comparison)).toStrictEqual([
      ["question", "lastVisitBeforeTakeoverOn", "2026-12-10", "2026-12-28"],
    ]);
  });

  it("vide et jamais importée : complétée", () => {
    const bare = { ...UNIT, lastVisitBeforeTakeoverOn: null };

    expect(parcPlan([{}], { units: [bare], runs: [] }).updatedUnits).toStrictEqual([UNIT]);
  });

  it("vidée chez nous : le fichier inchangé ne la remplit pas de nouveau", () => {
    const emptied = { ...UNIT, lastVisitBeforeTakeoverOn: null };

    expect(parcPlan([{}], { units: [emptied] }).updatedUnits).toStrictEqual([]);
  });

  it("saisie à la main et différente : question", () => {
    const plan = parcPlan([{ visit: "28/12/2026" }], { units: [UNIT], runs: [] });

    expect(shown(plan.comparison)[0]?.[0]).toBe("question");
  });
});

describe("trancher (R3)", () => {
  const mine = { ...UNIT, lastVisitBeforeTakeoverOn: isoDate("2026-12-10") };
  const rows = [{ visit: "28/12/2026" }];
  const open = parcPlan(rows, { units: [mine] }).comparison;

  it("prend la valeur du fichier", () => {
    const plan = parcPlan(rows, { units: [mine], choices: answerAll(open, "file") });

    expect(plan.issues).toStrictEqual([]);
    expect(plan.updatedUnits[0]?.lastVisitBeforeTakeoverOn).toBe("2026-12-28");
  });

  it("garde la nôtre, et ne repose pas la question au même fichier", () => {
    const plan = parcPlan(rows, { units: [mine], choices: answerAll(open, "ours") });
    expect(plan).toMatchObject({ issues: [], updatedUnits: [] });

    const runs = [IMPORTED, makeRun("parc", {}, plan.comparison.kept)];
    expect(parcPlan(rows, { units: [mine], runs }).comparison.differences).toStrictEqual([]);
    // Une autre valeur, si.
    const again = parcPlan([{ visit: "30/12/2026" }], { units: [mine], runs });
    expect(shown(again.comparison)[0]?.[0]).toBe("question");
  });

  it("repose la question si une des deux valeurs a changé entre-temps", () => {
    const choices = answerAll(open, "file");
    const since = { ...mine, lastVisitBeforeTakeoverOn: isoDate("2026-12-11") };

    expect(parcPlan(rows, { units: [since], choices }).issues).toHaveLength(1);
  });
});

describe("immeubles (R1.3, R2)", () => {
  it("reconnaît par sa référence un immeuble dont l'adresse est corrigée", () => {
    const plan = parcPlan([{ address: "1 bis quai du Lac" }]);

    expect(plan).toMatchObject({ issues: [], units: [], createdSiteCount: 0 });
    expect(plan.sites[0]).toMatchObject({
      existingId: "site",
      addressLine: "1 bis quai du Lac",
      changed: true,
    });
    expect(shown(plan.comparison)).toStrictEqual([
      ["update", "address", "1 quai du Lac, 74000 Annecy", "1 bis quai du Lac, 74000 Annecy"],
    ]);
  });

  it("ne prend pas un second bâtiment de même référence pour un déménagement", () => {
    const plan = parcPlan([{}, { address: "3 quai du Lac", unitRef: "AP-9" }]);

    expect(plan).toMatchObject({ issues: [], createdSiteCount: 1, reusedSiteCount: 1 });
  });

  it("signale un appareil déjà connu ailleurs", () => {
    const plan = parcPlan([{ ref: "", address: "1 bis quai du Lac" }]);

    expect(plan.createdSiteCount).toBe(1);
    expect(plan.notices[0]?.message).toContain("AP-1 (Le Lac)");
  });

  it("accepte plusieurs noms si l'un est le nôtre, et demande sinon", () => {
    const second = { mark: "Ascenseur B", unitRef: "AP-2" };
    const ours = parcPlan([{ name: "Résidence du Lac" }, second], { units: [UNIT, UNIT_B] });
    expect(ours.comparison.differences).toStrictEqual([]);

    const others = parcPlan([{ name: "Lac Nord" }, { ...second, name: "Lac Sud" }], {
      units: [UNIT, UNIT_B],
    });
    expect(shown(others.comparison)).toStrictEqual([
      ["question", "siteName", "Le Lac", "Lac Nord"],
    ]);
  });

  it("met à jour un accès sans jamais le montrer", () => {
    const plan = parcPlan([{ access: "7788" }]);

    expect(plan.sites[0]?.accessInfo).toBe("7788");
    expect(shown(plan.comparison)).toStrictEqual([["update", "accessInfo", null, null]]);
    expect(JSON.stringify(plan.comparison)).not.toContain('accessInfo":"7788');
  });
});

describe("appareils (R1.4, R2)", () => {
  it("suit un repère renommé grâce à la référence", () => {
    const plan = parcPlan([{ mark: "Ascenseur Nord" }]);

    expect(plan.updatedUnits).toMatchObject([{ id: "unit", reference: "Ascenseur Nord" }]);
    expect(plan.units).toStrictEqual([]);
  });

  it("refuse un repère connu sous une autre référence", () => {
    expect(parcPlan([{ unitRef: "AP-7" }]).issues[0]?.message).toContain(
      "« AP-1 » et non « AP-7 »",
    );
  });

  it("refuse un repère renommé qui en doublerait un autre", () => {
    const plan = parcPlan([{ mark: "Ascenseur Nord" }], {
      units: [UNIT, { ...UNIT_B, reference: "Ascenseur Nord", originRefs: [] }],
    });

    // AP-1 désigne A : son nouveau repère est déjà celui de l'autre appareil.
    expect(plan.issues[0]?.message).toContain("s'appelleraient « Ascenseur Nord »");
  });

  it("n'identifie pas un appareil par une référence portée par plusieurs lignes", () => {
    const plan = parcPlan([{}, { mark: "Ascenseur C" }]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.units.map(({ reference }) => reference)).toStrictEqual(["Ascenseur C"]);
  });

  it("ne lit rien dans une case vide", () => {
    const gate: Unit = { ...UNIT, equipmentType: "gate" };
    const plan = parcPlan([{ visit: "", access: "", type: "" }], {
      units: [gate],
      runs: [makeRun("parc", { sites: [SITE], units: [gate] })],
    });

    expect(plan.comparison.differences).toStrictEqual([]);
  });
});

describe("fiches absentes (R4)", () => {
  const runs = [makeRun("parc", { sites: [SITE], units: [UNIT, UNIT_B] })];

  it("liste celles d'un import précédent, sans bloquer", () => {
    const plan = parcPlan([{}], { units: [UNIT, UNIT_B, { ...UNIT, id: "main" }], runs });

    expect(plan.issues).toStrictEqual([]);
    expect(plan.comparison.missing).toStrictEqual(["Ascenseur B (Le Lac)"]);
  });

  it("commence par les immeubles que le fichier cite", () => {
    const elsewhere: Site = { ...SITE, id: "parc", name: "Le Parc", addressLine: "2 allée" };
    const far: Unit = { ...UNIT, id: "loin", siteId: "parc", originRefs: [] };
    const plan = parcPlan([{}], {
      sites: [elsewhere, SITE],
      units: [far, UNIT, UNIT_B],
      runs: [makeRun("parc", { sites: [elsewhere, SITE], units: [far, UNIT, UNIT_B] })],
    });

    expect(plan.comparison.missing).toStrictEqual([
      "Ascenseur B (Le Lac)",
      "Ascenseur A (Le Parc)",
    ]);
  });

  it("se tait quand le fichier ne cite aucune fiche déjà reprise", () => {
    const row = { ref: "IM-9", address: "9 rue Neuve", unitRef: "AP-9" };

    expect(parcPlan([row], { units: [UNIT, UNIT_B], runs }).comparison.missing).toStrictEqual([]);
  });

  it("oublie un import annulé", () => {
    const cancelled = runs.map((run) => ({
      ...run,
      cancelledAt: "2026-12-02T09:00:00.000Z",
      changes: NO_IMPORT_CHANGES,
    }));

    const plan = parcPlan([{}], { units: [UNIT, UNIT_B], runs: cancelled });
    expect(plan.comparison.missing).toStrictEqual([]);
  });
});

describe("clients et contacts", () => {
  const HEADER = "Code client;Client;Type;Contact;Fonction;E-mail;Téléphone";
  const planOf = (
    rows: readonly string[],
    {
      customers = [CUSTOMER],
      contacts = [CONTACT],
      runs = [makeRun("customers", { customers: [CUSTOMER], contacts: [CONTACT] })],
      decisions = {},
    }: {
      customers?: readonly Customer[];
      contacts?: readonly Contact[];
      runs?: readonly ImportRun[];
      decisions?: Parameters<typeof buildCustomerImportPlan>[4]["decisions"];
    } = {},
  ) => {
    const table = parseCsv([HEADER, ...rows].join("\n"));
    return buildCustomerImportPlan(
      table,
      suggestCustomerColumnMapping(table.headers),
      customers,
      contacts,
      { decisions, defaultCustomerType: "managing_agent" },
      contextOf(runs),
    );
  };

  it("met à jour le nom, le type et les coordonnées", () => {
    const plan = planOf([
      "CL-1;Verdier Immobilier;Professionnel;Inès Aubry;Directrice;ines@exemple.test;06 99 00 00 01",
    ]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers).toMatchObject([
      { name: "Verdier Immobilier", type: "business", changed: true },
    ]);
    expect(plan.updatedContacts).toStrictEqual([
      { ...CONTACT, role: "Directrice", email: "ines@exemple.test", phone: "06 99 00 00 01" },
    ]);
  });

  it("ne voit pas d'écart dans l'écriture d'un téléphone", () => {
    const plan = planOf(["CL-1;cabinet verdier;;Inès Aubry;;;06.12.00.00.01"]);

    expect(plan.comparison.differences).toStrictEqual([]);
    expect(plan.updatedContacts).toStrictEqual([]);
  });

  it("ne redemande pas le nom d'un client rapproché par l'utilisateur", () => {
    const rows = ["CL-2;Verdier SARL;;;;;"];
    const first = planOf(rows, {
      decisions: { "ref:cl-2": { kind: "existing", customerId: "customer" } },
    });
    expect(first.issues).toStrictEqual([]);

    const merged = { ...CUSTOMER, originRefs: ["CL-1", "CL-2"] };
    const second = planOf(rows, {
      customers: [merged],
      runs: [
        makeRun("customers", { customers: [CUSTOMER] }),
        makeRun("customers", { customers: [merged] }, first.comparison.kept, {
          customers: [CUSTOMER],
        }),
      ],
    });
    expect(second).toMatchObject({ issues: [], comparison: { differences: [] } });
  });

  it("ajoute un contact renommé et liste l'ancien comme absent", () => {
    const plan = planOf(["CL-1;Cabinet Verdier;;Inès Aubry-Roy;;;0612000001"]);

    expect(plan.contacts).toHaveLength(1);
    expect(plan.comparison.missing).toStrictEqual(["Inès Aubry (Cabinet Verdier)"]);
  });
});

describe("contrats", () => {
  const planOf = (
    rows: readonly string[],
    contracts: readonly Contract[] = [CONTRACT],
    choices: DifferenceChoices = {},
  ) => {
    const table = parseCsv(
      ["N° contrat;Début;Fin;Type de contrat;Code appareil", ...rows].join("\n"),
    );
    return buildContractImportPlan(
      table,
      suggestContractColumnMapping(table.headers),
      {
        contracts,
        units: [UNIT, UNIT_B],
        sites: [SITE],
        lastVisitOf: (unit) => unit.lastVisitBeforeTakeoverOn,
        importedOn: TODAY,
        comparison: contextOf([makeRun("contracts", { contracts: [CONTRACT] })], choices),
      },
      { defaultContractType: null, pastEndMeaning: null },
    );
  };

  it("met à jour le type et la fin", () => {
    const plan = planOf(["CT-1;01/01/2020;31/12/2027;Étendu;AP-1"]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.updatedContracts).toStrictEqual([
      { ...CONTRACT, type: "extended", endsOn: "2027-12-31" },
    ]);
  });

  it("ne remet pas un terme passé à un contrat reconduit", () => {
    expect(planOf(["CT-1;01/01/2020;31/12/2020;;AP-1"]).updatedContracts).toStrictEqual([]);
  });

  it("demande toujours avant de changer les appareils couverts", () => {
    const rows = ["CT-1;01/01/2020;;;AP-1, AP-2"];
    const open = planOf(rows);
    expect(shown(open.comparison)).toStrictEqual([
      [
        "question",
        "coveredUnits",
        "Ascenseur A (Le Lac)",
        "Ascenseur A (Le Lac), Ascenseur B (Le Lac)",
      ],
    ]);

    const choices = answerAll(open.comparison, "file");
    expect(planOf(rows, [CONTRACT], choices).updatedContracts).toMatchObject([
      { unitIds: ["unit", "unit-b"] },
    ]);
  });

  it("refuse une mise à jour qui chevauche un autre contrat, ou dure moins d'un an", () => {
    const ended = { ...CONTRACT, endsOn: isoDate("2026-12-31") };
    const next = { ...CONTRACT, id: "next", reference: "CT-2", startsOn: isoDate("2027-01-01") };
    const rows = ["CT-1;01/01/2020;30/06/2027;;AP-1"];
    const choices = answerAll(planOf(rows, [ended, next]).comparison, "file");
    const plan = planOf(rows, [ended, next], choices);

    expect(plan.issues[0]?.message).toContain("déjà couvert par le contrat « CT-2 »");
    expect(planOf(["CT-1;01/12/2026;30/06/2027;;AP-1"]).issues[0]?.message).toContain(
      "moins d'un an",
    );
  });

  it("laisse un nouveau contrat prendre la place d'un contrat raccourci", () => {
    const plan = planOf(["CT-1;01/01/2020;31/01/2027;;AP-1", "CT-2;01/02/2027;;Minimal;AP-1"]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.contracts).toMatchObject([{ reference: "CT-2" }]);
  });
});

it("une fiche supprimée ne laisse aucune de ses valeurs d'avant au journal (R6)", () => {
  const run = makeRun("customers", { contacts: [{ ...CONTACT, phone: "0699999999" }] }, [], {
    contacts: [CONTACT],
  });
  expect(JSON.stringify(run)).toContain("0612000001");

  expect(JSON.stringify(forgetRecord(run, "contact"))).not.toContain("0612000001");
});
