import { describe, expect, it } from "vitest";
import { isoDate } from "../date/iso-date.js";
import type { Sector, TeamMember } from "../entities.js";
import { parseCsv } from "./csv.js";
import {
  type ComparisonContext,
  type DifferenceChoices,
  importBaselineOf,
} from "./import-comparison.js";
import { type ImportRun, importChangesOf, importCountsOf } from "./import-run.js";
import { buildTeamImportPlan } from "./team-import-plan.js";
import { suggestTeamColumnMapping } from "./team-mapping.js";

/** Spec 020, R6 et R8 — import de l'équipe. */

const MARC: TeamMember = {
  id: "marc",
  tenantId: "tenant-a",
  email: null,
  name: "Marc Vidal",
  role: "technician",
  active: true,
  hasAccount: false,
  isFieldWorker: true,
  phone: "06 00 00 00 01",
  sectorIds: ["north"],
  workingDays: [1, 2, 3, 4, 5],
  startingPoint: "Dépôt de Vénissieux",
  qualifications: [{ name: "H1V", expiresOn: isoDate("2027-12-31") }],
  originRefs: ["T-01"],
};
const NORTH: Sector = {
  id: "north",
  tenantId: "tenant-a",
  name: "Nord",
  postalCodes: ["69004"],
  originRefs: [],
};

const HEADER =
  "Matricule;Nom;Prénom;E-mail;Téléphone;Secteur;Jours travaillés;Dépôt;Habilitation;Date de fin";
const fingerprintOf = (value: unknown) => JSON.stringify(value ?? null);

function planOf(
  rows: readonly string[],
  {
    header = HEADER,
    team = [],
    sectors = [],
    context,
  }: {
    header?: string;
    team?: readonly TeamMember[];
    sectors?: readonly Sector[];
    context?: ComparisonContext;
  } = {},
) {
  const table = parseCsv([header, ...rows].join("\n"));
  return buildTeamImportPlan(
    table,
    suggestTeamColumnMapping(table.headers),
    team,
    sectors,
    context,
  );
}

/** Comme si `imported` venait d'un premier import. */
function after(
  imported: readonly TeamMember[],
  choices: DifferenceChoices = {},
): ComparisonContext {
  const changes = importChangesOf({ members: imported }, {}, [], fingerprintOf);
  const run: ImportRun = {
    id: "run",
    tenantId: "tenant-a",
    kind: "team",
    fileName: null,
    importedAt: "2027-01-02T09:00:00.000Z",
    importedBy: "user",
    cancelledAt: null,
    cancelledBy: null,
    counts: importCountsOf(changes),
    changes,
  };
  return { baseline: importBaselineOf([run]), choices, fingerprintOf };
}

const SAME_ROW =
  "T-01;Vidal;Marc;;06 00 00 00 01;Nord;lundi au vendredi;Dépôt de Vénissieux;H1V;31/12/2027";

describe("nouvelle équipe", () => {
  it("lit une fiche complète", () => {
    const plan = planOf([
      "T-01;VIDAL;Marc;marc@exemple.test;600000001;Nord, 69003;lun-ven;Dépôt de Vénissieux;B2V, H1V;31/12/2027",
    ]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.created).toStrictEqual([
      {
        name: "Marc VIDAL",
        email: "marc@exemple.test",
        phone: "0600000001",
        sectorIds: ["new:69003", "new:nord"],
        workingDays: [1, 2, 3, 4, 5],
        startingPoint: "Dépôt de Vénissieux",
        qualifications: [
          { name: "B2V", expiresOn: "2027-12-31" },
          { name: "H1V", expiresOn: "2027-12-31" },
        ],
        originRefs: ["T-01"],
      },
    ]);
    // Un secteur écrit comme un code postal le prend.
    expect(plan.sectors).toStrictEqual([
      { key: "new:nord", name: "Nord", postalCodes: [] },
      { key: "new:69003", name: "69003", postalCodes: ["69003"] },
    ]);
  });

  it("se contente d'un nom", () => {
    const plan = planOf(["Léa Brun"], { header: "Technicien" });
    expect(plan.issues).toStrictEqual([]);
    expect(plan.created[0]).toMatchObject({
      name: "Léa Brun",
      email: null,
      workingDays: [],
      qualifications: [],
    });
  });

  it("réunit les lignes d'une personne, et garde le dernier renouvellement", () => {
    const plan = planOf([
      "T-01;Vidal;Marc;;;Nord;;;H1V;31/12/2024",
      "T-01;Vidal;Marc;;;Est;;;h1v;31/12/2027",
      ";Marc;Vidal;;;;;;CACES;",
    ]);
    expect(plan.created).toHaveLength(1);
    expect(plan.created[0]).toMatchObject({
      sectorIds: ["new:est", "new:nord"],
      qualifications: [
        { name: "CACES", expiresOn: null },
        { name: "H1V", expiresOn: "2027-12-31" },
      ],
    });
  });

  it("sépare deux homonymes aux matricules différents", () => {
    const rows = ["T-01;Vidal;Marc;;;;;;;", "T-02;Vidal;Marc;;;;;;;"];
    expect(planOf(rows).created).toHaveLength(2);
    expect(planOf([...rows, ";Vidal;Marc;;;;;;;"]).issues).toStrictEqual([
      expect.objectContaining({ lineNumber: 4, message: expect.stringContaining("matricule") }),
    ]);
  });

  it.each([
    [";;Marc;;;;;;;", "« nom » est vide"],
    [";Vidal;;pas-un-mail;;;;;;", "E-mail invalide"],
    [";Vidal;;;;;temps plein;;;", "Jours travaillés illisibles"],
    [";Vidal;;;;;;;H1V;31/02/2027", "Date de fin d'habilitation invalide"],
    [";Vidal;;;;;;;;31/12/2027", "sans habilitation"],
  ])("refuse la ligne « %s »", (row, message) => {
    expect(planOf([row]).issues).toStrictEqual([
      { lineNumber: 2, message: expect.stringContaining(message) },
    ]);
  });

  it("refuse deux téléphones pour une personne, et un e-mail pour deux", () => {
    expect(
      planOf([";Vidal;Marc;;0600000001;;;;;", ";Vidal;Marc;;0600000002;;;;;"]).issues,
    ).toHaveLength(1);
    expect(
      planOf(["T-01;Vidal;Marc;a@b.test;;;;;;", "T-02;Brun;Léa;A@b.test;;;;;;"]).issues[0]?.message,
    ).toContain("deux personnes");
  });

  it("exige la colonne du nom", () => {
    expect(planOf(["Nord"], { header: "Secteur" }).issues[0]?.message).toContain("nom");
  });
});

