import { expect, type Page, test } from "@playwright/test";
import { openParc, signInToApp } from "./support/session";

/**
 * Journal des imports et annulation (lot L1.18, spec 017).
 *
 * Chaque test emploie **ses** noms et ses fichiers : la suite tourne en
 * parallèle sur une API partagée, et le journal montre les imports de tous.
 */

async function importCsv(
  page: Page,
  tab: string,
  name: string,
  lines: readonly string[],
): Promise<void> {
  await page.getByRole("link", { name: "Import" }).click();
  await page.getByRole("tab", { name: tab }).click();
  await page.getByLabel("Fichier Excel ou CSV").setInputFiles({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from(lines.join("\r\n"), "utf8"),
  });
  await page.getByRole("button", { name: /^Importer \d/ }).click();
  await expect(page.getByTestId("import-result")).toBeVisible();
}

/** La ligne du journal qui porte ce fichier. */
async function openHistory(page: Page, fileName: string) {
  await page.getByRole("link", { name: "Import" }).click();
  await page.getByRole("tab", { name: "Historique" }).click();
  return page
    .getByTestId("import-runs")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: fileName, exact: true }) });
}

test("le dispatcher annule un import qui n'a pas servi, et retrouve son parc d'avant", async ({
  page,
}) => {
  await signInToApp(page);
  await importCsv(page, "Immeubles et appareils", "mauvais-parc.csv", [
    "Immeuble;Adresse;CP;Ville;Repère",
    "Le Zirconia;4 rue des Lilas;59000;Lille;Ascenseur A",
    "Le Zirconia;4 rue des Lilas;59000;Lille;Ascenseur B",
  ]);
  await openParc(page);
  await expect(page.getByText("Le Zirconia").first()).toBeVisible();

  const run = await openHistory(page, "mauvais-parc.csv");
  await expect(run).toContainText("Créés : 1 immeuble(s), 2 appareil(s)");
  await run.getByRole("button", { name: "Annuler cet import" }).click();
  await expect(run.getByTestId("import-cancellation")).toContainText(
    "Seront supprimés définitivement : 1 immeuble(s), 2 appareil(s).",
  );

  // Renoncer ne touche à rien.
  await run.getByRole("button", { name: "Garder l'import" }).click();
  await expect(run.getByTestId("import-cancellation")).toHaveCount(0);

  await run.getByRole("button", { name: "Annuler cet import" }).click();
  await run.getByRole("button", { name: "Confirmer l'annulation" }).click();
  await expect(run).toContainText("Annulé le");
  await expect(run.getByRole("button")).toHaveCount(0);

  await openParc(page);
  await expect(page.getByTestId("sites-list").getByRole("listitem").first()).toBeVisible();
  await expect(page.getByText("Le Zirconia")).toHaveCount(0);
});

test("un import qui a servi refuse, et dit pourquoi", async ({ page }) => {
  await signInToApp(page);
  await importCsv(page, "Clients et contacts", "clients-zephirin.csv", [
    "Code client;Client;Type",
    "ZP-1;Régie Zéphirin;Syndic",
  ]);
  await importCsv(page, "Immeubles et appareils", "parc-zephirin.csv", [
    "Immeuble;Adresse;CP;Ville;Repère;Code client",
    "Le Zéphirin;9 rue du Port;44000;Nantes;Portail Sud;ZP-1",
  ]);

  // Le parc s'appuie sur les clients : il faut l'annuler d'abord.
  const customers = await openHistory(page, "clients-zephirin.csv");
  await customers.getByRole("button", { name: "Annuler cet import" }).click();
  const detail = customers.getByTestId("import-cancellation");
  await expect(detail).toContainText("ne peut pas être annulé");
  await expect(detail).toContainText("Annulez d'abord l'import « parc-zephirin.csv »");
  await expect(detail.getByRole("button", { name: "Confirmer l'annulation" })).toHaveCount(0);

  // Dans l'ordre inverse, tout s'annule.
  const parc = await openHistory(page, "parc-zephirin.csv");
  await parc.getByRole("button", { name: "Annuler cet import" }).click();
  await parc.getByRole("button", { name: "Confirmer l'annulation" }).click();
  await expect(parc).toContainText("Annulé le");
  await customers.getByRole("button", { name: "Annuler cet import" }).click();
  await expect(detail).toContainText("Seront supprimés définitivement : 1 client(s).");
  await customers.getByRole("button", { name: "Confirmer l'annulation" }).click();
  await expect(customers).toContainText("Annulé le");
});
