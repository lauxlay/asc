import type { MapResponse, SiteLocationResponse } from "@asc/contracts";
import type { AddressMatch } from "@asc/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TENANT_ID } from "../../auth/auth.service.js";
import { PLACEMENT_REPOSITORY } from "../../common/tokens.js";
import {
  bearer,
  createCustomer,
  createSite,
  createTestApp,
  createUnit,
  login,
  TEST_USER,
  type TestApp,
} from "../../testing/create-test-app.js";
import type { Geocoder, PostalAddress } from "./geocoder.js";
import type { PlacementRepository } from "./placement.repository.js";

/** Spec 019 — positions et carte, par l'API, avec un service d'adresses simulé. */

const LYON = { latitude: 45.7578, longitude: 4.832 };
const ELSEWHERE = { latitude: 45.77, longitude: 4.88 };

/** Comprend toute adresse, sauf celles qui disent le contraire. */
class FakeGeocoder implements Geocoder {
  readonly received: PostalAddress[] = [];
  isDown = false;
  /** Retient les réponses tant qu'elle n'est pas résolue. */
  gate: Promise<void> = Promise.resolve();

  async locate(addresses: readonly PostalAddress[]): Promise<readonly (AddressMatch | null)[]> {
    this.received.push(...addresses);
    await this.gate;
    if (this.isDown) {
      throw new Error("service d'adresses en panne");
    }
    return addresses.map(({ addressLine, postalCode, city }) =>
      addressLine.includes("introuvable")
        ? null
        : {
            point: LYON,
            score: addressLine.includes("douteuse") ? 0.6 : 0.95,
            isHouseNumber: true,
            postalCode,
            label: `${addressLine} ${postalCode} ${city}`,
          },
    );
  }
}

