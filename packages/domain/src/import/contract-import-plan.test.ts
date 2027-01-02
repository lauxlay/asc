import { describe, expect, it } from "vitest";
import { isoDate } from "../date/iso-date.js";
import type { Contract, Site, Unit } from "../entities.js";
import {
  buildContractImportPlan,
  type ContractAnswers,
  type ContractImportContext,
  NO_CONTRACT_ANSWERS,
} from "./contract-import-plan.js";
import { suggestContractColumnMapping } from "./contract-mapping.js";
import { parseCsv } from "./csv.js";

/** Spec 016 — plan d'import des contrats. */

const HEADER = "N° contrat;Début;Fin;Type de contrat;Code appareil;Réf. immeuble";

function makeSite(id: string, name: string, ref: string): Site {
  return {
    id,
    tenantId: "tenant-a",
    name,
    addressLine: `1 rue ${id}`,
    postalCode: "69001",
    city: "Lyon",
    customerId: null,
    accessInfo: null,
    usualTechnicianId: null,
    originRefs: [ref],
  };
}

function makeUnit(id: string, siteId: string, reference: string, ref: string | null): Unit {
  return {
    id,
    tenantId: "tenant-a",
    siteId,
    equipmentType: "elevator",
    reference,
    commissionedOn: null,
    lastStatutoryInspectionOn: null,
    lastVisitBeforeTakeoverOn: isoDate("2026-12-08"),
    originRefs: ref === null ? [] : [ref],
  };
}

const LAC = makeSite("lac", "Résidence du Lac", "IM-1");
const PARC = makeSite("parc", "Le Parc", "IM-2");
const LAC_A = makeUnit("lac-a", "lac", "Ascenseur A", "AP-1");
const LAC_B = makeUnit("lac-b", "lac", "Ascenseur B", "AP-2");
const PARC_A = makeUnit("parc-a", "parc", "Ascenseur A", "AP-3");

function makeContract(overrides: Partial<Contract> = {}): Contract {
  return {
    id: "contract-1",
    tenantId: "tenant-a",
    reference: "CT-1",
    type: "minimal",
    unitIds: ["lac-a"],
    startsOn: isoDate("2020-01-01"),
    endsOn: null,
    ...overrides,
  };
}

function planOf(
  rows: readonly string[],
  {
    header = HEADER,
    answers = {},
    ...context
  }: Partial<ContractImportContext> & {
    header?: string;
    answers?: Partial<ContractAnswers>;
  } = {},
) {
  const table = parseCsv([header, ...rows].join("\n"));
  return buildContractImportPlan(
    table,
    suggestContractColumnMapping(table.headers),
    {
      contracts: [],
      units: [LAC_A, LAC_B, PARC_A],
      sites: [LAC, PARC],
      lastVisitOf: (unit) => unit.lastVisitBeforeTakeoverOn,
      importedOn: isoDate("2027-01-02"),
      ...context,
    },
    { ...NO_CONTRACT_ANSWERS, ...answers },
  );
}

const messages = (issues: readonly { readonly message: string }[]) =>
  issues.map((issue) => issue.message);

