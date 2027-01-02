import { expect, type Page, test } from "@playwright/test";
import { signInToApp } from "./support/session";

/**
 * Reprise des clients et contacts (lot L1.17, spec 015).
 *
 * Chaque test emploie **ses** noms : la suite tourne en parallèle sur une API
 * partagée, et un nom proche d'un autre test poserait une question de trop.
 */

async function openImport(page: Page, tab: string): Promise<void> {
  await page.getByRole("link", { name: "Import" }).click();
  await page.getByRole("tab", { name: tab }).click();
}

async function chooseCsv(
  page: Page,
  lines: readonly string[],
  encoding: "utf8" | "latin1" = "utf8",
): Promise<void> {
  await page.getByLabel("Fichier Excel ou CSV").setInputFiles({
    name: "reprise.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(lines.join("\r\n"), encoding),
  });
}

test("le dispatcher reprend ses clients, puis un parc déjà rattaché", async ({ page }) => {
  await signInToApp(page);
  await openImport(page, "Clients et contacts");
  await chooseCsv(page, [
    "Code client;Client;Type;Contact;Fonction;Téléphone",
    "KL-501;Cabinet Quenardel;Syndic;Irène Faure;Gestionnaire;0400000501",
    "KL-501;Cabinet Quenardel;Syndic;Noé Perrin;Comptable;",
  ]);

  await expect(page.getByTestId("import-summary")).toContainText("1 client(s) créé(s)");
  await expect(page.getByTestId("customer-questions")).toHaveCount(0);
  await page.getByRole("button", { name: "Importer 1 client(s) et 2 contact(s)" }).click();
  await expect(page.getByTestId("import-result")).toContainText("1 client(s) créé(s)");

  // Le parc ne cite que la référence : elle suffit à retrouver le client.
  await page.getByRole("tab", { name: "Immeubles et appareils" }).click();
  await chooseCsv(page, [
    "Réf immeuble;Immeuble;Adresse;CP;Ville;Repère;Code client;Gardien;Tél gardien;Code d'accès",
    "KI-77;Le Quenardel;5 rue des Glycines;51100;Reims;Ascenseur A;KL-501;Mme Sorel;600000501;Portail 9041",
  ]);
  await expect(page.getByTestId("import-preview")).toContainText("Cabinet Quenardel");
  await page.getByRole("button", { name: "Importer 1 appareil(s)" }).click();
  await expect(page.getByTestId("import-result")).toContainText("1 gardien(s) ajouté(s)");

  // La fiche client porte ses contacts, son immeuble et son ancien numéro.
  await page.getByRole("link", { name: "Clients", exact: true }).click();
  await page.getByText("Cabinet Quenardel").click();
  await expect(page.getByTestId("origin-refs")).toContainText("KL-501");
  await expect(page.getByTestId("contacts-list").getByRole("listitem")).toHaveCount(3);
  await page.getByTestId("customer-sites-list").getByRole("link", { name: "Le Quenardel" }).click();

  // La fiche immeuble dit comment entrer et qui appeler.
  const access = page.getByTestId("site-access");
  await expect(access).toContainText("Portail 9041");
  await expect(access).toContainText("Mme Sorel");
  await expect(access.getByRole("link", { name: "0600000501" })).toBeVisible();

  // Le code change : on le corrige sur place, le client reste rattaché.
  await access.getByRole("button", { name: "Modifier l'accès" }).click();
  await access.getByLabel("Codes, clés, consignes d'arrivée").fill("Portail 1111");
  await access.getByRole("button", { name: "Enregistrer" }).click();
  await expect(access).toContainText("Portail 1111");
  await expect(page.getByTestId("site-customer")).toContainText("Cabinet Quenardel");

  // L'ancien numéro retrouve l'immeuble.
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("KI-77");
  await expect(page.getByRole("option", { name: /Le Quenardel/ })).toBeVisible();
});

test("deux noms de syndic proches attendent une réponse, puis ne font qu'un client", async ({
  page,
}) => {
  await signInToApp(page);
  await openImport(page, "Clients et contacts");
  await chooseCsv(page, [
    "Code client;Client;Type",
    "RB-1;Cabinet Roubertou;Syndic",
    "RB-2;Roubertou SARL;Syndic",
  ]);

  const questions = page.getByTestId("customer-questions");
  const importButton = page.getByRole("button", { name: /^Importer/ });
  await expect(questions).toContainText("Roubertou SARL");
  await expect(importButton).toBeDisabled();

  // « Un autre client » : deux fiches seraient créées.
  await questions.getByLabel("C'est un autre client").check();
  await expect(page.getByTestId("import-summary")).toContainText("2 client(s) créé(s)");

  // On change d'avis : une seule, qui garde les deux numéros.
  await questions.getByLabel("C'est « Cabinet Roubertou »").check();
  await expect(page.getByTestId("import-summary")).toContainText("1 client(s) créé(s)");
  await expect(page.getByTestId("import-preview")).toContainText("RB-1, RB-2");
  await importButton.click();
  await expect(page.getByTestId("import-result")).toContainText("1 client(s) créé(s)");

  await page.getByRole("link", { name: "Voir les clients" }).click();
  await expect(page.getByTestId("customers-list").getByText("Roubertou")).toHaveCount(1);
});

test("un vieux fichier Windows garde ses accents, et le type manquant se choisit une fois", async ({
  page,
}) => {
  await signInToApp(page);
  await openImport(page, "Clients et contacts");
  await chooseCsv(
    page,
    ["Référence client;Client", "ZE-1;Gérance Zéphirin", "ZE-2;Hôtel Kérouédan"],
    "latin1",
  );

  await expect(page.getByTestId("import-preview")).toContainText("Gérance Zéphirin");
  await expect(page.getByTestId("import-preview")).toContainText("Hôtel Kérouédan");
  await expect(page.getByTestId("import-issues")).toContainText("2 client(s) sans type");

  await page.getByLabel(/Type des 2 client/).selectOption({ label: "Professionnel" });
  await expect(page.getByTestId("import-issues")).toHaveCount(0);
  await page.getByRole("button", { name: /^Importer 2 client/ }).click();
  await expect(page.getByTestId("import-result")).toContainText("2 client(s) créé(s)");
});
