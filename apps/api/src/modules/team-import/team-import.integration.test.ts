import { readFile } from "node:fs/promises";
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

/** Spec 020, R2 et R6 à R9 — import de l'équipe, par le vrai parcours HTTP. */

const PASSWORD = "mot-de-passe-initial-2027";
const FILE = [
  "Matricule;Nom;Prénom;E-mail;Téléphone;Secteur;Jours travaillés;Habilitation;Date de fin",
  "T-01;Vidal;Marc;marc@exemple.test;0600000001;Nord;lun-ven;H1V;31/12/2027",
  "T-02;Brun;Léa;;0600000002;Sud;lun-jeu;B2V;",
].join("\n");

interface Member {
  readonly id: string;
  readonly name: string;
  readonly phone: string | null;
  readonly sectorIds: readonly string[];
}

describe("import de l'équipe", () => {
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
    method: "GET" | "POST" | "PATCH",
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
    return { status: response.statusCode, body: response.json(), text: response.body };
  };
  const importTeam = async (csv: string, differenceChoices: object = {}, as = token) => {
    const analysis = await call("POST", "/team-import/analyze", { csv, differenceChoices }, as);
    return call(
      "POST",
      "/team-import",
      { csv, fileName: "equipe.csv", mapping: analysis.body.mapping, differenceChoices },
      as,
    );
  };
  const members = async (): Promise<Member[]> => (await call("GET", "/users")).body.items;
  const memberNamed = async (name: string): Promise<Member> => {
    const found = (await members()).find((member) => member.name === name);
    if (found === undefined) {
      throw new Error(`${name} absent`);
    }
    return found;
  };
  const lastRunId = async (): Promise<string> =>
    (await call("GET", "/import-runs")).body.items[0].id;
  const signIn = (email: string) =>
    api.inject({ method: "POST", url: "/api/auth/login", payload: { email, password: PASSWORD } });

  it("analyse sans rien écrire", async () => {
    const { body } = await call("POST", "/team-import/analyze", { csv: FILE });
    expect(body).toMatchObject({
      createdMemberCount: 2,
      reusedMemberCount: 0,
      createdSectorCount: 2,
      issues: [],
      preview: [
        {
          name: "Marc Vidal",
          sectorNames: ["Nord"],
          workingDays: "lundi au vendredi",
          qualificationNames: ["H1V"],
        },
        { name: "Léa Brun" },
      ],
    });
    expect(await members()).toHaveLength(1);
    expect((await call("GET", "/sectors")).body.items).toStrictEqual([]);
  });

  it("crée l'équipe et ses secteurs, sans compte", async () => {
    const { status, body } = await importTeam(FILE);
    expect(status).toBe(201);
    expect(body).toMatchObject({ createdMemberCount: 2, createdSectorCount: 2 });

    const sectors = (await call("GET", "/sectors")).body.items;
    expect(sectors).toMatchObject([{ name: "Nord" }, { name: "Sud" }]);
    expect(await memberNamed("Marc Vidal")).toMatchObject({
      role: "technician",
      active: true,
      isFieldWorker: true,
      hasAccount: false,
      email: "marc@exemple.test",
      sectorIds: [sectors[0].id],
      workingDays: [1, 2, 3, 4, 5],
      qualifications: [{ name: "H1V", expiresOn: "2027-12-31" }],
      originRefs: ["T-01"],
    });
    // Sans compte, la personne a quand même sa ligne au planning.
    expect((await call("GET", "/planning")).text).toContain("Léa Brun");
  });

  it("refuse la connexion tant que le compte n'est pas ouvert, sans dire pourquoi", async () => {
    await importTeam(FILE);
    const refused = await signIn("marc@exemple.test");
    expect(refused.statusCode).toBe(401);
    expect(refused.json().message).toBe("Identifiants invalides");

    const { id } = await memberNamed("Marc Vidal");
    const account = { email: "marc@exemple.test", password: PASSWORD };
    const opened = await call("POST", `/users/${id}/account`, account);
    expect(opened).toMatchObject({ status: 201, body: { hasAccount: true } });
    expect(opened.text).not.toContain("passwordHash");
    expect((await signIn("marc@exemple.test")).statusCode).toBe(200);
    // Ouvrir deux fois changerait un mot de passe sans le dire.
    expect((await call("POST", `/users/${id}/account`, account)).status).toBe(409);
  });

  it("refuse un e-mail déjà pris et un mot de passe trop court", async () => {
    await importTeam(FILE);
    const { id } = await memberNamed("Léa Brun");
    const open = (account: object) => call("POST", `/users/${id}/account`, account);
    expect((await open({ email: "MARC@exemple.test", password: PASSWORD })).status).toBe(409);
    expect((await open({ email: TEST_USER.email, password: PASSWORD })).status).toBe(409);
    expect((await open({ email: "lea@exemple.test", password: "court" })).status).toBe(400);
  });

  it("n'écrit rien si une ligne est fautive", async () => {
    const { status, body } = await importTeam(`${FILE}\n;Roy;Paul;;;;temps plein;;`);
    expect(status).toBe(422);
    expect(body.issues).toHaveLength(1);
    expect(await members()).toHaveLength(1);
  });

  it("met à jour au réimport, pose une question en cas de conflit", async () => {
    await importTeam(FILE);
    const before = await members();

    const newer = FILE.replace("0600000001", "0600000009");
    expect((await importTeam(newer)).body).toMatchObject({
      createdMemberCount: 0,
      updatedRecordCount: 1,
      createdSectorCount: 0,
    });
    const marc = await memberNamed("Marc Vidal");
    expect(marc.phone).toBe("0600000009");
    expect(await members()).toHaveLength(before.length);

    await call("PATCH", `/users/${marc.id}`, { phone: "0611111111" });
    const conflicting = FILE.replace("0600000001", "0622222222");
    expect((await importTeam(conflicting)).status).toBe(422);
    const { body } = await call("POST", "/team-import/analyze", { csv: conflicting });
    const [question] = body.comparison.questions;
    expect(question).toMatchObject({ field: "memberPhone", ours: "0611111111" });
    expect((await importTeam(conflicting, { [question.key]: "file" })).status).toBe(201);
    expect((await memberNamed("Marc Vidal")).phone).toBe("0622222222");
  });

  it("garde le mot de passe d'un compte mis à jour, puis annulé", async () => {
    await importTeam(FILE);
    const { id } = await memberNamed("Marc Vidal");
    await call("POST", `/users/${id}/account`, { email: "marc@exemple.test", password: PASSWORD });

    await importTeam(FILE.replace("0600000001", "0600000009"));
    expect((await signIn("marc@exemple.test")).statusCode).toBe(200);
    expect((await call("POST", `/import-runs/${await lastRunId()}/cancel`)).status).toBe(200);
    expect((await memberNamed("Marc Vidal")).phone).toBe("0600000001");
    expect((await signIn("marc@exemple.test")).statusCode).toBe(200);
  });

  it("s'annule tant que personne n'a servi", async () => {
    await importTeam(FILE);
    const runId = await lastRunId();
    expect((await call("GET", "/import-runs")).body.items[0]).toMatchObject({
      kind: "team",
      counts: { members: 2, sectors: 2 },
    });
    expect((await call("POST", `/import-runs/${runId}/cancel`)).status).toBe(200);
    expect(await members()).toHaveLength(1);
    expect((await call("GET", "/sectors")).body.items).toStrictEqual([]);
  });

  it("ne s'annule plus quand un OT est confié ou un immeuble attribué", async () => {
    await importTeam(FILE);
    const runId = await lastRunId();
    const marc = await memberNamed("Marc Vidal");
    const siteId = await createSite(api, token);
    const unitId = await createUnit(api, token, siteId, "Ascenseur A");
    await call("PATCH", `/sites/${siteId}`, { usualTechnicianId: marc.id });
    const order = await call("POST", "/work-orders", {
      unitId,
      summary: "Bruit",
      priority: "normal",
    });
    await call("PATCH", `/work-orders/${order.body.id}/assignment`, {
      assignee: marc.id,
      scheduledOn: "2027-03-16",
    });

    const { body } = await call("GET", `/import-runs/${runId}/cancellation`);
    expect(body).toMatchObject({ canCancel: false, blockerCount: 2 });
    expect((await call("POST", `/import-runs/${runId}/cancel`)).status).toBe(409);
  });

  it("n'écrit que chez l'appelant (R9)", async () => {
    await importTeam(FILE);
    const other = await api.jwt.signAsync({
      sub: "autre",
      tenantId: "tenant-b",
      email: "autre@ascenseur.test",
      role: TEST_USER.role,
    });
    expect((await importTeam(FILE, {}, other)).body).toMatchObject({
      createdMemberCount: 2,
      reusedMemberCount: 0,
    });
    expect(await members()).toHaveLength(3);
  });

  it("lit les fichiers d'exemple : l'équipe, puis le parc et ses techniciens", async () => {
    const example = (name: string) =>
      readFile(new URL(`../../../../../docs/exemples/${name}`, import.meta.url), "utf8");
    expect((await importTeam(await example("reprise-equipe.csv"))).body).toMatchObject({
      createdMemberCount: 4,
      createdSectorCount: 2,
    });
    const { body } = await call("POST", "/parc-import/analyze", {
      csv: await example("reprise-parc.csv"),
    });
    expect(body.mapping.usualTechnician).not.toBeNull();
    expect(JSON.stringify(body.notices)).not.toContain("echnicien");
  });

  describe("technicien habituel dans le fichier du parc (R7)", () => {
    const PARC = [
      "Immeuble;Adresse;CP;Ville;Repère;Technicien habituel",
      "Les Tilleuls;12 rue des Lilas;69003;Lyon;A;VIDAL Marc",
    ].join("\n");
    const importParc = async () => {
      const analysis = await call("POST", "/parc-import/analyze", { csv: PARC });
      const { status } = await call("POST", "/parc-import", {
        csv: PARC,
        fileName: "parc.csv",
        mapping: analysis.body.mapping,
      });
      return { analysis: analysis.body, status };
    };
    const siteTechnician = async () =>
      (await call("GET", "/sites")).body.items[0].usualTechnicianId;

    it("se complète en redéposant le parc après l'équipe, et s'annule", async () => {
      const first = await importParc();
      expect(first.status).toBe(201);
      expect(first.analysis.notices[0].message).toContain("importez l'équipe");
      expect(await siteTechnician()).toBeNull();

      await importTeam(FILE);
      const second = await importParc();
      expect(second.analysis.comparison.updates).toMatchObject([
        { field: "usualTechnician", written: "Marc Vidal" },
      ]);
      expect(await siteTechnician()).toBe((await memberNamed("Marc Vidal")).id);

      await call("POST", `/import-runs/${await lastRunId()}/cancel`);
      expect(await siteTechnician()).toBeNull();
    });
  });
});
