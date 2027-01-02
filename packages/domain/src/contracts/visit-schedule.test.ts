import { describe, expect, it } from "vitest";
import { computeDeadlines } from "../compliance/deadlines.js";
import { type IsoDate, isoDate } from "../date/iso-date.js";
import type { Contract, Unit } from "../entities.js";
import { VISIT_SCHEDULE_INTERVAL_DAYS } from "../equipment/maintenance-rules.js";
import {
  catchUpVisits,
  type ExistingVisit,
  missingVisits as missingVisitsByType,
  type PendingVisit,
  realignVisits,
  type ScheduledVisit,
  scheduleVisits as scheduleVisitsByType,
  VISIT_SCHEDULE_HORIZON_MONTHS,
} from "./visit-schedule.js";

/** Spec 009, R1 et R3 — calendrier prévisionnel des visites. */

function makeContract(overrides: Partial<Contract> = {}): Contract {
  return {
    id: "contract-1",
    tenantId: "tenant-a",
    reference: "CT-2026-014",
    type: "minimal",
    unitIds: ["unit-1"],
    startsOn: isoDate("2026-01-01"),
    endsOn: null,
    ...overrides,
  };
}

/** Parc d'ascenseurs seuls : le cas de la spec 009. Les portails sont plus bas. */
function scheduleVisits(contract: Contract, generatedOn: IsoDate): ScheduledVisit[] {
  return scheduleVisitsByType(contract, generatedOn, () => "elevator");
}

const missingVisits = (planned: readonly ScheduledVisit[], existing: readonly ScheduledVisit[]) =>
  missingVisitsByType(planned, existing, () => "elevator");

const TODAY = isoDate("2026-01-01");

function daysOf(visits: readonly ScheduledVisit[]): string[] {
  return visits.map((visit) => visit.dueOn);
}

