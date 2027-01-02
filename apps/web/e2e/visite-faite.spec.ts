import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { openParc, signInToApp } from "./support/session";

/**
 * Une visite faite remet la conformité à jour (lot L1.13, spec 014).
 *
 * Deux promesses : le rouge s'éteint quand le travail est fait, et un parc
 * repris n'arrive pas en retard à tort.
 */

function unique(prefix: string): string {
  return `${prefix}${randomUUID().replaceAll("-", "").slice(0, 10)}`;
}

function daysFromToday(offset: number): string {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}

/** La même date, telle que l'écran l'écrit. */
function displayed(day: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
    .format(new Date(`${day}T00:00:00Z`))
    .replace(/^1 /, "1er ");
}

/** Crée un contrat ancien et y lie l'appareil `label` (« Immeuble — Repère »). */
async function coverUnit(page: Page, label: string, startedDaysAgo: number): Promise<void> {
  const reference = unique("CT-");
  await page.getByRole("link", { name: "Contrats", exact: true }).click();
  await page.getByRole("button", { name: "Nouveau contrat" }).click();
  await page.getByLabel("Numéro de contrat").fill(reference);
  await page.getByLabel("Prise d'effet").fill(daysFromToday(-startedDaysAgo));
  await page.getByRole("button", { name: "Créer le contrat" }).click();
  await page.getByText(reference, { exact: true }).click();
  await page.getByLabel("Lier un appareil").selectOption({ label });
  await page.getByRole("button", { name: "Lier" }).click();
  await expect(page.getByTestId("contract-units-list").getByRole("listitem")).toHaveCount(1);
}

async function openCompliance(page: Page, siteName: string) {
  await page.getByRole("link", { name: "Conformité" }).click();
  await expect(page.getByRole("heading", { name: "Conformité" })).toBeVisible();
  return page.getByTestId("compliance-rows").getByRole("row").filter({ hasText: siteName });
}

async function createSiteWithUnit(page: Page, siteName: string): Promise<void> {
  await openParc(page);
  await page.getByRole("button", { name: "Nouveau site" }).click();
  await page.getByLabel("Nom de l'immeuble").fill(siteName);
  await page.getByLabel("Adresse", { exact: true }).fill(unique("rue des Capucins "));
  await page.getByLabel("Code postal").fill("51100");
  await page.getByLabel("Ville").fill("Reims");
  await page.getByRole("button", { name: "Créer le site" }).click();
  await page.getByText(siteName, { exact: true }).click();
  await page.getByRole("button", { name: "Ajouter un appareil" }).click();
  await page.getByLabel("Repère").fill("Ascenseur A");
  await page.getByRole("button", { name: "Ajouter l'appareil" }).click();
  await expect(page.getByTestId("units-list").getByText("Ascenseur A")).toBeVisible();
}

test("clôturer une visite en retard remet l'appareil à jour", async ({ page }) => {
  const siteName = unique("Résidence Vesle ");

  await signInToApp(page);
  await createSiteWithUnit(page, siteName);
  await coverUnit(page, `${siteName} — Ascenseur A`, 50);
  await expect(await openCompliance(page, siteName)).toContainText("En retard");

  // La visite en retard attend au planning ; on la retrouve par sa référence.
  await page.getByRole("link", { name: "Planning" }).click();
  const card = page
    .getByTestId("planning-backlog")
    .locator('[data-testid="planning-card"]', { hasText: siteName })
    .first();
  await expect(card).toContainText("Visite en retard");
  const reference = (await card.getAttribute("data-reference")) ?? "";

  await page.getByRole("link", { name: "OT", exact: true }).click();
  await page.getByRole("link", { name: reference }).click();
  await page.getByRole("button", { name: "En cours" }).click();
  await page.getByRole("button", { name: "Clôturé" }).click();

  // Aujourd'hui par défaut ; la visite a en fait eu lieu avant-hier.
  const day = page.getByLabel("Date de la visite");
  await expect(day).toHaveValue(daysFromToday(0));
  await day.fill(daysFromToday(-2));
  await page.getByRole("button", { name: "Clôturer la visite" }).click();
  await expect(page.getByTestId("visit-completed-on")).toContainText(displayed(daysFromToday(-2)));

  const row = await openCompliance(page, siteName);
  await expect(row).toContainText("À jour");
  await expect(row).toContainText(displayed(daysFromToday(-2)));
  await expect(row).toContainText(displayed(daysFromToday(40)));

  // Le planning suit : plus rien en retard, la suivante est à cinq semaines.
  await page.getByRole("link", { name: "Planning" }).click();
  await expect(card).not.toContainText("en retard");
  await expect(card).not.toHaveAttribute("data-reference", reference);
});

