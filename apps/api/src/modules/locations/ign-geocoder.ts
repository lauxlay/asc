import { type AddressMatch, parseCsv, toCsv } from "@asc/domain";
import { z } from "zod";
import type { Geocoder, PostalAddress } from "./geocoder.js";

/** Au-delà, l'immeuble attend la prochaine recherche plutôt que de bloquer les suivants. */
const TIMEOUT_MS = 30_000;

/**
 * En tête du fichier, obligatoire : sans elle, le service devine l'encodage et
 * lit « Comédie » « ComÃ©die », donc une autre rue (constaté le 2027-01-02).
 */
const UTF8_BOM = "\uFEFF";

const RESULT_COLUMNS = [
  "latitude",
  "longitude",
  "result_score",
  "result_type",
  "result_postcode",
  "result_label",
] as const;

const number = z.string().min(1).transform(Number).pipe(z.number());

const matchSchema = z.object({
  latitude: number.pipe(z.number().min(-90).max(90)),
  longitude: number.pipe(z.number().min(-180).max(180)),
  result_score: number,
  result_type: z.string(),
  result_postcode: z.string(),
  result_label: z.string().min(1),
});

/**
 * Service d'adresses de l'IGN (ADR-004).
 *
 * Toujours par fichier, même pour une adresse : 1 000 adresses y reviennent en
 * une seconde, en un seul appel au lieu de mille.
 */
export class IgnGeocoder implements Geocoder {
  readonly #url: string;

  constructor(baseUrl: string) {
    this.#url = `${baseUrl.replace(/\/$/, "")}/search/csv`;
  }

  async locate(addresses: readonly PostalAddress[]): Promise<readonly (AddressMatch | null)[]> {
    if (addresses.length === 0) {
      return [];
    }
    const form = new FormData();
    const file = toCsv([
      ["line", "address", "postcode", "city"],
      ...addresses.map(({ addressLine, postalCode, city }, line) => [
        String(line),
        addressLine,
        postalCode,
        city,
      ]),
    ]);
    form.append("data", new Blob([UTF8_BOM, file], { type: "text/csv" }), "adresses.csv");
    for (const column of ["address", "postcode", "city"]) {
      form.append("columns", column);
    }
    for (const column of RESULT_COLUMNS) {
      form.append("result_columns", column);
    }

    const response = await fetch(this.#url, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Le service d'adresses répond ${response.status}`);
    }

    const { headers, rows } = parseCsv(await response.text());
    const matchByLine = new Map(
      rows.map(({ cells }) => {
        const record = Object.fromEntries(headers.map((header, index) => [header, cells[index]]));
        return [record.line, matchOf(record)];
      }),
    );
    return addresses.map((_, line) => {
      const match = matchByLine.get(String(line));
      if (match === undefined) {
        // Une ligne perdue n'est pas une adresse introuvable.
        throw new Error("Réponse incomplète du service d'adresses");
      }
      return match;
    });
  }
}

function matchOf(record: Readonly<Record<string, string | undefined>>): AddressMatch | null {
  if ((record.latitude ?? "") === "") {
    return null;
  }
  const match = matchSchema.parse(record);
  return {
    point: { latitude: match.latitude, longitude: match.longitude },
    score: match.result_score,
    isHouseNumber: match.result_type === "housenumber",
    postalCode: match.result_postcode,
    label: match.result_label,
  };
}