describe("scheduleVisits", () => {
  it("pose la première visite un intervalle après la prise d'effet", () => {
    const visits = scheduleVisits(makeContract(), TODAY);

    expect(visits[0]?.dueOn).toBe("2026-02-05");
  });

  it("espace les visites d'exactement 35 jours", () => {
    const visits = scheduleVisits(makeContract(), TODAY);

    expect(daysOf(visits).slice(0, 4)).toStrictEqual([
      "2026-02-05",
      "2026-03-12",
      "2026-04-16",
      "2026-05-21",
    ]);
  });

  it("reste dans la marge légale des six semaines", () => {
    // La règle est « au moins une toutes les 6 semaines » : l'intervalle de
    // génération doit lui laisser du jeu, sans quoi le moindre report est une
    // infraction.
    expect(VISIT_SCHEDULE_INTERVAL_DAYS).toBeLessThan(42);
  });

  it("couvre douze mois et pas davantage", () => {
    const visits = scheduleVisits(makeContract(), TODAY);

    // Dix créneaux dans l'année, le dernier à cinq semaines de l'horizon.
    expect(visits.at(-1)?.dueOn).toBe("2026-12-17");
    expect(visits).toHaveLength(10);
    expect(VISIT_SCHEDULE_HORIZON_MONTHS).toBe(12);
  });

  it("s'arrête à la fin du contrat quand elle tombe avant l'horizon", () => {
    const visits = scheduleVisits(makeContract({ endsOn: isoDate("2026-04-30") }), TODAY);

    expect(daysOf(visits)).toStrictEqual(["2026-02-05", "2026-03-12", "2026-04-16"]);
  });

  it("ne produit rien quand le contrat se termine avant la première échéance", () => {
    expect(scheduleVisits(makeContract({ endsOn: isoDate("2026-01-15") }), TODAY)).toStrictEqual(
      [],
    );
  });

  it("ignore le passé et reprend à la prochaine échéance à venir", () => {
    // Contrat de 2023 généré en 2026 : on prépare, on ne réécrit pas
    // l'historique.
    const visits = scheduleVisits(
      makeContract({ startsOn: isoDate("2023-03-01") }),
      isoDate("2026-06-15"),
    );

    // La série reste celle du contrat : on reprend au créneau suivant, sans
    // recaler le rythme sur la date de génération.
    expect(visits[0]?.dueOn).toBe("2026-07-08");
    for (const visit of visits) {
      expect(visit.dueOn >= "2026-06-15").toBe(true);
    }
  });

  it("garde des dates ancrées sur le contrat, quelle que soit la date de génération", () => {
    // C'est ce qui rend l'idempotence possible sans marqueur en base.
    const contract = makeContract({ startsOn: isoDate("2023-03-01") });
    const early = scheduleVisits(contract, isoDate("2026-06-15"));
    const late = scheduleVisits(contract, isoDate("2026-08-20"));

    const common = new Set(daysOf(early));
    const overlap = daysOf(late).filter((day) => common.has(day));
    expect(overlap.length).toBeGreaterThan(0);
  });

  it("produit une série par appareil couvert", () => {
    const visits = scheduleVisits(makeContract({ unitIds: ["unit-1", "unit-2", "unit-3"] }), TODAY);

    expect(
      visits.filter((visit) => visit.dueOn === "2026-02-05").map((visit) => visit.unitId),
    ).toStrictEqual(["unit-1", "unit-2", "unit-3"]);
    expect(visits).toHaveLength(30);
  });

  it("ne produit rien pour un contrat sans appareil", () => {
    expect(scheduleVisits(makeContract({ unitIds: [] }), TODAY)).toStrictEqual([]);
  });

  it("rend les échéances dans l'ordre chronologique", () => {
    const days = daysOf(scheduleVisits(makeContract({ unitIds: ["unit-1", "unit-2"] }), TODAY));

    expect([...days].sort()).toStrictEqual(days);
  });

  it("est déterministe", () => {
    const contract = makeContract({ unitIds: ["unit-1", "unit-2"] });

    expect(scheduleVisits(contract, TODAY)).toStrictEqual(scheduleVisits(contract, TODAY));
  });

  it("traverse une année bissextile sans décaler la cadence", () => {
    const visits = scheduleVisits(
      makeContract({ startsOn: isoDate("2028-01-25") }),
      isoDate("2028-01-25"),
    );

    // 25 janvier + 35 jours = 29 février, qui existe en 2028.
    expect(visits[0]?.dueOn).toBe("2028-02-29");
    expect(visits[1]?.dueOn).toBe("2028-04-04");
  });

  it("enjambe le passage d'année", () => {
    const visits = scheduleVisits(
      makeContract({ startsOn: isoDate("2026-11-20") }),
      isoDate("2026-11-20"),
    );

    expect(daysOf(visits).slice(0, 2)).toStrictEqual(["2026-12-25", "2027-01-29"]);
  });

  it("ne bronche pas sur le changement d'heure", () => {
    // Les jours calendaires ignorent les fuseaux : la semaine du passage à
    // l'heure d'été fait sept jours comme les autres.
    const visits = scheduleVisits(
      makeContract({ startsOn: isoDate("2026-02-22") }),
      isoDate("2026-02-22"),
    );

    expect(visits[0]?.dueOn).toBe("2026-03-29");
  });
});

/** Spec 011, R3 — chaque type à sa cadence. */
describe("scheduleVisits avec des portails", () => {
  const typeOf = (unitId: string) => (unitId === "portail" ? "gate" : "elevator");

  it("pose deux visites par an sur un portail", () => {
    const visits = scheduleVisitsByType(makeContract({ unitIds: ["portail"] }), TODAY, typeOf);

    expect(daysOf(visits)).toStrictEqual(["2026-06-11", "2026-11-19"]);
  });

  it("mêle les deux cadences dans un même contrat, en ordre chronologique", () => {
    const visits = scheduleVisitsByType(
      makeContract({ unitIds: ["portail", "ascenseur"] }),
      TODAY,
      typeOf,
    );

    expect(visits.filter((visit) => visit.unitId === "portail")).toHaveLength(2);
    expect(visits.filter((visit) => visit.unitId === "ascenseur")).toHaveLength(10);
    expect([...daysOf(visits)].sort()).toStrictEqual(daysOf(visits));
  });
});

