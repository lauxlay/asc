import { readFile } from "node:fs/promises";
import { addDays, addYears, isoDate } from "@asc/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  bearer,
  createSite,
  createTestApp,
  login,
  TEST_USER,
  type TestApp,
} from "../../testing/create-test-app.js";

/** Spec 016 — reprise des contrats, après le parc. */

const TODAY = isoDate(new Date().toISOString().slice(0, 10));
const LAST_VISIT = addDays(TODAY, -20);

const PARC = [
  "Réf immeuble;Immeuble;Adresse;CP;Ville;Repère;Code appareil;Dernière visite",
  `IM-1;Résidence du Lac;1 quai des Cygnes;74000;Annecy;Ascenseur A;AP-1;${LAST_VISIT}`,
  `IM-1;Résidence du Lac;1 quai des Cygnes;74000;Annecy;Ascenseur B;AP-2;${LAST_VISIT}`,
  "IM-2;Le Parc;2 rue du Parc;74000;Annecy;Ascenseur A;AP-3;",
].join("\n");

const HEADER = "N° contrat;Début;Fin;Type de contrat;Code appareil;Réf immeuble";

interface Contract {
  readonly id: string;
  readonly reference: string;
  readonly startsOn: string;
  readonly endsOn: string | null;
  readonly unitIds: readonly string[];
}

interface WorkOrder {
  readonly reference: string;
  readonly unitId: string;
  readonly type: string;
  readonly dueOn: string;
  readonly scheduledOn: string | null;
}

interface Analysis {
  readonly mapping: unknown;
  readonly issues: readonly { readonly message: string }[];
  readonly notices: readonly { readonly message: string }[];
}

