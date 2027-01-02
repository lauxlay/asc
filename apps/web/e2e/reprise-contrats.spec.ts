import { expect, type Page, test } from "@playwright/test";
import { type CellObject, utils, write } from "xlsx";
import { signInToApp } from "./support/session";

/**
 * Reprise des contrats et fichiers Excel (lot L1.17, spec 016).
 *
 * Chaque test emploie **ses** noms et ses références : la suite tourne en
 * parallèle sur une API partagée.
 */

type Cell = string | number | CellObject | null;

const DAY_MS = 86_400_000;

function dayFromToday(offset: number): Date {
  return new Date(Date.now() + offset * DAY_MS);
}

/** La même date, telle que l'écran l'écrit. */
function displayed(date: Date): string {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
    .format(date)
    .replace(/^1 /, "1er ");
}

/**
 * Date comme Excel la garde : un nombre de jours. Le format 14, celui d'Excel
 * par défaut, s'affiche à l'américaine et piège une lecture naïve.
 */
function excelDate(date: Date, format = "m/d/yy"): CellObject {
  return { t: "n", v: Math.floor(date.getTime() / DAY_MS) + 25_569, z: format };
}

/** Nombre qui s'affiche avec ses zéros en tête, comme un code postal. */
function zeroPadded(value: number, format: string): CellObject {
  return { t: "n", v: value, z: format };
}

async function chooseWorkbook(
  page: Page,
  sheets: Readonly<Record<string, readonly (readonly Cell[])[]>>,
  bookType: "biff8" | "xlsx" = "xlsx",
): Promise<void> {
  const workbook = utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows.map((row) => [...row])), name);
  }
  await page.getByLabel("Fichier Excel ou CSV").setInputFiles({
    name: bookType === "xlsx" ? "reprise.xlsx" : "reprise.xls",
    mimeType: "application/octet-stream",
    buffer: write(workbook, { type: "buffer", bookType }) as Buffer,
  });
}

async function openTab(page: Page, tab: string): Promise<void> {
  await page.getByRole("link", { name: "Import" }).click();
  await page.getByRole("tab", { name: tab }).click();
}

const importButton = (page: Page) => page.getByRole("button", { name: /^Importer \d/ });