describe("positions et carte", () => {
  let api: TestApp;
  let token: string;
  let geocoder: FakeGeocoder;

  beforeEach(async () => {
    geocoder = new FakeGeocoder();
    api = await createTestApp({ geocoder });
    token = await login(api);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await api.close();
  });

  const request = (
    method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT",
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
  const locationOf = async (siteId: string) =>
    (await request("GET", `sites/${siteId}/location`)).json<SiteLocationResponse>();
  const map = async (as = token) =>
    (await request("GET", "map", undefined, as)).json<MapResponse>();
  /** La recherche se fait après la réponse : on attend son résultat. */
  const waitForStatus = (siteId: string, status: string) =>
    vi.waitFor(async () => expect((await locationOf(siteId)).location.status).toBe(status));

  const importParc = async (rows: readonly string[]) => {
    const csv = ["Immeuble;Adresse;CP;Ville;Repère;Code immeuble", ...rows].join("\n");
    const { mapping } = (await request("POST", "parc-import/analyze", { csv })).json<{
      mapping: unknown;
    }>();
    return request("POST", "parc-import", { csv, mapping });
  };

  it("place un immeuble dès sa création, et n'envoie que son adresse", async () => {
    const customerId = await createCustomer(api, token);
    const siteId = await createSite(api, token, { customerId });
    await request("PATCH", `sites/${siteId}`, { accessInfo: "Code 4812" });

    await waitForStatus(siteId, "placed");
    expect((await locationOf(siteId)).location.point).toEqual(LYON);
    expect(geocoder.received).toEqual([
      { addressLine: "12 rue des Lilas", postalCode: "69003", city: "Lyon" },
    ]);
  });

  it("dit ce qui est douteux et ce qui est introuvable", async () => {
    const doubtful = await createSite(api, token, { addressLine: "1 rue douteuse" });
    const unknown = await createSite(api, token, { addressLine: "1 rue introuvable" });

    await waitForStatus(doubtful, "to_check");
    await waitForStatus(unknown, "not_found");
    expect((await locationOf(doubtful)).location.matchedAddress).toBe("1 rue douteuse 69003 Lyon");
  });

  it("cherche de nouveau quand l'adresse change", async () => {
    const siteId = await createSite(api, token, { addressLine: "1 rue introuvable" });
    await waitForStatus(siteId, "not_found");
    await request("PATCH", `sites/${siteId}`, { addressLine: "1 rue trouvée" });
    await waitForStatus(siteId, "placed");
  });

  it("place les immeubles d'un import, et garde celui placé à la main au réimport", async () => {
    await importParc(["Le Lac;1 quai introuvable;74000;Annecy;Ascenseur A;S-1"]);
    const [site] = (await map()).sites;
    const siteId = site?.id ?? "";
    await waitForStatus(siteId, "not_found");
    await request("PUT", `sites/${siteId}/location`, ELSEWHERE);
    expect((await locationOf(siteId)).location).toMatchObject({
      status: "placed",
      source: "manual",
      point: ELSEWHERE,
    });

    const response = await importParc(["Le Lac;1 quai du Lac;74000;Annecy;Ascenseur A;S-1"]);
    expect(response.json()).toMatchObject({ createdSiteCount: 0, updatedRecordCount: 1 });
    expect((await locationOf(siteId)).location).toMatchObject({
      status: "to_check",
      source: "manual",
      point: ELSEWHERE,
    });

    // Le bouton « C'est le bon endroit ».
    await request("PUT", `sites/${siteId}/location`, ELSEWHERE);
    expect((await locationOf(siteId)).location.status).toBe("placed");
  });

  it("ne remplace pas un placement à la main fait pendant la recherche", async () => {
    let open = () => {};
    geocoder.gate = new Promise((resolve) => {
      open = resolve;
    });
    const siteId = await createSite(api, token);
    await vi.waitFor(() => expect(geocoder.received).toHaveLength(1));
    await request("PUT", `sites/${siteId}/location`, ELSEWHERE);
    open();

    const other = await createSite(api, token, { addressLine: "2 rue des Lilas" });
    await waitForStatus(other, "placed");
    expect((await locationOf(siteId)).location.point).toEqual(ELSEWHERE);
  });

  it("oublie une position à la main sur demande", async () => {
    const siteId = await createSite(api, token);
    await request("PUT", `sites/${siteId}/location`, ELSEWHERE);
    await request("DELETE", `sites/${siteId}/location`);
    await waitForStatus(siteId, "placed");
    expect((await locationOf(siteId)).location).toMatchObject({ source: "address", point: LYON });
  });

  it("service en panne : la création et l'import réussissent, puis la recherche reprend", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    geocoder.isDown = true;
    const siteId = await createSite(api, token);
    expect((await importParc(["Le Lac;1 quai;74000;Annecy;Ascenseur A;S-1"])).statusCode).toBe(201);
    await vi.waitFor(async () =>
      expect(await locationOf(siteId)).toMatchObject({
        location: { status: "pending" },
        isAddressServiceAvailable: false,
      }),
    );

    // Pas de nouvel essai à chaque lecture.
    const attempts = geocoder.received.length;
    await map();
    await map();
    expect(geocoder.received).toHaveLength(attempts);

    geocoder.isDown = false;
    vi.setSystemTime(Date.now() + 61_000);
    await waitForStatus(siteId, "placed");
    expect((await map()).isAddressServiceAvailable).toBe(true);
  });

  it("donne sa propre position à un portail, pas à un ascenseur", async () => {
    const siteId = await createSite(api, token);
    const gate = await createUnit(api, token, siteId, "Portail rue", "gate");
    const elevator = await createUnit(api, token, siteId, "Ascenseur A");

    const placed = await request("PUT", `units/${gate}/location`, ELSEWHERE);
    expect(placed.json<SiteLocationResponse>().ownUnitPoints).toEqual([
      { unitId: gate, point: ELSEWHERE },
    ]);
    expect((await request("PUT", `units/${elevator}/location`, ELSEWHERE)).statusCode).toBe(422);

    await request("DELETE", `units/${gate}/location`);
    expect((await locationOf(siteId)).ownUnitPoints).toEqual([]);
  });

  it("refuse une position hors du globe", async () => {
    const siteId = await createSite(api, token);
    const response = await request("PUT", `sites/${siteId}/location`, {
      latitude: 145,
      longitude: 4,
    });
    expect(response.statusCode).toBe(400);
  });

  it("montre chaque immeuble avec son client, ses appareils et leur état", async () => {
    const customerId = await createCustomer(api, token);
    const siteId = await createSite(api, token, { customerId });
    await createUnit(api, token, siteId, "Ascenseur A");
    await waitForStatus(siteId, "placed");

    expect((await map()).sites).toMatchObject([
      {
        id: siteId,
        customerName: "Cabinet Dupont",
        location: { status: "placed", point: LYON },
        units: [{ reference: "Ascenseur A", status: "unknown", visitDueOn: null, point: null }],
      },
    ]);
  });

  it("annuler un import retire aussi ses positions", async () => {
    await importParc(["Le Lac;1 quai;74000;Annecy;Ascenseur A;S-1"]);
    const [site] = (await map()).sites;
    await request("PUT", `sites/${site?.id}/location`, ELSEWHERE);
    const [run] = (await request("GET", "import-runs")).json<{ items: { id: string }[] }>().items;
    expect((await request("POST", `import-runs/${run?.id}/cancel`)).statusCode).toBe(200);
    expect((await map()).sites).toEqual([]);

    const placements = api.app.get<PlacementRepository>(PLACEMENT_REPOSITORY);
    await vi.waitFor(async () => expect(await placements.findAll(DEFAULT_TENANT_ID)).toEqual([]));
  });

  it("isole les tenants (R7)", async () => {
    const siteId = await createSite(api, token);
    const gate = await createUnit(api, token, siteId, "Portail", "gate");
    const other = await api.jwt.signAsync({
      sub: "autre-utilisateur",
      tenantId: "tenant-b",
      email: "autre@ascenseur.test",
      role: TEST_USER.role,
    });

    expect((await map(other)).sites).toEqual([]);
    for (const url of [`sites/${siteId}/location`, `units/${gate}/location`]) {
      expect((await request("PUT", url, ELSEWHERE, other)).statusCode).toBe(404);
      expect((await request("DELETE", url, undefined, other)).statusCode).toBe(404);
    }
    expect((await request("GET", `sites/${siteId}/location`, undefined, other)).statusCode).toBe(
      404,
    );
  });
});

it("service coupé : tout fonctionne, et la position se donne à la main", async () => {
  const api = await createTestApp();
  const token = await login(api);
  const siteId = await createSite(api, token);
  const url = `/api/sites/${siteId}/location`;
  const headers = bearer(token);

  expect((await api.inject({ method: "GET", url, headers })).json()).toMatchObject({
    location: { status: "pending" },
    isAddressServiceAvailable: false,
  });
  const placed = await api.inject({ method: "PUT", url, headers, payload: ELSEWHERE });
  expect(placed.json()).toMatchObject({ location: { status: "placed" } });
  await api.close();
});
