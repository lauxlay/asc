import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { openParc, signInToApp } from "./support/session";

/**
 * Portails (lot L1.10, spec 011).
 *
 * Le parcours métier : le prestataire reprend une résidence dont il entretient
 * aussi le portail. Il le déclare, le met sous contrat, et le produit applique
 * les règles du portail — pas celles de l'ascenseur.
 */

const PORTAIL = "Portail parking";

async function createSiteWithGate(page: Page, siteName: string): Promise<void> {
  await openParc(page);
  await page.getByRole("button", { name: "Nouveau site" }).click();
  await page.getByLabel("Nom de l'immeuble").fill(siteName);
  await page.getByLabel("Adresse", { exact: true }).fill(`${siteName}, rue du Port`);
  await page.getByLabel("Code postal").fill("35000");
  await page.getByLabel("Ville").fill("Rennes");
  await page.getByRole("button", { name: "Créer le site" }).click();

  await page.getByText(siteName, { exact: true }).click();
  await expect(page.getByTestId("site-name")).toHaveText(siteName);
  await page.getByRole("button", { name: "Ajouter un appareil" }).click();
  await page.getByLabel("Type", { exact: true }).selectOption({ label: "Portail" });
  await page.getByLabel("Repère").fill(PORTAIL);
  await page.getByRole("button", { name: "Ajouter l'appareil" }).click();
  await expect(page.getByTestId("units-list").getByText(PORTAIL)).toBeVisible();
}

test("un portail sous contrat suit ses propres règles", async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const siteName = `Résidence Vilaine ${suffix}`;
  const contract = `CT-PORTAIL-${suffix}`;

  await signInToApp(page);
  await createSiteWithGate(page, siteName);
  // Pas de quinquennal pour un portail : la fiche n'en parle pas.
  await expect(page.getByText("Dernier quinquennal")).toHaveCount(0);

  await page.getByRole("link", { name: "Contrats", exact: true }).click();
  await page.getByRole("button", { name: "Nouveau contrat" }).click();
  await page.getByLabel("Numéro de contrat").fill(contract);
  await page.getByLabel("Prise d'effet").fill(new Date().toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Créer le contrat" }).click();
  await page.getByText(contract, { exact: true }).click();
  await page.getByLabel("Lier un appareil").selectOption({ label: `${siteName} — ${PORTAIL}` });
  await page.getByRole("button", { name: "Lier" }).click();

  // Deux visites par an, là où un ascenseur en aurait dix.
  await expect(page.getByText("2 visites au planning")).toBeVisible();
  await expect(page.getByTestId("deadlines-list")).toContainText("Visite semestrielle");

  await page.getByRole("link", { name: "Conformité" }).click();
  await page.getByRole("button", { name: "Portails" }).click();
  const row = page.getByTestId("compliance-rows").getByRole("row").filter({ hasText: siteName });
  await expect(row).toContainText("À jour");
  await expect(row).toContainText("Sans objet");

  await page.getByRole("button", { name: "Ascenseurs" }).click();
  await expect(row).toHaveCount(0);
});

test("« personne bloquée » n'est pas proposé pour un portail", async ({ page }) => {
  const siteName = `Résidence Rance ${randomUUID().slice(0, 8)}`;

  await signInToApp(page);
  await createSiteWithGate(page, siteName);

  await page.goto("/ot/nouveau");
  await page.getByLabel("Immeuble ou adresse").fill(siteName);
  await page.getByTestId("unit-choices").getByRole("button", { name: PORTAIL }).click();

  const priority = page.getByLabel("Criticité");
  await expect(priority.getByRole("option")).toHaveText(["Urgent", "Normal"]);

  await priority.selectOption("urgent");
  await page.getByLabel("Description").fill("Portail bloqué ouvert");
  await page.getByRole("button", { name: "Créer l'OT" }).click();

  await expect(page.getByText("Portail bloqué ouvert")).toBeVisible();
});