test("le dispatcher reprend un parc complet en trois fichiers Excel, sans faux retard", async ({
  page,
}) => {
  const lastVisit = dayFromToday(-20);
  await signInToApp(page);

  // 1. Les clients, dont deux noms proches qui ne font qu'un.
  await openTab(page, "Clients et contacts");
  await chooseWorkbook(page, {
    Clients: [
      ["Code client", "Client", "Type", "Contact", "Téléphone"],
      ["WX-1", "Cabinet Wexelberg", "Syndic", "Inès Aubry", 612000001],
      ["WX-2", "Wexelberg SARL", "Syndic", null, null],
    ],
  });
  await page.getByTestId("customer-questions").getByLabel("C'est « Cabinet Wexelberg »").check();
  await importButton(page).click();
  await expect(page.getByTestId("import-result")).toContainText("1 client(s) créé(s)");

  // 2. Le parc, dans un ancien .xls : dates Excel et code postal à zéro.
  await page.getByRole("tab", { name: "Immeubles et appareils" }).click();
  await chooseWorkbook(
    page,
    {
      Parc: [
        ["Réf immeuble", "Immeuble", "Adresse", "CP", "Ville", "Repère", "Code appareil"].concat(
          "Dernière visite",
          "Code client",
        ),
        ...(["A", "B"] as const).map((mark) => [
          "WI-1",
          "Le Wexelberg",
          "8 rue des Forges",
          zeroPadded(1000, "00000"),
          "Bourg-en-Bresse",
          `Ascenseur ${mark}`,
          `WA-${mark}`,
          excelDate(lastVisit),
          "WX-2",
        ]),
      ],
    },
    "biff8",
  );
  await expect(page.getByTestId("import-preview")).toContainText("01000");
  await expect(page.getByTestId("import-preview")).toContainText(displayed(lastVisit));
  await expect(page.getByTestId("import-preview")).toContainText("Cabinet Wexelberg");
  await importButton(page).click();
  await expect(page.getByTestId("import-result")).toContainText("2 appareil(s) importé(s)");

  // 3. Le contrat : ancien, et dont la fin est celle de sa première période.
  await page.getByRole("tab", { name: "Contrats" }).click();
  await chooseWorkbook(page, {
    Contrats: [
      ["N° contrat", "Début", "Fin", "Réf immeuble"],
      [
        "WC-2015/42",
        excelDate(new Date("2015-03-12T00:00:00Z")),
        excelDate(new Date("2016-03-11T00:00:00Z"), "dd/mm/yyyy"),
        "WI-1",
      ],
    ],
  });
  const questions = page.getByTestId("contract-questions");
  await expect(questions).toContainText("1 contrat(s) ont une date de fin déjà passée");
  await expect(page.getByRole("button", { name: "Confirmer, sans rien ajouter" })).toBeDisabled();
  await questions.getByLabel(/^Ils sont reconduits/).check();
  await questions.getByLabel(/Type des 1 contrat/).selectOption({ label: "Étendu" });
  await expect(page.getByTestId("import-preview")).toContainText("12 mars 2015");
  await expect(page.getByTestId("import-preview")).toContainText("sans terme");
  await page.getByRole("button", { name: "Importer 1 contrat(s)" }).click();
  await expect(page.getByTestId("import-result")).toContainText("1 contrat(s) créé(s)");

  // La conformité compte depuis la vraie dernière visite : 42 jours après.
  await page.getByRole("link", { name: "Vérifier les échéances" }).click();
  const rows = page
    .getByTestId("compliance-rows")
    .getByRole("row")
    .filter({ hasText: "Le Wexelberg" });
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) {
    await expect(row).toContainText("À jour");
    await expect(row).toContainText(displayed(dayFromToday(22)));
  }

  // L'ancien numéro retrouve le contrat.
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("WC-2015/42");
  await page.getByRole("option", { name: /WC-2015\/42/ }).click();
  await expect(page.getByTestId("contract-reference")).toHaveText("WC-2015/42");
  await expect(page.getByTestId("contract-units-list").getByRole("listitem")).toHaveCount(2);
});

test("un classeur à plusieurs feuilles laisse choisir, et les lignes sont celles d'Excel", async ({
  page,
}) => {
  await signInToApp(page);
  await openTab(page, "Clients et contacts");
  await chooseWorkbook(page, {
    Notes: [["À lire avant l'import"]],
    Vide: [],
    Clients: [
      [],
      ["Client", "Type"],
      ["Gérance Yttrias", "Syndic"],
      [],
      ["Hôtel Yversoix", "Palace"],
    ],
  });

  const sheet = page.getByLabel("Feuille à importer");
  await expect(sheet.getByRole("option")).toHaveText(["Notes", "Clients"]);
  await sheet.selectOption("Clients");

  await expect(page.getByTestId("import-preview")).toContainText("Gérance Yttrias");
  await expect(page.getByTestId("import-issues")).toContainText(
    "Ligne 5 : Type de client inconnu : « Palace »",
  );
});

test("un fichier illisible le dit, et n'empêche pas d'en choisir un autre", async ({ page }) => {
  await signInToApp(page);
  await openTab(page, "Contrats");
  const choose = (name: string, content: string) =>
    page.getByLabel("Fichier Excel ou CSV").setInputFiles({
      name,
      mimeType: "application/octet-stream",
      buffer: Buffer.from(content, "latin1"),
    });

  await choose("export.xls", "<html><table><tr><td>Contrat</td></tr></table></html>");
  await expect(page.getByRole("alert")).toContainText("page web");

  await choose("abime.xlsx", "PK\x03\x04 rien de lisible");
  await expect(page.getByRole("alert")).toContainText("illisible");

  // Un CSV nommé .xls, comme en produisent d'anciens logiciels.
  await choose("contrats.xls", "N° contrat;Début;Appareil\nVW-1;01/01/2020;VW-INCONNU");
  await expect(page.getByTestId("import-issues")).toContainText("« VW-INCONNU » introuvable");
  await expect(page.getByRole("alert")).toHaveCount(0);
});