describe("lecture des contrats (R1, R2)", () => {
  it("garde le numéro et la vraie date de début", () => {
    const plan = planOf(["2015/0042;01/03/2015;;Étendu;AP-1;"]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.contracts).toStrictEqual([
      {
        reference: "2015/0042",
        type: "extended",
        startsOn: "2015-03-01",
        endsOn: null,
        unitIds: ["lac-a"],
        lineNumber: 2,
      },
    ]);
  });

  it("réunit les lignes d'un même numéro, sans répéter un appareil", () => {
    const plan = planOf([
      "CT-1;01/03/2015;;Minimal;AP-1;",
      "ct-1;;;;AP-2;",
      "CT-1;01/03/2015;;minimal;AP-1;",
    ]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.contracts.map((contract) => contract.unitIds)).toStrictEqual([["lac-a", "lac-b"]]);
  });

  it.each([
    ["CT-1;02/03/2015;;;AP-2;", "deux dates de début différentes"],
    ["CT-1;;;Étendu;AP-2;", "deux types différents"],
  ])("refuse deux lignes qui se contredisent : %s", (second, expected) => {
    const plan = planOf(["CT-1;01/03/2015;;Minimal;AP-1;", second]);

    expect(plan.issues).toHaveLength(1);
    expect(plan.issues[0]).toMatchObject({ lineNumber: 3 });
    expect(plan.issues[0]?.message).toContain(expected);
    expect(plan.contracts).toStrictEqual([]);
  });

  it("ignore un appareil sans contrat, mais pas un contrat sans numéro", () => {
    const plan = planOf([";;;;AP-3;", "CT-1;01/03/2015;;Minimal;AP-1;", ";01/03/2015;;;AP-2;"]);

    expect(plan.issues).toStrictEqual([
      { lineNumber: 4, message: "Le champ « numéro de contrat » est vide" },
    ]);
    expect(messages(plan.notices)).toContain("1 ligne(s) sans contrat, ignorée(s)");
  });

  it("signale une date illisible et une date de début absente", () => {
    const plan = planOf(["CT-1;31/02/2015;;Minimal;AP-1;", "CT-2;;;Minimal;AP-2;"]);

    expect(messages(plan.issues)).toStrictEqual([
      "Valeur invalide pour « date de début » : « 31/02/2015 »",
      "Le contrat « CT-2 » n'a pas de date de début",
    ]);
  });

  it("exige les colonnes du numéro et du début", () => {
    const plan = planOf(["AP-1"], { header: "Code appareil" });

    expect(plan.issues.map((issue) => issue.lineNumber)).toStrictEqual([null, null]);
  });
});

describe("appareils couverts (R3)", () => {
  const unitIdsOf = (unitCell: string, siteCell: string) => {
    const plan = planOf([`CT-1;01/03/2015;;Minimal;"${unitCell}";"${siteCell}"`]);
    return plan.issues.length > 0 ? messages(plan.issues)[0] : plan.contracts[0]?.unitIds;
  };

  it.each([
    ["AP-1, AP-3", "", ["lac-a", "parc-a"]],
    ["AP-1+AP-2", "", ["lac-a", "lac-b"]],
    ["", "IM-1", ["lac-a", "lac-b"]],
    ["", "résidence du lac", ["lac-a", "lac-b"]],
    ["", "IM-1;IM-2", ["lac-a", "lac-b", "parc-a"]],
    ["Ascenseur A", "IM-2", ["parc-a"]],
    ["Ascenseur B", "", ["lac-b"]],
    // L'immeuble a été renommé chez nous : la référence de l'appareil suffit.
    ["AP-1", "Ancien nom", ["lac-a"]],
  ])("appareil « %s », immeuble « %s »", (unitCell, siteCell, expected) => {
    expect(unitIdsOf(unitCell, siteCell)).toStrictEqual(expected);
  });

  it.each([
    ["AP-9", "", "Appareil « AP-9 » introuvable"],
    ["AP-1, AP-9", "", "Appareil « AP-9 » introuvable"],
    ["", "IM-9", "Immeuble « IM-9 » introuvable"],
    ["AP-1", "IM-2", "n'est pas dans l'immeuble « IM-2 »"],
    ["Ascenseur A", "", "désigne 2 appareils"],
  ])("refuse l'appareil « %s », immeuble « %s »", (unitCell, siteCell, expected) => {
    expect(unitIdsOf(unitCell, siteCell)).toContain(expected);
  });

  it("garde entière une référence qui contient un séparateur", () => {
    const odd = makeUnit("odd", "parc", "Monte-charge", "AP-1+2");
    const plan = planOf(["CT-1;01/03/2015;;Minimal;AP-1+2;"], { units: [LAC_A, odd] });

    expect(plan.contracts[0]?.unitIds).toStrictEqual(["odd"]);
  });

  it("reprend un contrat sans appareil, et le dit", () => {
    const plan = planOf(["CT-1;01/03/2015;;Minimal;;"]);

    expect(plan.issues).toStrictEqual([]);
    expect(messages(plan.notices)[0]).toContain("ne couvre aucun appareil");
  });
});

