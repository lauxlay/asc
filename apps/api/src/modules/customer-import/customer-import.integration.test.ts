import { readFile } from "node:fs/promises";
import type { ImportComparisonResponse } from "@asc/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  bearer,
  createCustomer,
  createSite,
  createTestApp,
  login,
  TEST_USER,
  type TestApp,
} from "../../testing/create-test-app.js";

/** Spec 015 — reprise des clients, puis du parc qui s'y rattache. */

const CUSTOMERS = [
  "Code client;Client;Type;Contact;Fonction;Téléphone",
  "CL-1;Cabinet Martin;Syndic;Léa Roux;Gestionnaire;0601020304",
  "CL-1;Cabinet Martin;Syndic;Paul Petit;Comptable;",
  "CL-2;SDC Les Érables;Copropriété;;;",
].join("\n");

const PARC = [
  "Réf immeuble;Immeuble;Adresse;CP;Ville;Repère;Code appareil;Code client;Gardien;Tél gardien;Digicode",
  "IM-10;Les Érables;3 rue du Parc;69006;Lyon;Ascenseur A;AP-100;CL-2;Mme Blanc;0611111111;45B12",
  "IM-10;Les Érables;3 rue du Parc;69006;Lyon;Ascenseur B;AP-101;CL-2;Mme Blanc;0611111111;45B12",
].join("\n");

interface Item {
  readonly id: string;
  readonly name: string;
  readonly customerId: string | null;
  readonly siteId: string | null;
  readonly originRefs: readonly string[];
  readonly accessInfo: string | null;
}

interface Analysis {
  readonly comparison: ImportComparisonResponse;
  readonly mapping: unknown;
  readonly customerMatches: readonly {
    readonly key: string;
    readonly decision: unknown;
    readonly candidates: readonly { readonly name: string; readonly decision: unknown }[];
  }[];
  readonly issues: readonly unknown[];
  readonly createdCustomerCount: number;
  readonly keptContactCount: number;
}