test("une date de visite mal saisie se corrige", async ({ page }) => {
  const siteName = unique("Résidence Porte ");

  await signInToApp(page);
  await createSiteWithUnit(page, siteName);
  await coverUnit(page, `${siteName} — Ascenseur A`, 50);
  await page.getByRole("link", { name: "Planning" }).click();
  const reference =
    (await page
      .getByTestId("planning-backlog")
      .locator('[data-testid="planning-card"]', { hasText: siteName })
      .first()
      .getAttribute("data-reference")) ?? "";
  await page.getByRole("link", { name: "OT", exact: true }).click();
  await page.getByRole("link", { name: reference }).click();
  await page.getByRole("button", { name: "En cours" }).click();
  await page.getByRole("button", { name: "Clôturé" }).click();
  await page.getByRole("button", { name: "Clôturer la visite" }).click();

  await page.getByRole("button", { name: "Corriger la date" }).click();
  await page.getByLabel("Date de la visite").fill(daysFromToday(-45));
  await page.getByRole("button", { name: "Enregistrer la date" }).click();
  await expect(page.getByTestId("visit-completed-on")).toContainText(displayed(daysFromToday(-45)));

  // Faite il y a 45 jours, et non aujourd'hui : l'appareil est bien en retard.
  await expect(await openCompliance(page, siteName)).toContainText("En retard");
});

test("un parc importé avec ses dernières visites n'a aucun faux retard", async ({ page }) => {
  const siteName = unique("Résidence Reprise ");

  await signInToApp(page);
  await page.getByRole("link", { name: "Import" }).click();
  await page.getByLabel("Fichier Excel ou CSV").setInputFiles({
    name: "parc.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Immeuble;Adresse;CP;Ville;N° appareil;Dernière visite",
        `${siteName};${unique("quai ")};51100;Reims;Ascenseur A;${daysFromToday(-12)}`,
      ].join("\n"),
      "utf8",
    ),
  });
  // La colonne est devinée, et l'aperçu montre la date comprise.
  await expect(page.getByTestId("import-preview")).toContainText(displayed(daysFromToday(-12)));
  await page.getByRole("button", { name: "Importer 1 appareil(s)" }).click();
  await expect(page.getByTestId("import-result")).toBeVisible();

  // Contrat vieux de plus d'un an : sans la date, il serait très en retard.
  await coverUnit(page, `${siteName} — Ascenseur A`, 400);

  const row = await openCompliance(page, siteName);
  await expect(row).toContainText("À jour");
  await expect(row).toContainText(displayed(daysFromToday(30)));
});

test("la dernière visite se renseigne aussi sur la fiche", async ({ page }) => {
  const siteName = unique("Résidence Fiche ");

  await signInToApp(page);
  await createSiteWithUnit(page, siteName);
  await coverUnit(page, `${siteName} — Ascenseur A`, 400);
  const row = await openCompliance(page, siteName);
  await expect(row).toContainText("En retard");

  await row.getByRole("link", { name: siteName }).click();
  await page.getByRole("button", { name: /^Renseigner la dernière visite/ }).click();
  await page.getByLabel("Date de la dernière visite").fill(daysFromToday(-5));
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByTestId("units-list")).toContainText(displayed(daysFromToday(-5)));

  await expect(await openCompliance(page, siteName)).toContainText("À jour");
});
