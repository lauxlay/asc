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

/** Spec 020, R1 à R5 et R9 — secteurs, fiches d'équipe et technicien proposé. */

const PASSWORD = "mot-de-passe-initial-2027";

describe("équipe et secteurs", () => {
  let api: TestApp;
  let token: string;

  beforeEach(async () => {
    api = await createTestApp();
    token = await login(api);
  });

  afterEach(async () => {
    await api.close();
  });

  const call = async (
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: object,
    as = token,
  ) => {
    const response = await api.inject({
      method,
      url: `/api${url}`,
      headers: bearer(as),
      ...(payload === undefined ? {} : { payload }),
    });
    return {
      status: response.statusCode,
      body: response.body === "" ? null : response.json(),
      text: response.body,
    };
  };
  const createTechnician = async (name: string, extra: object = {}): Promise<string> => {
    const { body } = await call("POST", "/users", {
      name,
      email: `${name.toLowerCase().replaceAll(" ", ".")}@ascenseur.test`,
      role: "technician",
      password: PASSWORD,
    });
    if (Object.keys(extra).length > 0) {
      await call("PATCH", `/users/${body.id}`, extra);
    }
    return body.id;
  };
  const createSector = async (name: string, postalCodes: string[] = []): Promise<string> =>
    (await call("POST", "/sectors", { name, postalCodes })).body.id;
  const otherTenant = () =>
    api.jwt.signAsync({
      sub: "autre",
      tenantId: "tenant-b",
      email: "autre@ascenseur.test",
      role: TEST_USER.role,
    });

  describe("secteurs", () => {
    it("se créent, se corrigent et se suppriment", async () => {
      const created = await call("POST", "/sectors", {
        name: " Nord ",
        postalCodes: ["69006", "69004", "69004"],
      });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ name: "Nord", postalCodes: ["69004", "69006"] });

      const { body } = await call("PATCH", `/sectors/${created.body.id}`, { name: "Lyon nord" });
      expect(body).toMatchObject({ name: "Lyon nord", postalCodes: ["69004", "69006"] });
      expect((await call("DELETE", `/sectors/${created.body.id}`)).status).toBe(204);
      expect((await call("GET", "/sectors")).body.items).toStrictEqual([]);
    });

    it("refuse un nom ou un code postal déjà pris, et un code mal écrit", async () => {
      const north = await createSector("Nord", ["69004"]);
      expect((await call("POST", "/sectors", { name: "NORD" })).status).toBe(409);
      const taken = await call("POST", "/sectors", { name: "Sud", postalCodes: ["69004"] });
      expect(taken).toMatchObject({
        status: 409,
        body: { message: "Le code postal 69004 est déjà dans « Nord »" },
      });
      expect((await call("POST", "/sectors", { name: "Sud", postalCodes: ["69"] })).status).toBe(
        400,
      );
      // Se réenregistrer tel quel n'est pas un conflit avec soi-même.
      expect((await call("PATCH", `/sectors/${north}`, { postalCodes: ["69004"] })).status).toBe(
        200,
      );
    });

    it("refuse de supprimer le secteur d'une personne", async () => {
      const north = await createSector("Nord");
      const marc = await createTechnician("Marc Vidal", { sectorIds: [north] });
      const refused = await call("DELETE", `/sectors/${north}`);
      expect(refused.status).toBe(409);
      expect(refused.body.message).toContain("Marc Vidal");

      await call("PATCH", `/users/${marc}`, { sectorIds: [] });
      expect((await call("DELETE", `/sectors/${north}`)).status).toBe(204);
    });
  });

  describe("fiche d'une personne", () => {
    it("met un technicien sur le terrain, pas un comptable", async () => {
      await createTechnician("Marc Vidal");
      await call("POST", "/users", {
        name: "Anne Roy",
        email: "anne@ascenseur.test",
        role: "accountant",
        password: PASSWORD,
      });
      const { body } = await call("GET", "/planning");
      const names = body.rows.map((row: { user: { name: string } }) => row.user.name);
      expect(names).toContain("Marc Vidal");
      expect(names).not.toContain("Anne Roy");
    });

    it("se complète, et se range pour les prochains imports", async () => {
      const [b, a] = [await createSector("B"), await createSector("A")].sort().reverse();
      const marc = await createTechnician("Marc Vidal");
      const { body } = await call("PATCH", `/users/${marc}`, {
        phone: " 06 00 00 00 01 ",
        sectorIds: [b, a, b],
        workingDays: [5, 1, 5],
        startingPoint: " ",
        qualifications: [
          { name: "H1V", expiresOn: "2027-12-31" },
          { name: "B2V", expiresOn: null },
        ],
      });
      expect(body).toMatchObject({
        phone: "06 00 00 00 01",
        sectorIds: [a, b],
        workingDays: [1, 5],
        startingPoint: null,
        qualifications: [{ name: "B2V" }, { name: "H1V", expiresOn: "2027-12-31" }],
        hasAccount: true,
      });
      expect((await call("PATCH", `/users/${marc}`, { sectorIds: ["inconnu"] })).status).toBe(400);
      expect((await call("PATCH", `/users/${marc}`, { workingDays: [8] })).status).toBe(400);
    });
  });

  describe("technicien d'un immeuble", () => {
    const backlogSuggestion = async () =>
      (await call("GET", "/planning")).body.backlog[0].suggestedTechnicianName;

    it("propose l'habituel, sinon celui du secteur", async () => {
      const north = await createSector("Nord", ["69003"]);
      const marc = await createTechnician("Marc Vidal", { sectorIds: [north] });
      const lea = await createTechnician("Lea Brun");
      const siteId = await createSite(api, token);
      const unitId = await createUnit(api, token, siteId, "Ascenseur A");
      await call("POST", "/work-orders", { unitId, summary: "Bruit", priority: "normal" });

      expect(await backlogSuggestion()).toBe("Marc Vidal");
      const site = await call("PATCH", `/sites/${siteId}`, { usualTechnicianId: lea });
      expect(site.body.usualTechnicianId).toBe(lea);
      expect(await backlogSuggestion()).toBe("Lea Brun");

      await call("PATCH", `/users/${lea}`, { isFieldWorker: false });
      expect(await backlogSuggestion()).toBe("Marc Vidal");
      // Renommer l'immeuble reste possible, son technicien n'est pas effacé.
      expect((await call("PATCH", `/sites/${siteId}`, { name: "Autre" })).body).toMatchObject({
        usualTechnicianId: lea,
      });
      await call("PATCH", `/users/${marc}`, { active: false });
      expect(await backlogSuggestion()).toBeNull();
    });

    it("refuse une personne inconnue, ou qui ne va pas sur le terrain", async () => {
      const siteId = await createSite(api, token);
      const marc = await createTechnician("Marc Vidal", { isFieldWorker: false });
      for (const usualTechnicianId of ["inconnu", marc]) {
        expect((await call("PATCH", `/sites/${siteId}`, { usualTechnicianId })).status).toBe(400);
      }
    });
  });

  describe("planning", () => {
    it("ne confie rien à qui n'est pas sur le terrain, mais montre ce qu'il porte", async () => {
      const marc = await createTechnician("Marc Vidal", { workingDays: [1, 2] });
      const siteId = await createSite(api, token);
      const unitId = await createUnit(api, token, siteId, "Ascenseur A");
      const order = { unitId, summary: "Bruit", priority: "normal" };
      const first = (await call("POST", "/work-orders", order)).body.id;
      const second = (await call("POST", "/work-orders", order)).body.id;
      const assignment = { assignee: marc, scheduledOn: "2027-03-16" };
      // Un jour non travaillé n'interdit rien (R5.3).
      const sunday = { ...assignment, scheduledOn: "2027-03-21" };
      expect((await call("PATCH", `/work-orders/${first}/assignment`, sunday)).status).toBe(200);

      await call("PATCH", `/users/${marc}`, { isFieldWorker: false });
      const refused = await call("PATCH", `/work-orders/${second}/assignment`, assignment);
      expect(refused.status).toBe(400);
      expect(refused.body.message).toContain("n'intervient pas sur le terrain");

      const rowOf = async (week: string) =>
        (await call("GET", `/planning?week=${week}`)).body.rows.find(
          (row: { user: { id: string } }) => row.user.id === marc,
        );
      expect(await rowOf("2027-03-15")).toMatchObject({
        isFieldWorker: false,
        workingDays: [1, 2],
      });
      expect(await rowOf("2027-03-22")).toBeUndefined();
    });

    it("ne montre ni téléphone ni habilitation (R10.2)", async () => {
      await createTechnician("Marc Vidal", {
        phone: "0600000001",
        qualifications: [{ name: "H1V", expiresOn: null }],
      });
      const { text } = await call("GET", "/planning");
      expect(text).toContain("Marc Vidal");
      expect(text).not.toContain("0600000001");
      expect(text).not.toContain("H1V");
    });
  });

  it("ne lit ni n'écrit chez un autre tenant (R9)", async () => {
    const north = await createSector("Nord", ["69004"]);
    const marc = await createTechnician("Marc Vidal");
    const other = await otherTenant();

    expect((await call("GET", "/sectors", undefined, other)).body.items).toStrictEqual([]);
    expect((await call("PATCH", `/sectors/${north}`, { name: "Pris" }, other)).status).toBe(404);
    expect((await call("DELETE", `/sectors/${north}`, undefined, other)).status).toBe(404);
    expect(
      (
        await call(
          "POST",
          `/users/${marc}/account`,
          { email: "x@y.test", password: PASSWORD },
          other,
        )
      ).status,
    ).toBe(404);
    // Le même code postal reste libre ailleurs.
    const theirs = await call("POST", "/sectors", { name: "Nord", postalCodes: ["69004"] }, other);
    expect(theirs.status).toBe(201);
    expect((await call("PATCH", `/users/${marc}`, { sectorIds: [theirs.body.id] })).status).toBe(
      400,
    );
  });
});
