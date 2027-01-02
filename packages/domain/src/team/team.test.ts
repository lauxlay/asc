import { describe, expect, it } from "vitest";
import { isoDate } from "../date/iso-date.js";
import type { Sector, TeamMember } from "../entities.js";
import { personKeyOf, TechnicianFinder } from "./person-names.js";
import { qualificationStatusOf } from "./qualifications.js";
import { postalCodesWithoutSector, sectorOf, technicianSuggester } from "./technicians.js";
import { isDayOff, readWorkingDays, workingDaysLabel } from "./working-days.js";

/** Spec 020 — équipe et secteurs. */

function makeMember(overrides: Partial<TeamMember> = {}): TeamMember {
  return {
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
    originRefs: [],
    ...overrides,
  };
}

const NORTH: Sector = {
  id: "north",
  tenantId: "tenant-a",
  name: "Nord",
  postalCodes: ["69004", "69006"],
  originRefs: [],
};

describe("jours travaillés", () => {
  it.each([
    ["lundi au vendredi", [1, 2, 3, 4, 5]],
    ["Du lundi au jeudi", [1, 2, 3, 4]],
    ["lun-ven", [1, 2, 3, 4, 5]],
    ["Lun. à Sam.", [1, 2, 3, 4, 5, 6]],
    ["L-V", [1, 2, 3, 4, 5]],
    ["LMMJV", [1, 2, 3, 4, 5]],
    ["lundi, mardi ; jeudi", [1, 2, 4]],
    ["vendredi et lundi", [1, 5]],
    ["lundi mercredi", [1, 3]],
    ["lun-mer, ven", [1, 2, 3, 5]],
    ["mardis", [2]],
    ["Tous les jours", [1, 2, 3, 4, 5, 6, 7]],
    ["", []],
  ])("lit « %s »", (raw, expected) => {
    expect(readWorkingDays(raw)).toStrictEqual(expected);
  });

  it.each(["temps plein", "M", "vendredi au lundi", "lundi au", "35h", ","])(
    "ne devine pas « %s »",
    (raw) => {
      expect(readWorkingDays(raw)).toBeUndefined();
    },
  );

  it("se relit tel qu'affiché", () => {
    for (const days of [[1, 2, 3, 4, 5], [1, 2, 4], [2], [1, 2, 3, 4, 5, 6, 7]] as const) {
      expect(readWorkingDays(workingDaysLabel(days) ?? "")).toStrictEqual(days);
    }
    expect(workingDaysLabel([])).toBeNull();
  });

  it("ne dit un jour non travaillé que si les jours sont connus", () => {
    const sunday = isoDate("2027-01-03");
    expect(isDayOff([1, 2, 3, 4, 5], sunday)).toBe(true);
    expect(isDayOff([7], sunday)).toBe(false);
    expect(isDayOff([], sunday)).toBe(false);
  });
});

describe("habilitations", () => {
  const today = isoDate("2027-01-02");
  it.each([
    ["2027-01-01", "expired"],
    ["2027-01-02", "to_renew"],
    ["2027-03-03", "to_renew"],
    ["2027-03-04", "valid"],
  ])("fin le %s : %s", (expiresOn, expected) => {
    expect(qualificationStatusOf({ name: "H1V", expiresOn: isoDate(expiresOn) }, today)).toBe(
      expected,
    );
  });

  it("sans date, ne suppose rien", () => {
    expect(qualificationStatusOf({ name: "H1V", expiresOn: null }, today)).toBe("undated");
  });
});

describe("technicien d'un immeuble", () => {
  const marc = makeMember({ sectorIds: ["north"] });
  const lea = makeMember({ id: "lea", name: "Léa Brun" });
  const site = { postalCode: "69004", usualTechnicianId: null };

  it("propose le technicien habituel avant celui du secteur", () => {
    expect(
      technicianSuggester([marc, lea], [NORTH])({ ...site, usualTechnicianId: "lea" }),
    ).toEqual({ technicianId: "lea", reason: "usual" });
  });

  it("propose celui du secteur quand il est seul", () => {
    expect(technicianSuggester([marc, lea], [NORTH])(site)).toEqual({
      technicianId: "marc",
      reason: "sector",
    });
  });

  it("ne tire pas au sort entre deux techniciens", () => {
    const both = [marc, { ...lea, sectorIds: ["north"] }];
    expect(technicianSuggester(both, [NORTH])(site)).toBeNull();
  });

  it.each([{ active: false }, { isFieldWorker: false }])("écarte une personne %o", (change) => {
    const gone = { ...lea, ...change, sectorIds: ["north"] };
    const suggest = technicianSuggester([marc, gone], [NORTH]);
    // Le secteur n'a plus qu'un technicien, et prend le relais de l'habituel.
    expect(suggest({ ...site, usualTechnicianId: "lea" })).toEqual({
      technicianId: "marc",
      reason: "sector",
    });
  });

  it("ne propose personne hors de tout secteur", () => {
    expect(technicianSuggester([marc], [NORTH])({ ...site, postalCode: "75001" })).toBeNull();
    expect(sectorOf({ postalCode: "75001" }, [NORTH])).toBeNull();
    expect(sectorOf(site, [NORTH])).toBe(NORTH);
  });

  it("liste les codes postaux sans secteur, avec leur nombre d'immeubles", () => {
    const sites = [
      { postalCode: "69100", city: "Villeurbanne" },
      { postalCode: "69004", city: "Lyon" },
      { postalCode: "69100", city: "Villeurbanne" },
      { postalCode: "69003", city: "Lyon" },
    ];
    expect(postalCodesWithoutSector(sites, [NORTH])).toStrictEqual([
      { postalCode: "69003", city: "Lyon", siteCount: 1 },
      { postalCode: "69100", city: "Villeurbanne", siteCount: 2 },
    ]);
  });
});

describe("retrouver un technicien par son nom", () => {
  const marc = makeMember({ originRefs: ["T-01"] });

  it("ignore l'ordre, la casse et les accents", () => {
    expect(personKeyOf("LÉON  Élise")).toBe(personKeyOf("Elise Leon"));
    expect(new TechnicianFinder([marc]).find("VIDAL Marc")).toEqual({ id: "marc" });
    expect(new TechnicianFinder([marc]).find("t-01")).toEqual({ id: "marc" });
  });

  it("explique pourquoi il ne trouve pas", () => {
    const finder = new TechnicianFinder([
      marc,
      makeMember({ id: "other", originRefs: ["T-02"] }),
      makeMember({ id: "gone", name: "Paul Roy", active: false }),
    ]);
    expect(finder.find("Inconnu")).toMatchObject({ id: null });
    expect(finder.find("Marc Vidal")).toMatchObject({
      problem: expect.stringContaining("Plusieurs techniciens"),
    });
    expect(finder.find("Paul Roy")).toMatchObject({
      problem: expect.stringContaining("n'intervient plus"),
    });
    expect(finder.find("T-02")).toEqual({ id: "other" });
  });

  it("préfère l'homonyme encore en activité", () => {
    const finder = new TechnicianFinder([marc, makeMember({ id: "old", active: false })]);
    expect(finder.find("Marc Vidal")).toEqual({ id: "marc" });
  });
});
