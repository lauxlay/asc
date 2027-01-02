import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  bearer,
  createSite,
  createTestApp,
  login,
  TEST_USER,
  type TestApp,
} from "../../testing/create-test-app.js";

/** Spec 017 — journal des imports et annulation, par l'API. */

interface Run {
  readonly id: string;
  readonly kind: string;
  readonly fileName: string | null;
  readonly importedByName: string;
  readonly cancelledAt: string | null;
  readonly cancelledByName: string | null;
  readonly counts: Readonly<Record<string, number>>;
}

interface Cancellation {
  readonly canCancel: boolean;
  readonly blockers: readonly string[];
  readonly blockerCount: number;
  readonly blockingRuns: readonly Run[];
  readonly counts: Readonly<Record<string, number>>;
}

const COLLECTIONS = ["customers", "contacts", "sites", "units", "contracts", "work-orders"];

const ANSWERS = {
  decisions: { "ref:cl-119": { kind: "create" } },
  defaultContractType: "minimal",
  pastEndMeaning: "renewed",
};

describe("journal des imports", () => {
  let api: TestApp;
  let token: string;

  beforeEach(async () => {
    api = await createTestApp();
    token = await login(api);
  });

  afterEach(async () => {
    await api.close();
  });

  const request = (
    method: "GET" | "PATCH" | "POST",
    url: string,
    payload?: Record<string, unknown>,
    as = token,
  ) =>
    api.inject({
      method,
      url: `/api/${url}`,
      headers: bearer(as),
      ...(payload === undefined ? {} : { payload }),
    });

  const importCsv = async (kind: string, csv: string, fileName?: string) => {
    const { mapping } = (
      await request("POST", `${kind}-import/analyze`, { csv, ...ANSWERS })
    ).json<{ mapping: unknown }>();
    const response = await request("POST", `${kind}-import`, {
      csv,
      mapping,
      ...ANSWERS,
      ...(fileName === undefined ? {} : { fileName }),
    });
    expect(response.statusCode).toBe(201);
  };

  const importExample = async (kind: string, name: string) =>
    importCsv(
      kind,
      await readFile(new URL(`../../../../../docs/exemples/${name}`, import.meta.url), "utf8"),
      name,
    );

  const runs = async (as = token): Promise<readonly Run[]> =>
    (await request("GET", "import-runs", undefined, as)).json<{ items: Run[] }>().items;

  const preview = async (id = ""): Promise<Cancellation> =>
    (await request("GET", `import-runs/${id}/cancellation`)).json<Cancellation>();

  const cancel = (id = "", as = token) =>
    request("POST", `import-runs/${id}/cancel`, undefined, as);

  /** Tout ce que l'API sait du parc. */
  const snapshot = async () =>
    Promise.all(COLLECTIONS.map(async (name) => (await request("GET", name)).json<unknown>()));

  it("exige une session", async () => {
    const response = await api.inject({ method: "GET", url: "/api/import-runs" });

    expect(response.statusCode).toBe(401);
  });

  it("note chaque import, daté et signé, du plus récent au plus ancien", async () => {
    await importExample("customer", "reprise-clients.csv");
    await importExample("parc", "reprise-parc.csv");
    await importExample("contract", "reprise-contrats.csv");

    const items = await runs();

    expect(items.map(({ kind, fileName }) => [kind, fileName])).toStrictEqual([
      ["contracts", "reprise-contrats.csv"],
      ["parc", "reprise-parc.csv"],
      ["customers", "reprise-clients.csv"],
    ]);
    expect(items[0]).toMatchObject({ importedByName: TEST_USER.name, cancelledAt: null });
    expect(items[0]?.counts.contracts).toBe(4);
    expect(items[0]?.counts.visits).toBeGreaterThan(0);
    expect(items[1]?.counts).toMatchObject({ sites: 5, units: 7, contacts: 2, customers: 0 });
    expect(items[2]?.counts).toMatchObject({ customers: 5, contacts: 6 });
  });

  it("annuler les trois imports, du dernier au premier, rend le parc d'avant", async () => {
    await createSite(api, token, { name: "Saisi à la main" });
    const states = [await snapshot()];
    for (const [kind, name] of [
      ["customer", "reprise-clients.csv"],
      ["parc", "reprise-parc.csv"],
      ["contract", "reprise-contrats.csv"],
    ] as const) {
      await importExample(kind, name);
      states.push(await snapshot());
    }
    states.pop();

    for (const run of await runs()) {
      expect((await preview(run.id)).canCancel).toBe(true);
      const response = await cancel(run.id);

      expect(response.statusCode).toBe(200);
      expect(response.json<Run>()).toMatchObject({
        counts: run.counts,
        cancelledByName: TEST_USER.name,
      });
      expect(await snapshot()).toStrictEqual(states.pop());
    }
    expect((await runs()).every((run) => run.cancelledAt !== null)).toBe(true);
  });

  it("nomme l'import suivant à annuler d'abord, sans rien toucher", async () => {
    await importExample("customer", "reprise-clients.csv");
    await importExample("parc", "reprise-parc.csv");
    const before = await snapshot();
    const [, customers] = await runs();

    const { canCancel, blockingRuns, blockers } = await preview(customers?.id);

    expect(canCancel).toBe(false);
    expect(blockingRuns.map((run) => run.fileName)).toStrictEqual(["reprise-parc.csv"]);
    expect(blockers).toStrictEqual([]);
    expect((await cancel(customers?.id)).statusCode).toBe(409);
    expect(await snapshot()).toStrictEqual(before);
  });

  it("refuse si une fiche a été modifiée, et dit laquelle", async () => {
    await importCsv("customer", "Client;Type\nCabinet Martin;Syndic");
    const [customer] = (await request("GET", "customers")).json<{ items: { id: string }[] }>()
      .items;
    await request("PATCH", `customers/${customer?.id}`, { name: "Cabinet Martin et fils" });
    const [run] = await runs();

    expect(await preview(run?.id)).toMatchObject({
      canCancel: false,
      blockers: ["Modifié depuis : le client « Cabinet Martin et fils »"],
      blockerCount: 1,
    });
    expect((await cancel(run?.id)).statusCode).toBe(409);
    expect((await request("GET", "customers")).json<{ items: unknown[] }>().items).toHaveLength(1);
  });

  it("remet un immeuble déjà au parc comme avant l'import", async () => {
    await createSite(api, token, { name: "Le Lac", addressLine: "1 quai", postalCode: "74000" });
    await importCsv("customer", "Client;Type\nCabinet Martin;Syndic");
    const before = await snapshot();
    const [site] = (await request("GET", "sites")).json<{ items: { city: string }[] }>().items;
    await importCsv(
      "parc",
      `Immeuble;Adresse;CP;Ville;Repère;Client;Code d'accès;Réf immeuble\nAutre nom;1 quai;74000;${site?.city};Ascenseur A;Cabinet Martin;4512;IM-1`,
    );
    const [run] = await runs();
    expect(run?.counts).toMatchObject({ sites: 0, units: 1, updated: 1 });

    expect((await cancel(run?.id)).statusCode).toBe(200);

    expect(await snapshot()).toStrictEqual(before);
  });

  it("ne note pas un import qui ne change rien", async () => {
    await importCsv("customer", "Client;Type\nCabinet Martin;Syndic");
    await importCsv("customer", "Client;Type\nCabinet Martin;Syndic");

    const items = await runs();

    expect(items).toHaveLength(1);
    expect(items[0]?.fileName).toBeNull();
  });

  it("n'annule pas deux fois, et le fichier se réimporte", async () => {
    await importExample("customer", "reprise-clients.csv");
    const [run] = await runs();
    await cancel(run?.id);

    expect((await cancel(run?.id)).statusCode).toBe(409);
    await importExample("customer", "reprise-clients.csv");
    expect(await runs()).toHaveLength(2);
  });

  it("ne montre ni n'annule l'import d'un autre tenant", async () => {
    await importExample("customer", "reprise-clients.csv");
    const [run] = await runs();
    const other = await api.jwt.signAsync({
      sub: "autre-utilisateur",
      tenantId: "tenant-b",
      email: "autre@ascenseur.test",
      role: TEST_USER.role,
    });

    expect(await runs(other)).toStrictEqual([]);
    expect((await cancel(run?.id, other)).statusCode).toBe(404);
    expect((await runs())[0]?.cancelledAt).toBeNull();
  });
});
