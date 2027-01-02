import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { IgnGeocoder } from "./ign-geocoder.js";

/** Le vrai client HTTP, contre un serveur local qui répond comme l'IGN. */

const HEADER =
  "line;address;postcode;city;latitude;longitude;result_score;result_type;result_postcode;result_label";

const LYON = { addressLine: "1 place de la Comédie", postalCode: "69001", city: "Lyon" };
const UNKNOWN = { addressLine: "14 rue des Girafes", postalCode: "69003", city: "Lyon" };

let server: Server | undefined;

afterEach(() => {
  server?.close();
});

async function geocoderAnswering(
  status: number,
  body: string,
): Promise<{ readonly geocoder: IgnGeocoder; readonly received: string[] }> {
  const received: string[] = [];
  server = createServer((request, response) => {
    let text = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      text += chunk;
    });
    request.on("end", () => {
      received.push(`${request.method} ${request.url}\n${text}`);
      response.writeHead(status, { "content-type": "text/csv" }).end(body);
    });
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { geocoder: new IgnGeocoder(`http://127.0.0.1:${port}/geocodage/`), received };
}

describe("IgnGeocoder", () => {
  it("rend une réponse par adresse, dans l'ordre demandé", async () => {
    const { geocoder, received } = await geocoderAnswering(
      200,
      [
        HEADER,
        "1;14 rue des Girafes;69003;Lyon;;;;;;",
        '0;1 place de la Comédie;69001;Lyon;45.767808;4.836;0.95;housenumber;69001;"1 Place de la Comédie 69001 Lyon"',
      ].join("\n"),
    );

    expect(await geocoder.locate([LYON, UNKNOWN])).toEqual([
      {
        point: { latitude: 45.767808, longitude: 4.836 },
        score: 0.95,
        isHouseNumber: true,
        postalCode: "69001",
        label: "1 Place de la Comédie 69001 Lyon",
      },
      null,
    ]);
    expect(received[0]).toContain("POST /geocodage/search/csv");
    // La marque d'encodage : sans elle, les accents sont mal lus.
    expect(received[0]).toContain("\uFEFFline;address;postcode;city");
    expect(received[0]).toContain("0;1 place de la Comédie;69001;Lyon");
  });

  it("n'appelle personne sans adresse", async () => {
    const { geocoder, received } = await geocoderAnswering(200, "");
    expect(await geocoder.locate([])).toEqual([]);
    expect(received).toEqual([]);
  });

  it("échoue si le service refuse", async () => {
    const { geocoder } = await geocoderAnswering(429, "Too Many Requests");
    await expect(geocoder.locate([LYON])).rejects.toThrow("429");
  });

  it("échoue sur une ligne manquante, au lieu de la dire introuvable", async () => {
    const { geocoder } = await geocoderAnswering(
      200,
      `${HEADER}\n1;14 rue des Girafes;69003;Lyon;;;;;;`,
    );
    await expect(geocoder.locate([LYON, UNKNOWN])).rejects.toThrow("incomplète");
  });

  it("échoue sur une réponse qui n'a pas la forme attendue", async () => {
    const { geocoder } = await geocoderAnswering(
      200,
      `${HEADER}\n0;1 place de la Comédie;69001;Lyon;45.76;loin;0.95;housenumber;69001;Lyon`,
    );
    await expect(geocoder.locate([LYON])).rejects.toThrow();
  });
});