describe("missingVisits", () => {
  const planned: readonly ScheduledVisit[] = [
    { unitId: "unit-1", dueOn: isoDate("2026-02-05") },
    { unitId: "unit-1", dueOn: isoDate("2026-03-12") },
    { unitId: "unit-2", dueOn: isoDate("2026-02-05") },
  ];

  it("rend tout quand rien n'existe", () => {
    expect(missingVisits(planned, [])).toStrictEqual(planned);
  });

  it("retire les échéances déjà couvertes", () => {
    const covered = [{ unitId: "unit-1", dueOn: isoDate("2026-02-05") }];

    expect(missingVisits(planned, covered)).toStrictEqual([planned[1], planned[2]]);
  });

  it("distingue deux appareils à la même date", () => {
    const covered = [{ unitId: "unit-2", dueOn: isoDate("2026-02-05") }];

    expect(missingVisits(planned, covered).map((visit) => visit.unitId)).toStrictEqual([
      "unit-1",
      "unit-1",
    ]);
  });

  it("ne rend rien quand tout est couvert", () => {
    expect(missingVisits(planned, planned)).toStrictEqual([]);
  });

  it("tient un créneau pour couvert par une visite voisine", () => {
    // Une visite planifiée garde sa date quand la série se recale : 17 jours
    // d'écart, c'est encore elle ; 18, c'est le créneau d'à côté.
    const near = [{ unitId: "unit-2", dueOn: isoDate("2026-02-22") }];
    const far = [{ unitId: "unit-2", dueOn: isoDate("2026-02-23") }];

    expect(missingVisits(planned, near)).toStrictEqual([planned[0], planned[1]]);
    expect(missingVisits(planned, far)).toStrictEqual(planned);
  });

  it("ignore les couvertures qui ne correspondent à rien de prévu", () => {
    const covered = [{ unitId: "unit-9", dueOn: isoDate("2030-01-01") }];

    expect(missingVisits(planned, covered)).toStrictEqual(planned);
  });
});

describe("catchUpVisits", () => {
  const unitId = "unit-1";
  const catchUp = (
    generatedOn: string,
    {
      contract = makeContract(),
      existing = [],
      type = "elevator",
    }: {
      contract?: Contract;
      existing?: readonly ExistingVisit[];
      type?: "elevator" | "gate";
    } = {},
  ) => daysOf(catchUpVisits(contract, isoDate(generatedOn), () => type, existing));

  it("ne rattrape rien quand le contrat est saisi le jour de sa prise d'effet", () => {
    expect(catchUp("2026-01-01")).toStrictEqual([]);
  });

  it("ne rattrape rien tant que le premier créneau est encore à venir", () => {
    expect(catchUp("2026-02-05")).toStrictEqual([]);
  });

  it("pose la visite à la limite légale quand le premier créneau vient de passer", () => {
    // Créneau des 35 jours dépassé d'un jour, limite des 42 jours encore à tenir :
    // sans rattrapage, la prochaine visite proposée serait le 12 mars.
    expect(catchUp("2026-02-06")).toStrictEqual(["2026-02-12"]);
  });

  it("donne la même date que la conformité, même dépassée", () => {
    const contract = makeContract();
    const reference = isoDate("2026-07-01");
    const unit: Unit = {
      id: unitId,
      tenantId: "tenant-a",
      siteId: "site-1",
      reference: "Ascenseur A",
      equipmentType: "elevator",
      commissionedOn: null,
      lastStatutoryInspectionOn: null,
      lastVisitBeforeTakeoverOn: null,
      originRefs: [],
    };
    const deadline = computeDeadlines(unit, contract, [], reference).find(
      ({ kind }) => kind === "visit_6w",
    );

    expect(deadline?.status).toBe("overdue");
    expect(catchUp("2026-07-01", { contract })).toStrictEqual([deadline?.dueOn]);
  });

  it("suit la limite de six mois des portails", () => {
    expect(catchUp("2026-06-12", { type: "gate" })).toStrictEqual(["2026-07-01"]);
  });

  it("ne se répète pas une fois posé", () => {
    const existing = [{ unitId, dueOn: isoDate("2026-02-12"), done: false }];

    expect(catchUp("2026-02-20", { existing })).toStrictEqual([]);
  });

  it("n'invente pas de retard sur un contrat déjà suivi", () => {
    const existing = [{ unitId, dueOn: isoDate("2026-02-05"), done: false }];

    expect(catchUp("2026-03-20", { existing })).toStrictEqual([]);
  });

  it("tient compte d'une visite faite en avance sur son créneau", () => {
    const existing = [{ unitId, dueOn: isoDate("2026-03-12"), done: true }];

    expect(catchUp("2026-02-20", { existing })).toStrictEqual([]);
  });

  it("ignore les visites d'un contrat précédent et celles d'un autre appareil", () => {
    const existing = [
      { unitId, dueOn: isoDate("2025-12-20"), done: true },
      { unitId: "unit-2", dueOn: isoDate("2026-02-05"), done: true },
    ];

    expect(catchUp("2026-02-20", { existing })).toStrictEqual(["2026-02-12"]);
  });

  it("se tait hors de la période du contrat", () => {
    expect(catchUp("2025-12-01")).toStrictEqual([]);
    expect(
      catchUp("2026-06-01", { contract: makeContract({ endsOn: isoDate("2026-05-31") }) }),
    ).toStrictEqual([]);
    // Contrat fini avant la limite légale : rien n'est dû.
    expect(
      catchUp("2026-02-06", { contract: makeContract({ endsOn: isoDate("2026-02-10") }) }),
    ).toStrictEqual([]);
  });
});

