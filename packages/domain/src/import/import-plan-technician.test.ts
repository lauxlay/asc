import { describe, expect, it } from "vitest";
import { isoDate } from "../date/iso-date.js";
import type { Site, TeamMember } from "../entities.js";
import { suggestColumnMapping } from "./column-mapping.js";
import { parseCsv } from "./csv.js";
import { NO_CUSTOMER_ANSWERS } from "./customer-import-plan.js";
import { buildImportPlan } from "./import-plan.js";

/** Spec 020, R7 — technicien habituel dans le fichier du parc. */

const MARC: TeamMember = {
  id: "marc",
  tenantId: "tenant-a",
  email: null,
  name: "Marc Vidal",
  role: "technician",
  active: true,
  hasAccount: false,
  isFieldWorker: true,
  phone: null,
  sectorIds: [],
  workingDays: [],
  startingPoint: null,
  qualifications: [],
  originRefs: ["T-01"],
};
const LEA: TeamMember = { ...MARC, id: "lea", name: "Léa Brun", originRefs: ["T-02"] };

const SITE: Site = {
  id: "site-1",
  tenantId: "tenant-a",
  customerId: null,
  name: "Les Tilleuls",
  addressLine: "12 rue des Lilas",
  postalCode: "69003",
  city: "Lyon",
  accessInfo: null,
  usualTechnicianId: null,
  originRefs: [],
};

function planOf(technicians: readonly string[], sites: readonly Site[] = []) {
  const table = parseCsv(
    [
      "Immeuble;Adresse;CP;Ville;Repère;Technicien habituel",
      ...technicians.map(
        (name, index) => `Les Tilleuls;12 rue des Lilas;69003;Lyon;A${index};${name}`,
      ),
    ].join("\n"),
  );
  return buildImportPlan(
    table,
    suggestColumnMapping(table.headers),
    sites,
    [],
    isoDate("2027-01-02"),
    { customers: [], contacts: [], answers: NO_CUSTOMER_ANSWERS, team: [MARC, LEA] },
  );
}

describe("technicien habituel", () => {
  it("se reconnaît par le nom ou le matricule", () => {
    for (const written of ["VIDAL Marc", "t-01"]) {
      const plan = planOf([written]);
      expect(plan.sites[0]?.usualTechnicianId).toBe("marc");
      expect(plan.notices).toStrictEqual([]);
    }
  });

  it("inconnu, se signale une fois et ne bloque pas", () => {
    const plan = planOf(["Paul Roy", "Paul Roy"]);
    expect(plan.issues).toStrictEqual([]);
    expect(plan.sites[0]?.usualTechnicianId).toBeNull();
    expect(plan.notices).toStrictEqual([
      { lineNumber: 2, message: expect.stringContaining("importez l'équipe") },
    ]);
  });

  it("retient le premier de deux, et le dit", () => {
    const plan = planOf(["Marc Vidal", "Léa Brun"]);
    expect(plan.sites[0]?.usualTechnicianId).toBe("marc");
    expect(plan.notices[0]?.message).toContain("Marc Vidal est retenu");
  });

  it("complète un immeuble déjà là", () => {
    const plan = planOf(["Marc Vidal"], [SITE]);
    expect(plan.sites[0]).toMatchObject({ usualTechnicianId: "marc", changed: true });
    expect(plan.comparison.differences).toMatchObject([
      { field: "usualTechnician", ours: null, written: "Marc Vidal", kind: "update" },
    ]);
  });

  it("demande avant de remplacer un choix fait chez nous", () => {
    const plan = planOf(["Marc Vidal"], [{ ...SITE, usualTechnicianId: "lea" }]);
    expect(plan.sites[0]?.usualTechnicianId).toBe("lea");
    expect(plan.comparison.differences).toMatchObject([
      { ours: "Léa Brun", written: "Marc Vidal", kind: "question" },
    ]);
  });
});
