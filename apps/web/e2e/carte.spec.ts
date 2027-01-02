import { expect, type Page, test } from "@playwright/test";
import { openParc, signInToApp } from "./support/session";

/**
 * Carte des appareils (lot L1.19, spec 019).
 *
 * Le service d'adresses est simulé (`support/fake-geocoder.mjs`), et le fond de
 * carte remplacé par une page vide : rien ne part vers l'IGN.
 */

const IGN = "https://data.geopf.fr/**";

async function withEmptyBackground(page: Page): Promise<void> {
  await page.route(IGN, (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
}

async function importParc(page: Page, rows: readonly string[]): Promise<void> {
  await page.getByRole("link", { name: "Import" }).click();
  await page.getByRole("tab", { name: "Immeubles et appareils" }).click();
  await page.getByLabel("Fichier Excel ou CSV").setInputFiles({
    name: "carte.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      ["Immeuble;Adresse;CP;Ville;Repère;Quinquennal", ...rows].join("\r\n"),
      "utf8",
    ),
  });
  await page.getByRole("button", { name: `Importer ${rows.length} appareil(s)` }).click();
  await expect(page.getByTestId("import-result")).toBeVisible();
}

test("le dispatcher importe un parc, place l'introuvable et retrouve les retards sur la carte", async ({
  page,
}) => {
  await withEmptyBackground(page);
  await signInToApp(page);
  await importParc(page, [
    "Cartographe Nord;3 rue du Compas;69004;Lyon;Ascenseur A;01/02/2015",
    "Cartographe Sud;9 rue de la Boussole;69007;Lyon;Ascenseur A;01/12/2026",
    "Cartographe Perdu;1 chemin introuvable;69009;Lyon;Ascenseur A;01/02/2015",
  ]);

  // L'immeuble sans position ne disparaît pas : il est compté et listé.
  await page.getByRole("link", { name: "Carte" }).click();
  const rowOf = (name: string) => page.getByTestId("map-rows").getByRole("row", { name });
  await expect(rowOf("Cartographe Nord")).toContainText("Placé");
  await expect(rowOf("Cartographe Perdu")).toContainText("Introuvable");
  await page
    .getByTestId("locations-to-fix")
    .getByRole("button", { name: /^Introuvable/ })
    .click();
  await expect(rowOf("Cartographe Nord")).toHaveCount(0);

  // Placé à la main, au clavier.
  await page.getByRole("link", { name: "Cartographe Perdu" }).click();
  const location = page.getByTestId("site-location");
  await location.getByRole("button", { name: "Placer à la main" }).click();
  const save = location.getByRole("button", { name: "Enregistrer la position" });
  await expect(save).toBeDisabled();
  await location.getByLabel("Latitude, longitude").fill("45.85, 4.95");
  await save.click();
  await expect(page.getByTestId("location-status")).toHaveText("Placé");
  await expect(location).toContainText("Placé à la main");

  // Seuls les retards restent, sur la carte comme dans la liste.
  await location.getByRole("link", { name: "Voir sur la carte" }).click();
  await expect(page.getByTestId("map-selection")).toContainText("Cartographe Perdu");
  await page.getByRole("button", { name: "En retard", exact: true }).click();
  await expect(rowOf("Cartographe Sud")).toHaveCount(0);
  await expect(rowOf("Cartographe Nord")).toContainText("En retard");

  // Le filtre est dans l'adresse de la page : il survit au rechargement.
  await page.reload();
  await expect(page.getByRole("button", { name: "En retard", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Une fiche s'ouvre depuis le repère.
  await page.getByRole("button", { name: "Montrer Cartographe Nord sur la carte" }).click();
  const pin = page.getByRole("button", { name: /^Cartographe Nord : 1 appareil, En retard/ });
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await pin.click();
  await page.getByTestId("map-selection").getByRole("link", { name: "Cartographe Nord" }).click();
  await expect(page.getByTestId("site-name")).toHaveText("Cartographe Nord");
});

test("un portail a sa propre position, posée d'un clic sur la carte", async ({ page }) => {
  await withEmptyBackground(page);
  await signInToApp(page);
  await openParc(page);
  await page.getByText("Résidence Les Tilleuls").click();
  await expect(page.getByTestId("location-status")).toHaveText("Placé");

  await page.getByRole("button", { name: "Placer Portail parking sur la carte" }).click();
  const coordinates = page.getByLabel("Latitude, longitude");
  const before = await coordinates.inputValue();
  await page.locator(".maplibregl-canvas").click({ position: { x: 60, y: 60 } });
  await expect(coordinates).not.toHaveValue(before);
  await page.getByRole("button", { name: "Enregistrer la position" }).click();
  await expect(page.getByTestId("units-list")).toContainText("Position : la sienne");

  await page.getByRole("button", { name: "Ramener Portail parking" }).click();
  await expect(page.getByTestId("units-list")).toContainText("Position : celle de l'immeuble");
});

test("sans fond de carte, les repères et la liste restent", async ({ page }) => {
  await page.route(IGN, (route) => route.abort());
  await signInToApp(page);
  await page.getByRole("link", { name: "Carte" }).click();
  await expect(page.getByText("Le fond de carte ne répond pas")).toBeVisible();
  await page.getByRole("button", { name: "Montrer Résidence Les Tilleuls sur la carte" }).click();
  await expect(page.getByTestId("map-selection")).toContainText("Ascenseur A");
  await expect(
    page.getByRole("button", { name: /^Résidence Les Tilleuls :/ }).first(),
  ).toBeVisible();
});