describe("dates et couverture (R4)", () => {
  it("accepte du 1er janvier au 31 décembre, refuse plus court ou à l'envers", () => {
    const plan = planOf([
      "CT-1;01/01/2027;31/12/2027;Minimal;AP-1;",
      "CT-2;01/01/2027;30/06/2027;Minimal;AP-2;",
      "CT-3;01/01/2027;30/06/2026;Minimal;AP-3;",
    ]);

    expect(plan.contracts.map((contract) => contract.reference)).toStrictEqual(["CT-1"]);
    expect(plan.issues.map((issue) => issue.lineNumber)).toStrictEqual([3, 4]);
  });

  it("attend de savoir ce que veut dire une date de fin passée", () => {
    const rows = ["CT-1;01/01/2015;31/12/2015;Minimal;AP-1;", "CT-2;01/01/2026;;Minimal;AP-2;"];

    const asked = planOf(rows);
    expect(asked.pastEndContractCount).toBe(1);
    expect(asked.issues).toHaveLength(1);
    expect(asked.issues[0]?.message).toContain("reconduits ou terminés");

    const renewed = planOf(rows, { answers: { pastEndMeaning: "renewed" } });
    expect(renewed.issues).toStrictEqual([]);
    expect(renewed.contracts[0]).toMatchObject({ startsOn: "2015-01-01", endsOn: null });
    // La question reste affichée : on peut changer d'avis.
    expect(renewed.pastEndContractCount).toBe(1);

    const ended = planOf(rows, { answers: { pastEndMeaning: "ended" } });
    expect(ended.contracts[0]?.endsOn).toBe("2015-12-31");
    expect(messages(ended.notices).join()).toContain(
      "2 appareil(s) du parc resteront sans contrat",
    );
  });

  it("accepte un contrat terminé avant un an : il a pu être résilié", () => {
    const rows = ["CT-1;01/01/2024;15/06/2024;Minimal;AP-1;"];

    expect(planOf(rows, { answers: { pastEndMeaning: "ended" } }).issues).toStrictEqual([]);
  });

  it("ne pose pas la question d'une fin qui tombe aujourd'hui", () => {
    expect(planOf(["CT-1;01/01/2020;02/01/2027;Minimal;AP-1;"]).pastEndContractCount).toBe(0);
  });

  it("refuse deux contrats pour un appareil, dans le fichier et avec l'existant", () => {
    const inFile = planOf(["CT-1;01/01/2020;;Minimal;AP-1;", "CT-2;01/01/2026;;Minimal;;IM-1"]);
    expect(inFile.issues).toStrictEqual([
      {
        lineNumber: 3,
        message:
          "Contrat « CT-2 » : Ascenseur A (Résidence du Lac) est déjà couvert par le contrat « CT-1 » sur cette période",
      },
    ]);

    const withExisting = planOf(["CT-2;01/01/2026;;Minimal;AP-1;"], {
      contracts: [makeContract()],
    });
    expect(withExisting.issues).toHaveLength(1);
  });

  it("accepte deux contrats qui se suivent", () => {
    const plan = planOf(
      ["CT-1;01/01/2024;31/12/2025;Minimal;AP-1;", "CT-2;01/01/2026;;Minimal;AP-1;"],
      { answers: { pastEndMeaning: "ended" } },
    );

    expect(plan.issues).toStrictEqual([]);
    expect(plan.contracts).toHaveLength(2);
  });
});