describe("équipe déjà là", () => {
  const known = { team: [MARC], sectors: [NORTH] };

  it("ne change rien quand le fichier dit la même chose", () => {
    const plan = planOf([SAME_ROW], known);
    expect(plan).toMatchObject({ created: [], updated: [], reusedCount: 1, sectors: [] });
    expect(plan.issues).toStrictEqual([]);
  });

  it("reconnaît un secteur renommé chez nous", () => {
    const renamed = { ...NORTH, name: "Lyon nord", originRefs: ["Nord"] };
    const plan = planOf([SAME_ROW], { team: [MARC], sectors: [renamed] });
    expect(plan).toMatchObject({ updated: [], sectors: [] });
  });

  it("met à jour ce que seul le fichier a changé", () => {
    const plan = planOf([SAME_ROW.replace("31/12/2027", "30/06/2030").replace("Nord", "Est")], {
      ...known,
      context: after([MARC]),
    });
    expect(plan.issues).toStrictEqual([]);
    expect(plan.updated).toStrictEqual([
      {
        ...MARC,
        sectorIds: ["new:est"],
        qualifications: [{ name: "H1V", expiresOn: "2030-06-30" }],
      },
    ]);
    expect(plan.comparison.differences).toMatchObject([
      { field: "sectors", ours: "Nord", written: "Est", kind: "update" },
      { field: "qualifications", ours: "H1V (31/12/2027)", written: "H1V (30/06/2030)" },
    ]);
  });

  it("garde ce que nous seuls avons changé", () => {
    const ours = { ...MARC, workingDays: [1, 2, 3, 4] as const, sectorIds: [] };
    const plan = planOf([SAME_ROW], { ...known, team: [ours], context: after([MARC]) });
    expect(plan).toMatchObject({ updated: [], issues: [] });
  });

  it("pose la question quand les deux ont changé, et ne crée le secteur que s'il est pris", () => {
    const ours = { ...MARC, sectorIds: [] };
    const row = SAME_ROW.replace("Nord", "Est");
    const asked = planOf([row], { ...known, team: [ours], context: after([MARC]) });
    const [question] = asked.comparison.differences;
    expect(question).toMatchObject({ field: "sectors", kind: "question" });
    expect(asked.issues).toHaveLength(1);

    const answered = (choice: "ours" | "file") =>
      planOf([row], {
        ...known,
        team: [ours],
        context: after([MARC], { [question?.key ?? ""]: choice }),
      });
    expect(answered("ours")).toMatchObject({ updated: [], sectors: [], issues: [] });
    expect(answered("file").sectors).toHaveLength(1);
    expect(answered("file").updated[0]?.sectorIds).toStrictEqual(["new:est"]);
  });

  it("complète une fiche créée à la main, sans question", () => {
    const blank: TeamMember = {
      ...MARC,
      phone: null,
      sectorIds: [],
      workingDays: [],
      startingPoint: null,
      qualifications: [],
      originRefs: [],
    };
    const plan = planOf([SAME_ROW], { ...known, team: [blank] });
    expect(plan.issues).toStrictEqual([]);
    expect(plan.updated).toStrictEqual([MARC]);
  });

  it("ne change jamais l'e-mail d'un compte ouvert", () => {
    const open = { ...MARC, hasAccount: true, email: "marc@exemple.test" };
    const row = SAME_ROW.replace("Marc;;", "Marc;autre@exemple.test;");
    const plan = planOf([row], { ...known, team: [open] });
    expect(plan).toMatchObject({ updated: [], issues: [] });
    expect(plan.notices[0]?.message).toContain("se connecte avec marc@exemple.test");
  });

  it("reprend l'e-mail d'une personne sans compte", () => {
    const row = SAME_ROW.replace("Marc;;", "Marc;marc@exemple.test;");
    expect(planOf([row], known).updated[0]?.email).toBe("marc@exemple.test");
  });

  it("signale une personne désactivée, et celles qui manquent", () => {
    const lea = { ...MARC, id: "lea", name: "Léa Brun", originRefs: ["T-02"] };
    const plan = planOf([SAME_ROW], {
      team: [{ ...MARC, active: false }, lea],
      sectors: [NORTH],
      context: after([MARC, lea]),
    });
    expect(plan.notices[0]?.message).toContain("désactivé");
    expect(plan.comparison.missing).toStrictEqual(["Léa Brun"]);
  });
});