describe("reprise des contrats", () => {
  let api: TestApp;
  let token: string;

  beforeEach(async () => {
    api = await createTestApp();
    token = await login(api);
  });

  afterEach(async () => {
    await api.close();
  });

  const post = (url: string, payload: Record<string, unknown>, as = token) =>
    api.inject({ method: "POST", url: `/api/${url}`, headers: bearer(as), payload });

  const get = async <Body>(url: string, as = token): Promise<Body> =>
    (await api.inject({ method: "GET", url: `/api/${url}`, headers: bearer(as) })).json<Body>();

  const list = async <Item>(collection: string, as = token): Promise<readonly Item[]> =>
    (await get<{ items: Item[] }>(collection, as)).items;

  const analyze = async (url: string, csv: string, answers = {}, as = token): Promise<Analysis> =>
    (await post(`${url}/analyze`, { csv, ...answers }, as)).json<Analysis>();

  /** Analyse puis confirme, comme l'écran. */
  const importCsv = async (url: string, csv: string, answers = {}, as = token) => {
    const { mapping } = await analyze(url, csv, answers, as);
    return post(url, { csv, mapping, ...answers }, as);
  };

  const importContracts = (rows: readonly string[], answers = {}, as = token) =>
    importCsv("contract-import", [HEADER, ...rows].join("\n"), answers, as);

  const unitIdsByRef = async (): Promise<Record<string, string>> =>
    Object.fromEntries(
      (await list<{ id: string; originRefs: string[] }>("units")).map((unit) => [
        unit.originRefs[0],
        unit.id,
      ]),
    );

  const visitDates = async (unitId: string | undefined): Promise<readonly string[]> =>
    (await list<WorkOrder>("work-orders"))
      .filter((workOrder) => workOrder.unitId === unitId)
      .map((workOrder) => workOrder.dueOn)
      .sort();

  it("exige une session", async () => {
    const response = await api.inject({
      method: "POST",
      url: "/api/contract-import/analyze",
      payload: { csv: HEADER },
    });

    expect(response.statusCode).toBe(401);
  });

  describe("après le parc", () => {
    beforeEach(async () => {
      await importCsv("parc-import", PARC);
    });

    it("analyse sans rien écrire", async () => {
      const analysis = await analyze("contract-import", `${HEADER}\nCT-1;01/03/2015;;Étendu;;IM-1`);

      expect(analysis).toMatchObject({
        createdContractCount: 1,
        coveredUnitCount: 2,
        issues: [],
        preview: [{ reference: "CT-1", type: "extended", startsOn: "2015-03-01", unitCount: 2 }],
      });
      expect(analysis.notices.map((notice) => notice.message)).toStrictEqual([
        "1 appareil(s) du parc resteront sans contrat, donc sans échéance de visite : Ascenseur A (Le Parc)",
      ]);
      expect(await list("contracts")).toStrictEqual([]);
      expect(await list("work-orders")).toStrictEqual([]);
    });

    it("garde numéro et date, et ne crée que les visites à venir", async () => {
      const response = await importContracts(["2015/0042;01/03/2015;;Étendu;;IM-1"]);

      expect(response.statusCode).toBe(201);
      const units = await unitIdsByRef();
      const contracts = await list<Contract>("contracts");
      expect(contracts).toHaveLength(1);
      expect(contracts[0]).toMatchObject({
        reference: "2015/0042",
        startsOn: "2015-03-01",
        endsOn: null,
        unitIds: [units["AP-1"], units["AP-2"]],
      });

      const dates = await visitDates(units["AP-1"]);
      expect(dates[0]).toBe(addDays(LAST_VISIT, 35));
      expect(dates.every((day) => day >= TODAY)).toBe(true);
      expect(response.json()).toStrictEqual({
        createdContractCount: 1,
        keptContractCount: 0,
        updatedRecordCount: 0,
        createdVisitCount: dates.length * 2,
      });

      // Aucun faux retard malgré un contrat de 2015.
      const compliance = await get<{ summary: { overdue: number } }>("compliance");
      expect(compliance.summary.overdue).toBe(0);
    });

    it("crée exactement les visites de la même saisie à la main", async () => {
      await importContracts([
        "CT-1;01/03/2015;;Étendu;;IM-1",
        `CT-2;${addDays(TODAY, -100)};;Minimal;AP-3;`,
      ]);
      const units = await unitIdsByRef();
      const references = (await list<WorkOrder>("work-orders")).map((item) => item.reference);
      expect(new Set(references).size).toBe(references.length);

      const byHand = await createTestApp();
      try {
        const handToken = await login(byHand);
        const call = (url: string, payload: Record<string, unknown>) =>
          byHand.inject({
            method: "POST",
            url: `/api/${url}`,
            headers: bearer(handToken),
            payload,
          });
        const siteId = await createSite(byHand, handToken);
        for (const [ref, startsOn, lastVisit] of [
          ["AP-1", "2015-03-01", LAST_VISIT],
          ["AP-3", addDays(TODAY, -100), null],
        ] as const) {
          const unitId = (
            await call("units", { siteId, reference: ref, lastVisitBeforeTakeoverOn: lastVisit })
          ).json<{ id: string }>().id;
          await call("contracts", {
            reference: `C-${ref}`,
            type: "minimal",
            startsOn,
            unitIds: [unitId],
          });
          const response = await byHand.inject({
            method: "GET",
            url: "/api/work-orders",
            headers: bearer(handToken),
          });
          const expected = response
            .json<{ items: WorkOrder[] }>()
            .items.filter((workOrder) => workOrder.unitId === unitId)
            .map((workOrder) => workOrder.dueOn)
            .sort();

          expect(expected.length).toBeGreaterThan(0);
          expect(await visitDates(units[ref])).toStrictEqual(expected);
        }
      } finally {
        await byHand.close();
      }
    });

    it("attend les réponses, puis applique la reconduction", async () => {
      const rows = ["CT-1;01/03/2015;28/02/2016;;AP-1;"];

      expect((await importContracts(rows)).statusCode).toBe(422);
      expect((await importContracts(rows, { defaultContractType: "minimal" })).statusCode).toBe(
        422,
      );
      expect(await list("contracts")).toStrictEqual([]);

      const response = await importContracts(rows, {
        defaultContractType: "minimal",
        pastEndMeaning: "renewed",
      });

      expect(response.statusCode).toBe(201);
      expect((await list<Contract>("contracts"))[0]?.endsOn).toBeNull();
      expect(await list("work-orders")).not.toStrictEqual([]);
    });

    it("garde un contrat terminé sans lui créer de visite", async () => {
      const response = await importContracts(["CT-1;01/03/2015;15/10/2015;Minimal;AP-1;"], {
        pastEndMeaning: "ended",
      });

      expect(response.json()).toMatchObject({ createdContractCount: 1, createdVisitCount: 0 });
      expect((await list<Contract>("contracts"))[0]?.endsOn).toBe("2015-10-15");
    });

    it("redéposer le même fichier ne change rien", async () => {
      const rows = ["CT-1;01/03/2015;;Étendu;;IM-1"];
      await importContracts(rows);
      const before = [await list("contracts"), await list("work-orders")];

      const response = await importContracts(rows);

      expect(response.json()).toStrictEqual({
        createdContractCount: 0,
        keptContractCount: 1,
        updatedRecordCount: 0,
        createdVisitCount: 0,
      });
      expect([await list("contracts"), await list("work-orders")]).toStrictEqual(before);
    });

    it("n'écrit rien si une seule ligne est fausse", async () => {
      const response = await importContracts([
        "CT-1;01/03/2015;;Étendu;AP-1;",
        "CT-2;01/03/2015;;Étendu;AP-99;",
      ]);

      expect(response.statusCode).toBe(422);
      expect(response.json<Analysis>().issues).toHaveLength(1);
      expect(await list("contracts")).toStrictEqual([]);
      expect(await list("work-orders")).toStrictEqual([]);
    });

    it("la recherche trouve le numéro d'origine", async () => {
      await importContracts(["2015/0042;01/03/2015;;Étendu;AP-1;"]);

      const found = await get<{ items: { kind: string }[] }>("search?q=2015%2F0042");

      expect(found.items.map((item) => item.kind)).toStrictEqual(["contract"]);
    });

    it("ne voit ni les appareils ni les contrats d'un autre tenant", async () => {
      await importContracts(["CT-1;01/03/2015;;Étendu;AP-1;"]);
      const other = await api.jwt.signAsync({
        sub: "autre-utilisateur",
        tenantId: "tenant-b",
        email: "autre@ascenseur.test",
        role: TEST_USER.role,
      });

      const foreignUnit = await importContracts(["CT-9;01/03/2015;;Étendu;AP-1;"], {}, other);
      expect(foreignUnit.json<Analysis>().issues[0]?.message).toContain("introuvable");

      // Le même numéro chez un autre n'est pas « déjà enregistré ».
      const sameNumber = await importContracts(["CT-1;01/03/2015;;Étendu;;"], {}, other);
      expect(sameNumber.json()).toMatchObject({ createdContractCount: 1, keptContractCount: 0 });
      expect(await list("contracts", other)).toHaveLength(1);
      expect(await list("contracts")).toHaveLength(1);
    });
  });

  it("les trois fichiers d'exemple s'enchaînent", async () => {
    const example = (name: string) =>
      readFile(new URL(`../../../../../docs/exemples/${name}`, import.meta.url), "utf8");
    await importCsv("customer-import", await example("reprise-clients.csv"), {
      decisions: { "ref:cl-119": { kind: "create" } },
    });
    await importCsv("parc-import", await example("reprise-parc.csv"));
    const contracts = await example("reprise-contrats.csv");

    expect((await analyze("contract-import", contracts)).issues).toHaveLength(2);
    const response = await importCsv("contract-import", contracts, {
      defaultContractType: "minimal",
      pastEndMeaning: "renewed",
    });

    expect(response.json()).toMatchObject({ createdContractCount: 4, keptContractCount: 0 });
    const saved = await list<Contract>("contracts");
    expect(saved.map((contract) => contract.unitIds.length)).toStrictEqual([3, 1, 1, 1]);
    expect(saved[0]?.endsOn).toBeNull();
  });

  it("accepte un contrat qui commence plus tard", async () => {
    await importCsv("parc-import", PARC);
    const startsOn = addDays(TODAY, 30);

    const response = await importContracts([
      `CT-1;${startsOn};${addDays(addYears(startsOn, 1), -1)};Minimal;AP-3;`,
    ]);

    expect(response.statusCode).toBe(201);
    const units = await unitIdsByRef();
    expect((await visitDates(units["AP-3"])).every((day) => day > startsOn)).toBe(true);
  });
});
