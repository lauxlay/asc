import { addDays, isoDate } from "@asc/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  bearer,
  createSite,
  createTestApp,
  createUnit,
  login,
  TEST_USER,
  type TestApp,
} from "../../testing/create-test-app.js";

/** Spec 014 — une visite faite remet la conformité à jour. */

const daysFromToday = (offset: number): string =>
  addDays(isoDate(new Date().toISOString().slice(0, 10)), offset);

interface VisitRow {
  readonly id: string;
  readonly status: string;
  readonly dueOn: string;
  readonly completedOn: string | null;
}

describe("visite faite et conformité", () => {
  let api: TestApp;
  let token: string;
  let siteId: string;
  let unitId: string;

  beforeEach(async () => {
    api = await createTestApp();
    token = await login(api);
    siteId = await createSite(api, token);
    unitId = await createUnit(api, token, siteId, "Ascenseur A");
  });

  afterEach(async () => {
    await api.close();
  });

  const send = (method: "GET" | "PATCH" | "POST", url: string, payload?: object, as = token) =>
    api.inject({
      method,
      url: `/api${url}`,
      headers: bearer(as),
      ...(payload === undefined ? {} : { payload }),
    });

  const cover = async (startedDaysAgo: number, overrides: object = {}): Promise<string> =>
    (
      await send("POST", "/contracts", {
        reference: "CT-1",
        type: "minimal",
        unitIds: [unitId],
        startsOn: daysFromToday(-startedDaysAgo),
        ...overrides,
      })
    ).json<{ id: string }>().id;

  /** Visites encore ouvertes, de la plus proche à la plus lointaine. */
  const openVisits = async (): Promise<VisitRow[]> =>
    (await send("GET", "/work-orders?type=visit&open=true"))
      .json<{ items: VisitRow[] }>()
      .items.sort((left, right) => left.dueOn.localeCompare(right.dueOn));

  const complianceRow = async () => {
    const [row] = (await send("GET", "/compliance")).json<{
      items: { status: string; lastVisitOn: string | null; visit: { dueOn: string } | null }[];
    }>().items;
    return row;
  };

  const close = async (id: string, completedOn?: string) => {
    await send("PATCH", `/work-orders/${id}`, { status: "in_progress" });
    return send("PATCH", `/work-orders/${id}`, {
      status: "done",
      ...(completedOn === undefined ? {} : { completedOn }),
    });
  };

  const firstVisit = async (): Promise<VisitRow> => {
    const [visit] = await openVisits();
    if (visit === undefined) {
      throw new Error("aucune visite ouverte");
    }
    return visit;
  };

  describe("clôture", () => {
    it("fait repasser à jour un appareil en retard", async () => {
      await cover(50);
      expect((await complianceRow())?.status).toBe("overdue");

      const closed = await close((await firstVisit()).id);

      expect(closed.json<VisitRow>().completedOn).toBe(daysFromToday(0));
      expect(await complianceRow()).toMatchObject({
        status: "ok",
        lastVisitOn: daysFromToday(0),
        visit: { dueOn: daysFromToday(42) },
      });
    });

    it("repart de la date réelle, pas du jour de saisie", async () => {
      await cover(50);

      await close((await firstVisit()).id, daysFromToday(-3));

      expect((await complianceRow())?.visit?.dueOn).toBe(daysFromToday(39));
    });

    it("donne la même échéance sur la fiche du contrat", async () => {
      const contractId = await cover(50);
      await close((await firstVisit()).id);

      const [deadline] = (await send("GET", `/contracts/${contractId}/deadlines`)).json<{
        items: { dueOn: string }[];
      }>().items;

      expect(deadline?.dueOn).toBe((await complianceRow())?.visit?.dueOn);
    });

    it("refuse une date future sans clôturer", async () => {
      await cover(50);
      const { id } = await firstVisit();

      expect((await close(id, daysFromToday(1))).statusCode).toBe(422);
      expect((await send("GET", `/work-orders/${id}`)).json<VisitRow>()).toMatchObject({
        status: "in_progress",
        completedOn: null,
      });
    });

    it("refuse de dater une visite encore ouverte", async () => {
      await cover(50);
      const { id } = await firstVisit();

      const response = await send("PATCH", `/work-orders/${id}`, {
        completedOn: daysFromToday(0),
      });

      expect(response.statusCode).toBe(422);
    });

    it("corrige la date d'une visite clôturée, et l'échéance suit", async () => {
      await cover(50);
      const { id } = await firstVisit();
      await close(id);

      const response = await send("PATCH", `/work-orders/${id}`, {
        completedOn: daysFromToday(-10),
      });

      expect(response.statusCode).toBe(200);
      expect((await complianceRow())?.visit?.dueOn).toBe(daysFromToday(32));
      expect((await firstVisit()).dueOn).toBe(daysFromToday(25));
    });
  });

  describe("dépannage", () => {
    it("ne compte jamais comme une visite", async () => {
      await cover(50);
      const breakdown = (
        await send("POST", "/work-orders", { unitId, summary: "Porte bloquée" })
      ).json<{ id: string }>();

      const closed = await close(breakdown.id);

      expect(closed.json<VisitRow>()).toMatchObject({ status: "done", completedOn: null });
      expect(await complianceRow()).toMatchObject({ status: "overdue", lastVisitOn: null });
    });

    it("refuse une date de visite", async () => {
      const breakdown = (
        await send("POST", "/work-orders", { unitId, summary: "Porte bloquée" })
      ).json<{ id: string }>();

      expect((await close(breakdown.id, daysFromToday(0))).statusCode).toBe(422);
    });
  });

  describe("planning recalé", () => {
    it("propose la visite suivante cinq semaines après, jamais après la limite", async () => {
      await cover(0);
      const before = await openVisits();

      // Faite dès aujourd'hui, 35 jours avant son créneau.
      await close(before[0]?.id ?? "");

      const after = await openVisits();
      expect(after).toHaveLength(before.length - 1);
      expect(after.map((visit) => visit.dueOn).slice(0, 2)).toStrictEqual([
        daysFromToday(35),
        daysFromToday(70),
      ]);
      const limit = (await complianceRow())?.visit?.dueOn ?? "";
      expect((after[0]?.dueOn ?? "") <= limit).toBe(true);
    });

    it("laisse leur date aux visites planifiées", async () => {
      await cover(50);
      const [first, second] = await openVisits();
      await send("PATCH", `/work-orders/${second?.id}/assignment`, {
        assignee: TEST_USER.id,
        scheduledOn: daysFromToday(5),
      });

      await close(first?.id ?? "");

      const kept = (await openVisits()).find((visit) => visit.id === second?.id);
      expect(kept).toMatchObject({ status: "assigned", dueOn: second?.dueOn });
    });

    it("ne crée aucun doublon quand on regénère ensuite", async () => {
      const contractId = await cover(50);
      await close((await firstVisit()).id);
      const before = await openVisits();

      await send("POST", `/contracts/${contractId}/visits`);

      const after = await openVisits();
      expect(after.slice(0, before.length)).toStrictEqual(before);
      // Aucun créneau serré : cinq semaines entre deux visites, partout.
      for (const [index, visit] of after.slice(1).entries()) {
        expect(visit.dueOn).toBe(addDays(isoDate(after[index]?.dueOn ?? ""), 35));
      }
    });
  });

  describe("parc repris", () => {
    const takeOver = (lastVisitBeforeTakeoverOn: string | null) =>
      send("PATCH", `/units/${unitId}`, { lastVisitBeforeTakeoverOn });

    it("n'est pas en retard quand sa dernière visite est connue", async () => {
      await takeOver(daysFromToday(-12));
      await cover(400);

      expect(await complianceRow()).toMatchObject({
        status: "ok",
        lastVisitOn: daysFromToday(-12),
        visit: { dueOn: daysFromToday(30) },
      });
      // Une seule première visite, à cinq semaines, sans rattrapage.
      expect((await firstVisit()).dueOn).toBe(daysFromToday(23));
    });

    it("recale les visites quand la date arrive après le contrat", async () => {
      await cover(400);
      const before = await openVisits();
      expect(before[0]?.dueOn).toBe(daysFromToday(-358));

      await takeOver(daysFromToday(-12));

      const after = await openVisits();
      expect(after).toHaveLength(before.length);
      expect(after[0]?.dueOn).toBe(daysFromToday(23));
      expect((await complianceRow())?.status).toBe("ok");
    });

    it("propose la limite légale quand le créneau est déjà passé", async () => {
      await takeOver(daysFromToday(-38));
      await cover(400);

      expect((await firstVisit()).dueOn).toBe(daysFromToday(4));
      expect((await complianceRow())?.visit?.dueOn).toBe(daysFromToday(4));
    });

    it("refuse une date future, à la création comme à la modification", async () => {
      const created = await send("POST", "/units", {
        siteId,
        reference: "Ascenseur B",
        lastVisitBeforeTakeoverOn: daysFromToday(1),
      });

      expect(created.statusCode).toBe(422);
      expect((await takeOver(daysFromToday(1))).statusCode).toBe(422);
    });

    it("s'importe par CSV, sans faux retard une fois le contrat saisi", async () => {
      const csv = [
        "Immeuble;Adresse;CP;Ville;Repère;Dernière visite",
        `Le Parc;1 rue du Parc;69001;Lyon;Ascenseur P;${daysFromToday(-12)}`,
      ].join("\n");
      const analysis = (await send("POST", "/parc-import/analyze", { csv })).json<{
        mapping: object;
        preview: { lastVisitBeforeTakeoverOn: string }[];
      }>();
      expect(analysis.preview[0]?.lastVisitBeforeTakeoverOn).toBe(daysFromToday(-12));

      await send("POST", "/parc-import", { csv, mapping: analysis.mapping });
      const imported = (await send("GET", "/units"))
        .json<{ items: { id: string; reference: string }[] }>()
        .items.find((unit) => unit.reference === "Ascenseur P");
      await cover(400, { unitIds: [imported?.id] });

      const row = (await send("GET", "/compliance"))
        .json<{ items: { unitId: string; status: string }[] }>()
        .items.find((item) => item.unitId === imported?.id);
      expect(row?.status).toBe("ok");
    });
  });

  it("ne laisse pas un autre tenant dater une visite", async () => {
    await cover(50);
    const { id } = await firstVisit();
    const intruder = await api.jwt.signAsync({
      sub: "autre-utilisateur",
      tenantId: "tenant-b",
      email: "autre@ascenseur.test",
      role: TEST_USER.role,
    });

    const response = await send(
      "PATCH",
      `/work-orders/${id}`,
      { status: "done", completedOn: daysFromToday(0) },
      intruder,
    );

    expect(response.statusCode).toBe(404);
  });
});