/** Spec 014, R4 — la série repart de la dernière visite faite. */
describe("série ancrée sur la dernière visite", () => {
  const lastVisit = (day: string) => () => isoDate(day);

  it("pose la visite suivante un intervalle après la dernière faite", () => {
    const visits = scheduleVisitsByType(
      makeContract({ startsOn: isoDate("2023-03-01") }),
      isoDate("2026-06-15"),
      () => "elevator",
      lastVisit("2026-06-10"),
    );

    expect(daysOf(visits).slice(0, 2)).toStrictEqual(["2026-07-15", "2026-08-19"]);
  });

  it("ne propose rien avant le début d'un contrat à venir", () => {
    const visits = scheduleVisitsByType(
      makeContract({ startsOn: isoDate("2026-03-01") }),
      TODAY,
      () => "elevator",
      lastVisit("2025-12-10"),
    );

    expect(visits[0]?.dueOn).toBe("2026-03-25");
  });

  it("rattrape à la limite légale de la dernière visite, pas du contrat", () => {
    const contract = makeContract({ startsOn: isoDate("2023-03-01") });
    const on = isoDate("2026-06-15");

    expect(
      daysOf(catchUpVisits(contract, on, () => "elevator", [], lastVisit("2026-06-10"))),
    ).toStrictEqual([]);
    // Visitée il y a 38 jours : le créneau des 35 est passé, pas la limite des 42.
    expect(
      daysOf(catchUpVisits(contract, on, () => "elevator", [], lastVisit("2026-05-08"))),
    ).toStrictEqual(["2026-06-19"]);
  });
});

