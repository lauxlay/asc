import { expect, type Page, test } from "@playwright/test";
import { openParc, signInToApp } from "./support/session";

/**
 * Réimport d'un fichier mis à jour (lot L1.18, spec 018).
 *
 * Chaque test emploie **ses** noms : la suite tourne en parallèle sur une API
 * partagée.
 */

const HEADER = "Immeuble;Adresse;CP;Ville;Repère;Code appareil;Dernière visite;Code d'accès";

async function chooseParc(page: Page, name: string, rows: readonly string[]): Promise<void> {
  await page.getByRole("link", { name: "Import" }).click();
  await page.getByRole("tab", { name: "Immeubles et appareils" }).click();
  await page.getByLabel("Fichier Excel ou CSV").setInputFiles({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from([HEADER, ...rows].join("\r\n"), "utf8"),
  });
}

async function openSiteAccess(page: Page, site: string) {
  await openParc(page);
  await page.getByText(site).click();
  return page.getByTestId("site-access");
}

test("le dispatcher corrige une fiche, redépose le fichier mis à jour et tranche le conflit", async ({
  page,
}) => {
  const address = "7 impasse des Ardoises;49000;Angers";
  await signInToApp(page);
  await chooseParc(page, "semaine-1.csv", [
    `Le Xylophène;${address};Ascenseur A;XY-1;01/12/2026;1111`,
    `Le Xylophène;${address};Ascenseur B;XY-2;01/12/2026;1111`,
  ]);
  await page.getByRole("button", { name: "Importer 2 appareil(s)" }).click();
  await expect(page.getByTestId("import-result")).toBeVisible();

  // Le code d'accès est corrigé chez nous.
  const access = await openSiteAccess(page, "Le Xylophène");
  await access.getByRole("button", { name: "Modifier" }).click();
  await access.getByRole("textbox").fill("2222");
  await access.getByRole("button", { name: "Enregistrer" }).click();
  await expect(access).toContainText("2222");

  // La semaine suivante : une visite faite, un autre code, un appareil parti.
  const secondWeek = [`Le Xylophène;${address};Ascenseur A;XY-1;15/12/2026;3333`];
  await chooseParc(page, "semaine-2.csv", secondWeek);
  await expect(page.getByTestId("import-updates")).toContainText(
    "Ascenseur A (Le Xylophène) · Dernière visite : 1er déc. 2026 → 15 déc. 2026",
  );
  await expect(page.getByTestId("import-missing")).toContainText("Ascenseur B (Le Xylophène)");
  // L'écart de code est annoncé, mais aucun des deux codes n'est affiché.
  const comparison = page.getByTestId("import-comparison");
  await expect(page.getByTestId("import-questions")).toContainText("Le Xylophène · Code d'accès");
  await expect(comparison).not.toContainText(/2222|3333/);

  const confirm = page.getByRole("button", { name: "Confirmer la mise à jour" });
  await expect(confirm).toBeDisabled();
  await comparison.getByLabel(/^Garder la nôtre/).check();
  await confirm.click();
  await expect(page.getByTestId("import-result")).toContainText("1 fiche(s) mise(s) à jour");
  await expect(await openSiteAccess(page, "Le Xylophène")).toContainText("2222");

  // Le même fichier ne repose pas la question.
  await chooseParc(page, "semaine-2.csv", secondWeek);
  await expect(page.getByTestId("import-missing")).toBeVisible();
  await expect(page.getByTestId("import-questions")).toHaveCount(0);
  await expect(page.getByTestId("import-updates")).toHaveCount(0);
});