describe("type du contrat (R5)", () => {
  it("se choisit une fois quand le fichier ne le dit pas", () => {
    const rows = ["CT-1;01/01/2020;;;AP-1;", "CT-2;01/01/2020;;Étendu;AP-2;"];

    expect(messages(planOf(rows).issues)).toStrictEqual([
      "1 contrat(s) sans type : choisissez-le ci-dessus",
    ]);
    expect(
      planOf(rows, { answers: { defaultContractType: "minimal" } }).contracts.map(
        (contract) => contract.type,
      ),
    ).toStrictEqual(["minimal", "extended"]);
  });

  it("refuse une désignation inconnue, même avec un type par défaut", () => {
    const plan = planOf(["CT-1;01/01/2020;;Premium;AP-1;"], {
      answers: { defaultContractType: "minimal" },
    });

    expect(plan.issues[0]?.message).toContain("Type de contrat inconnu : « Premium »");
  });
});

describe("contrat déjà enregistré (R6)", () => {
  it("le garde sans rien dire quand le fichier dit la même chose", () => {
    const plan = planOf(["ct-1;01/01/2020;31/12/2020;;AP-1;"], {
      contracts: [makeContract()],
      units: [LAC_A],
    });

    expect(plan).toMatchObject({
      contracts: [],
      keptContractCount: 1,
      untypedContractCount: 0,
      pastEndContractCount: 0,
      issues: [],
      notices: [],
    });
  });

  it("demande pour chaque écart, et n'applique rien d'ici là", () => {
    const plan = planOf(["CT-1;01/02/2020;;Étendu;AP-1, AP-2;"], { contracts: [makeContract()] });

    expect(plan.contracts).toStrictEqual([]);
    expect(plan.updatedContracts).toStrictEqual([]);
    expect(plan.comparison.differences.map(({ field, kind }) => [field, kind])).toStrictEqual([
      ["contractType", "question"],
      ["startsOn", "question"],
      ["coveredUnits", "question"],
    ]);
    expect(messages(plan.issues)).toStrictEqual([
      "3 valeur(s) différente(s) chez vous et dans le fichier : choisissez ci-dessus",
    ]);
  });
});

describe("bilan du parc (R7)", () => {
  it("annonce les faux retards et les appareils sans contrat", () => {
    const unknown = { ...LAC_A, lastVisitBeforeTakeoverOn: null };
    const plan = planOf(["CT-1;01/03/2015;;Minimal;AP-1, AP-2;"], {
      units: [unknown, LAC_B, PARC_A],
    });

    expect(messages(plan.notices)).toStrictEqual([
      "1 appareil(s) sans dernière visite connue s'afficheront en retard tant qu'elle n'est pas saisie sur la fiche de l'immeuble : Ascenseur A (Résidence du Lac)",
      "1 appareil(s) du parc resteront sans contrat, donc sans échéance de visite : Ascenseur A (Le Parc)",
    ]);
  });

  it("n'annonce aucun retard pour un contrat récent ou terminé", () => {
    const units = [{ ...LAC_A, lastVisitBeforeTakeoverOn: null }];

    expect(planOf(["CT-1;15/12/2026;;Minimal;AP-1;"], { units }).notices).toStrictEqual([]);
    const ended = planOf(["CT-1;01/01/2015;31/12/2015;Minimal;AP-1;"], {
      units,
      answers: { pastEndMeaning: "ended" },
    });
    expect(messages(ended.notices).join()).not.toContain("en retard");
  });

  it("ne nomme que les premiers d'une longue liste", () => {
    const units = Array.from({ length: 12 }, (_value, index) =>
      makeUnit(`u-${index}`, "lac", `Ascenseur ${index}`, `X-${index}`),
    );
    const plan = planOf(["CT-1;01/03/2026;;Minimal;X-0;"], { units });

    expect(plan.notices[0]?.message).toMatch(/^11 appareil\(s\).* et 6 autre\(s\)$/);
  });
});