describe("realignVisits", () => {
  const pending = (id: string, dueOn: string, movable = true): PendingVisit => ({
    id,
    dueOn: isoDate(dueOn),
    done: false,
    movable,
  });
  const realign = (
    lastVisitOn: string | null,
    on: string,
    visits: readonly PendingVisit[],
    { contract = makeContract(), type = "elevator" as "elevator" | "gate" } = {},
  ) =>
    realignVisits(
      contract,
      type,
      lastVisitOn === null ? null : isoDate(lastVisitOn),
      isoDate(on),
      visits,
    ).map(({ id, dueOn }) => `${id} ${dueOn}`);

  it("avance les visites suivantes quand l'une est faite en avance", () => {
    // Faite le 20 janvier au lieu du 5 février : la limite légale passe au
    // 3 mars, et la visite du 12 mars arriverait trop tard.
    expect(
      realign("2026-01-20", "2026-01-20", [pending("b", "2026-03-12"), pending("c", "2026-04-16")]),
    ).toStrictEqual(["b 2026-02-24", "c 2026-03-31"]);
  });

  it("repousse les visites suivantes quand l'une est faite en retard", () => {
    expect(
      realign("2026-03-06", "2026-03-06", [pending("b", "2026-03-12"), pending("c", "2026-04-16")]),
    ).toStrictEqual(["b 2026-04-10", "c 2026-05-15"]);
  });

  it("ne bouge rien quand la série est déjà bonne", () => {
    expect(
      realign("2026-02-05", "2026-02-05", [pending("b", "2026-03-12"), pending("c", "2026-04-16")]),
    ).toStrictEqual([]);
  });

  it("laisse sa date à une visite planifiée et ne double pas son créneau", () => {
    expect(
      realign("2026-01-20", "2026-01-20", [
        pending("planifiée", "2026-03-12", false),
        pending("c", "2026-04-16"),
      ]),
    ).toStrictEqual([
      // Le 12 mars couvre le créneau du 24 février (16 jours) : la suivante
      // prend le 31 mars.
      "c 2026-03-31",
    ]);
  });

  it("donne la limite légale quand la visite saisie est ancienne", () => {
    // Visite du 1er janvier saisie le 7 février : créneau des 35 jours passé.
    expect(
      realign("2026-01-01", "2026-02-07", [pending("b", "2026-02-20"), pending("c", "2026-03-30")]),
    ).toStrictEqual(["b 2026-02-12", "c 2026-03-12"]);
  });

  it("tient la limite légale dans tous les cas de clôture du jour", () => {
    for (const on of ["2026-01-03", "2026-01-20", "2026-02-05", "2026-02-19", "2026-06-30"]) {
      const moved = realignVisits(makeContract(), "elevator", isoDate(on), isoDate(on), [
        pending("b", "2026-03-12"),
      ]);
      const next = moved[0]?.dueOn ?? "2026-03-12";
      const limit = computeDeadlines(
        {
          id: "unit-1",
          tenantId: "tenant-a",
          siteId: "site-1",
          reference: "Ascenseur A",
          equipmentType: "elevator",
          commissionedOn: null,
          lastStatutoryInspectionOn: null,
          lastVisitBeforeTakeoverOn: null,
          originRefs: [],
        },
        makeContract(),
        [{ id: "v", tenantId: "tenant-a", unitId: "unit-1", completedOn: isoDate(on) }],
        isoDate(on),
      )[0]?.dueOn;
      expect(limit !== undefined && next <= limit).toBe(true);
    }
  });

  it("suit la cadence des portails", () => {
    expect(
      realign("2026-05-01", "2026-05-01", [pending("b", "2026-11-19")], { type: "gate" }),
    ).toStrictEqual(["b 2026-10-09"]);
  });

  it("ne dépasse pas la fin du contrat : la visite en trop garde sa date", () => {
    const contract = makeContract({ endsOn: isoDate("2026-04-30") });

    expect(
      realign(
        "2026-03-06",
        "2026-03-06",
        [pending("b", "2026-03-12"), pending("c", "2026-04-16")],
        {
          contract,
        },
      ),
    ).toStrictEqual(["b 2026-04-10"]);
  });

  it("ne touche pas aux visites du contrat suivant", () => {
    const contract = makeContract({ endsOn: isoDate("2026-04-30") });

    expect(
      realign("2026-02-05", "2026-02-05", [pending("suivant", "2026-06-05")], { contract }),
    ).toStrictEqual([]);
  });

  it("se tait hors de la période du contrat", () => {
    expect(realign("2025-12-01", "2025-12-01", [pending("b", "2026-02-05")])).toStrictEqual([]);
  });
});