describe("reprise des clients et contacts", () => {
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

  const list = async (collection: string, as = token): Promise<readonly Item[]> =>
    (await api.inject({ method: "GET", url: `/api/${collection}`, headers: bearer(as) })).json<{
      items: Item[];
    }>().items;

  const analyze = async (url: string, csv: string, answers = {}, as = token): Promise<Analysis> =>
    (await post(`${url}/analyze`, { csv, ...answers }, as)).json<Analysis>();

  /** Analyse puis confirme, comme l'écran. */
  const importCsv = async (url: string, csv: string, answers = {}, as = token) => {
    const { mapping } = await analyze(url, csv, answers, as);
    return post(url, { csv, mapping, ...answers }, as);
  };

  const otherTenantToken = () =>
    api.jwt.signAsync({
      sub: "autre-utilisateur",
      tenantId: "tenant-b",
      email: "autre@ascenseur.test",
      role: TEST_USER.role,
    });

  it("exige une session", async () => {
    const response = await api.inject({
      method: "POST",
      url: "/api/customer-import/analyze",
      payload: { csv: CUSTOMERS },
    });

    expect(response.statusCode).toBe(401);
  });

  it("analyse sans rien écrire", async () => {
    const analysis = await analyze("customer-import", CUSTOMERS);

    expect(analysis.issues).toStrictEqual([]);
    expect(analysis.createdCustomerCount).toBe(2);
    expect(await list("customers")).toStrictEqual([]);
    expect(await list("contacts")).toStrictEqual([]);
  });

  it("crée les clients et leurs contacts", async () => {
    const response = await importCsv("customer-import", CUSTOMERS);

    expect(response.statusCode).toBe(201);
    expect(response.json()).toStrictEqual({
      createdCustomerCount: 2,
      reusedCustomerCount: 0,
      createdContactCount: 2,
      updatedRecordCount: 0,
    });
    const [martin, erables] = await list("customers");
    expect(martin).toMatchObject({ name: "Cabinet Martin", originRefs: ["CL-1"] });
    expect(erables).toMatchObject({ name: "SDC Les Érables", type: "condominium" });
    expect((await list("contacts")).map((contact) => contact.customerId)).toStrictEqual([
      martin?.id,
      martin?.id,
    ]);
  });

  it("redéposer le même fichier ne crée et ne change rien", async () => {
    await importCsv("customer-import", CUSTOMERS);
    const before = [await list("customers"), await list("contacts")];

    const response = await importCsv("customer-import", CUSTOMERS);

    expect(response.json()).toStrictEqual({
      createdCustomerCount: 0,
      reusedCustomerCount: 2,
      createdContactCount: 0,
      updatedRecordCount: 0,
    });
    expect([await list("customers"), await list("contacts")]).toStrictEqual(before);
  });

  it("refuse d'écrire tant qu'un nom proche n'est pas tranché, puis rapproche", async () => {
    const customerId = await createCustomer(api, token, { name: "Cabinet Dupont" });
    const csv = "Code client;Client;Type;Contact\nCL-9;Dupont SARL;Syndic;Léa Roux";

    const refused = await importCsv("customer-import", csv);
    expect(refused.statusCode).toBe(422);
    expect(await list("contacts")).toStrictEqual([]);

    const [match] = (await analyze("customer-import", csv)).customerMatches;
    const answers = { decisions: { [match?.key ?? ""]: match?.candidates[0]?.decision } };
    expect((await importCsv("customer-import", csv, answers)).statusCode).toBe(201);

    const customers = await list("customers");
    expect(customers).toHaveLength(1);
    expect(customers[0]).toMatchObject({
      id: customerId,
      name: "Cabinet Dupont",
      originRefs: ["CL-9"],
    });
    expect((await list("contacts"))[0]?.customerId).toBe(customerId);
  });

  it("demande le type manquant une fois pour toutes", async () => {
    const csv = "Client\nCabinet Martin\nAgence Moreau";

    expect((await importCsv("customer-import", csv)).statusCode).toBe(422);
    const response = await importCsv("customer-import", csv, {
      defaultCustomerType: "managing_agent",
    });

    expect(response.statusCode).toBe(201);
    expect(await list("customers")).toHaveLength(2);
  });

  describe("import du parc", () => {
    it("rattache l'immeuble, crée le gardien et garde l'accès", async () => {
      await importCsv("customer-import", CUSTOMERS);

      const response = await importCsv("parc-import", PARC);

      expect(response.json()).toStrictEqual({
        createdSiteCount: 1,
        reusedSiteCount: 0,
        createdUnitCount: 2,
        createdCustomerCount: 0,
        createdContactCount: 1,
        updatedRecordCount: 0,
      });
      const erables = (await list("customers"))[1];
      const [site] = await list("sites");
      expect(site).toMatchObject({
        customerId: erables?.id,
        accessInfo: "45B12",
        originRefs: ["IM-10"],
      });
      const guardian = (await list("contacts")).find((contact) => contact.name === "Mme Blanc");
      expect(guardian).toMatchObject({
        customerId: erables?.id,
        siteId: site?.id,
        role: "Gardien",
        phone: "0611111111",
      });
      expect((await list("units")).map((unit) => unit.originRefs)).toStrictEqual([
        ["AP-100"],
        ["AP-101"],
      ]);
    });

    it("donne un client à un immeuble déjà au parc, sans toucher au reste", async () => {
      await importCsv("customer-import", CUSTOMERS);
      const siteId = await createSite(api, token, {
        name: "Nom saisi à la main",
        addressLine: "3 rue du Parc",
        postalCode: "69006",
      });

      // Le nom diffère : rien ne dit lequel garder, l'import attend (spec 018).
      expect((await importCsv("parc-import", PARC)).statusCode).toBe(422);
      const { comparison } = await analyze("parc-import", PARC);
      expect(comparison.questions.map(({ field }) => field)).toStrictEqual(["siteName"]);
      const differenceChoices = Object.fromEntries(
        comparison.questions.map(({ key }) => [key, "ours"]),
      );
      expect((await importCsv("parc-import", PARC, { differenceChoices })).statusCode).toBe(201);

      const sites = await list("sites");
      expect(sites).toHaveLength(1);
      expect(sites[0]).toMatchObject({ id: siteId, name: "Nom saisi à la main" });
      expect(sites[0]?.customerId).not.toBeNull();
    });

    it("n'écrit rien si le client est inconnu", async () => {
      const response = await importCsv("parc-import", PARC);

      expect(response.statusCode).toBe(422);
      expect(await list("sites")).toStrictEqual([]);
      expect(await list("units")).toStrictEqual([]);
      expect(await list("contacts")).toStrictEqual([]);
    });
  });

  it("les fichiers d'exemple de la documentation s'importent, une question posée", async () => {
    const example = (name: string) =>
      readFile(new URL(`../../../../../docs/exemples/${name}`, import.meta.url), "utf8");
    const customers = await example("reprise-clients.csv");

    const [question, ...others] = (await analyze("customer-import", customers)).customerMatches;
    expect(question?.key).toBe("ref:cl-119");
    expect(others).toStrictEqual([]);

    const decisions = { [question?.key ?? ""]: question?.candidates[0]?.decision };
    expect((await importCsv("customer-import", customers, { decisions })).statusCode).toBe(201);
    const response = await importCsv("parc-import", await example("reprise-parc.csv"));

    expect(response.json()).toStrictEqual({
      createdSiteCount: 5,
      reusedSiteCount: 0,
      createdUnitCount: 7,
      createdCustomerCount: 0,
      createdContactCount: 2,
      updatedRecordCount: 0,
    });
    expect((await list("sites")).every((site) => site.customerId !== null)).toBe(true);
  });

  describe("recherche par référence d'origine", () => {
    const search = async (q: string) =>
      (
        await api.inject({
          method: "GET",
          url: `/api/search?q=${encodeURIComponent(q)}`,
          headers: bearer(token),
        })
      ).json<{ items: { kind: string; sublabel: string; label: string }[] }>().items;

    beforeEach(async () => {
      await importCsv("customer-import", CUSTOMERS);
      await importCsv("parc-import", PARC);
    });

    it.each([
      ["CL-2", "customer"],
      ["im-10", "site"],
      ["AP-101", "unit"],
    ])("%s mène à la bonne fiche", async (q, kind) => {
      expect((await search(q)).map((item) => item.kind)).toStrictEqual([kind]);
    });

    it("ne trouve jamais par le code d'accès, et ne l'affiche pas", async () => {
      expect(await search("45B12")).toStrictEqual([]);
      expect(JSON.stringify(await search("Érables"))).not.toContain("45B12");
    });
  });

  describe("isolation entre tenants", () => {
    it("ne reconnaît ni ne propose le client d'un autre tenant", async () => {
      await createCustomer(api, token, { name: "Cabinet Martin" });
      const other = await otherTenantToken();

      const analysis = await analyze(
        "customer-import",
        "Client;Type\nMartin SARL;Syndic",
        {},
        other,
      );

      expect(analysis.customerMatches).toStrictEqual([]);
      expect(analysis.createdCustomerCount).toBe(1);
    });

    it("ignore une réponse qui vise le client d'un autre tenant", async () => {
      const foreignId = await createCustomer(api, token, { name: "Cabinet Dupont" });
      const other = await otherTenantToken();
      await createCustomer(api, other, { name: "Cabinet Dupont" });

      const response = await importCsv(
        "customer-import",
        "Code client;Client;Type\nCL-9;Dupont SARL;Syndic",
        { decisions: { "ref:cl-9": { kind: "existing", customerId: foreignId } } },
        other,
      );

      expect(response.statusCode).toBe(422);
      expect((await list("customers"))[0]?.originRefs).toStrictEqual([]);
    });
  });
});
