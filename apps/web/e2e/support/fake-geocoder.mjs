import { createServer } from "node:http";
import { parseCsv, toCsv } from "@asc/domain";

/**
 * Faux service d'adresses : même forme que celui de l'IGN (ADR-004), aucune
 * requête vers l'extérieur.
 *
 * Il trouve tout à Lyon, sauf une adresse qui contient « introuvable ». Chaque
 * adresse a son point, toujours le même.
 */

const RESULTS = [
  "latitude",
  "longitude",
  "result_score",
  "result_type",
  "result_postcode",
  "result_label",
];

function pointOf(text) {
  let hash = 0;
  for (const char of text) {
    hash = (hash * 31 + char.charCodeAt(0)) % 10_000;
  }
  return [45.72 + (hash % 100) / 1000, 4.79 + Math.floor(hash / 100) / 1000];
}

createServer((request, response) => {
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    const body = Buffer.concat(chunks).toString("utf8");
    const file = /name="data"[\s\S]*?\r\n\r\n([\s\S]*?)\r\n--/.exec(body)?.[1];
    if (file === undefined) {
      // Playwright attend une réponse avant de lancer la suite.
      response.writeHead(200).end("prêt");
      return;
    }
    const { headers, rows } = parseCsv(file);
    const answers = rows.map(({ cells }) => {
      const [, address = "", postcode = "", city = ""] = cells;
      const [latitude, longitude] = pointOf(`${address} ${postcode}`);
      return address.includes("introuvable")
        ? [...cells, "", "", "", "", "", ""]
        : [
            ...cells,
            String(latitude),
            String(longitude),
            "0.95",
            "housenumber",
            postcode,
            `${address} ${postcode} ${city}`,
          ];
    });
    response
      .writeHead(200, { "content-type": "text/csv" })
      .end(toCsv([[...headers, ...RESULTS], ...answers]));
  });
}).listen(Number(process.env.PORT), "127.0.0.1");
