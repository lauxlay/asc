import { readFile } from "node:fs/promises";
import type { ImportComparisonResponse } from "@asc/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  bearer,
  createTestApp,
  login,
  TEST_USER,
  type TestApp,
} from "../../testing/create-test-app.js";

/** Spec 018 — réimporter un fichier mis à jour, par l'API. */

type Item = Readonly<Record<string, unknown>> & { readonly id: string };

const COLLECTIONS = ["customers", "contacts", "sites", "units", "contracts", "work-orders"];
const DAY_MS = 86_400_000;
const dayFromToday = (offset: number) =>
  new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

const CUSTOMERS = "Code client;Client;Type;Contact;Téléphone";
const PARC = "Immeuble;Adresse;CP;Ville;Repère;Code appareil;Dernière visite;Code client";
const CONTRACTS = "N° contrat;Type de contrat;Début;Fin;Code appareil";

describe("réimport", () => {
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
    method: "DELETE" | "GET" | "PATCH" | "POST",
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
  const list = async (name: string): Promise<readonly Item[]> =>
    (await request("GET", name)).json<{ items: Item[] }>().items;
  const snapshot = async () => Promise.all(COLLECTIONS.map(list));

  /** Analyse, répond `choice` à toutes les questions, puis confirme. */
  const importCsv = async (
    kind: "contract" | "customer" | "parc",
    csv: string,
    {
      choice,
      as = token,
      answers = {},
    }: {
      choice?: "file" | "ours";
      as?: string;
      answers?: Record<string, unknown>;
    } = {},
  ) => {
    const { mapping, comparison } = (
      await request("POST", `${kind}-import/analyze`, { csv, ...answers }, as)
    ).json<{ mapping: unknown; comparison: ImportComparisonResponse }>();
    const response = await request(
      "POST",
      `${kind}-import`,
      {
        csv,
        mapping,
        ...answers,
        differenceChoices:
          choice === undefined
            ? {}
            : Object.fromEntries(comparison.questions.map(({ key }) => [key, choice])),
      },
      as,
    );
    return { comparison, response };
  };

  const parcOf = (visit: string, mark = "Ascenseur A") =>
    `${PARC}\nLe Lac;1 quai;74000;Annecy;${mark};AP-1;${visit};CL-1`;

  const importAll = async () => {
    await importCsv("customer", `${CUSTOMERS}\nCL-1;Cabinet Verdier;Syndic;Inès Aubry;0612000001`);
    await importCsv("parc", parcOf(dayFromToday(-30)));
    const { response } = await importCsv("contract", `${CONTRACTS}\nCT-1;Minimal;01/01/2024;;AP-1`);
    expect(response.statusCode).toBe(201);
  };

  const cancelLast = async () => {
    const [run] = await list("import-runs");
    return request("POST", `import-runs/${run?.id}/cancel`);
  };

  it("redéposer les trois fichiers d'exemple ne change rien et ne note rien", async () => {
    const answers = {
      decisions: { "ref:cl-119": { kind: "create" } },
      defaultContractType: "minimal",
      pastEndMeaning: "renewed",
    };
    const files = await Promise.all(
      (
        [
          ["customer", "reprise-clients.csv"],
          ["parc", "reprise-parc.csv"],
          ["contract", "reprise-contrats.csv"],
        ] as const
      ).map(
        async ([kind, name]) =>
          [
            kind,
            await readFile(
              new URL(`../../../../../docs/exemples/${name}`, import.meta.url),
              "utf8",
            ),
          ] as const,
      ),
    );
    for (const [kind, csv] of files) {
      expect((await importCsv(kind, csv, { answers })).response.statusCode).toBe(201);
    }
    const before = await snapshot();

    for (const [kind, csv] of files) {
      const { comparison, response } = await importCsv(kind, csv, { answers });
      expect(response.json()).toMatchObject({ updatedRecordCount: 0 });
      expect(comparison).toStrictEqual({
        questions: [],
        updates: [],
        updateCount: 0,
        missing: [],
        missingCount: 0,
      });
    }

    expect(await snapshot()).toStrictEqual(before);
    expect(await list("import-runs")).toHaveLength(3);
  });

  it("une visite faite dans l'ancien logiciel recale les suivantes, et s'annule", async () => {
    await importAll();
    const before = await snapshot();

    const { comparison, response } = await importCsv("parc", parcOf(dayFromToday(-2)));

    expect(response.json()).toMatchObject({ createdUnitCount: 0, updatedRecordCount: 1 });
    expect(comparison.updates).toMatchObject([
      {
        subject: "Ascenseur A (Le Lac)",
        field: "lastVisitBeforeTakeoverOn",
        ours: dayFromToday(-30),
        written: dayFromToday(-2),
      },
    ]);
    const after = await snapshot();
    expect(after.at(-1)).not.toStrictEqual(before.at(-1));
    expect((await list("import-runs"))[0]?.counts).toMatchObject({ units: 0, updated: 1 });

    expect((await cancelLast()).statusCode).toBe(200);
    expect(await snapshot()).toStrictEqual(before);
  });

  it("un conflit bloque, puis garde la nôtre sans reposer la question", async () => {
    await importAll();
    const [unit] = await list("units");
    await request("PATCH", `units/${unit?.id}`, { reference: "Ascenseur principal" });
    const updated = parcOf(dayFromToday(-30), "Ascenseur Nord");

    const open = await importCsv("parc", updated);
    expect(open.response.statusCode).toBe(422);
    expect(open.comparison.questions).toMatchObject([
      { field: "reference", ours: "Ascenseur principal", written: "Ascenseur Nord", choice: null },
    ]);

    const { response } = await importCsv("parc", updated, { choice: "ours" });
    expect(response.statusCode).toBe(201);
    expect((await list("units"))[0]?.reference).toBe("Ascenseur principal");
    expect((await list("import-runs"))[0]?.counts).toMatchObject({ updated: 0, kept: 1 });
    expect((await importCsv("parc", updated)).comparison.questions).toStrictEqual([]);

    // Annuler ce choix : la question revient.
    expect((await cancelLast()).statusCode).toBe(200);
    expect((await importCsv("parc", updated)).comparison.questions).toHaveLength(1);

    await importCsv("parc", updated, { choice: "file" });
    expect((await list("units"))[0]?.reference).toBe("Ascenseur Nord");
  });

  it("un contrat qui gagne un appareil reçoit ses visites, et s'annule", async () => {
    await importAll();
    await importCsv(
      "parc",
      `${parcOf(dayFromToday(-30))}\nLe Lac;1 quai;74000;Annecy;Ascenseur B;AP-2;${dayFromToday(-10)};CL-1`,
    );
    const before = await snapshot();

    const { response } = await importCsv(
      "contract",
      `${CONTRACTS}\nCT-1;Étendu;01/01/2024;;AP-1, AP-2`,
      { choice: "file" },
    );

    expect(response.json()).toMatchObject({ createdContractCount: 0, updatedRecordCount: 1 });
    expect(response.json<{ createdVisitCount: number }>().createdVisitCount).toBeGreaterThan(0);
    expect((await list("contracts"))[0]).toMatchObject({ type: "extended" });

    expect((await cancelLast()).statusCode).toBe(200);
    expect(await snapshot()).toStrictEqual(before);
  });

  it("met à jour un contact ; supprimé, son ancien numéro quitte le journal", async () => {
    await importAll();
    await importCsv("customer", `${CUSTOMERS}\nCL-1;Cabinet Verdier;Syndic;Inès Aubry;0699000001`);
    const [contact] = await list("contacts");
    expect(contact?.phone).toBe("0699000001");

    expect((await request("DELETE", `contacts/${contact?.id}`)).statusCode).toBe(204);

    // L'import reste annulable : une fiche supprimée à la main n'empêche rien.
    const [run] = await list("import-runs");
    const preview = await request("GET", `import-runs/${run?.id}/cancellation`);
    expect(preview.json()).toMatchObject({ canCancel: true, counts: { updated: 0 } });
  });

  it("liste ce qui n'est plus dans le fichier, sans rien supprimer", async () => {
    const two = `${parcOf("")}\nLe Lac;1 quai;74000;Annecy;Ascenseur B;AP-2;;CL-1`;
    await importCsv("customer", `${CUSTOMERS}\nCL-1;Cabinet Verdier;Syndic;;`);
    await importCsv("parc", two);

    const { comparison, response } = await importCsv("parc", parcOf(""));

    expect(comparison).toMatchObject({ missing: ["Ascenseur B (Le Lac)"], missingCount: 1 });
    expect(response.statusCode).toBe(201);
    expect(await list("units")).toHaveLength(2);
  });

  it("ne compare jamais avec le parc d'un autre tenant", async () => {
    await importAll();
    const other = await api.jwt.signAsync({
      sub: "autre-utilisateur",
      tenantId: "tenant-b",
      email: "autre@ascenseur.test",
      role: TEST_USER.role,
    });

    const { comparison, response } = await importCsv(
      "customer",
      `${CUSTOMERS}\nCL-1;Autre nom;Syndic;Inès Aubry;0700000000`,
      { as: other },
    );

    expect(comparison).toMatchObject({ questions: [], updateCount: 0, missingCount: 0 });
    expect(response.json()).toMatchObject({ createdCustomerCount: 1, updatedRecordCount: 0 });
  });
});
