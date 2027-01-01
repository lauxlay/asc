import { expect, test } from "@playwright/test";

/**
 * Page de présentation publique (spec 012).
 *
 * Elle est servie par la même image que le back-office sans en faire partie :
 * le risque est que l'un masque l'autre, sur le réseau ou par le service worker.
 */

test("un visiteur lit la présentation puis rejoint l'application", async ({ page }) => {
  await page.goto("/presentation/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("portails");

  const capture = page.getByRole("img", { name: /Planning de la semaine/ });
  await capture.scrollIntoViewIfNeeded();
  await expect
    .poll(() => capture.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);

  await page.getByRole("link", { name: "Se connecter" }).click();
  await expect(page.getByLabel("Mot de passe")).toBeVisible();
});

test("la présentation reste accessible une fois l'application installée", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);

  await page.goto("/presentation/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("portails");
});

test("la présentation tient sur un téléphone sans défilement horizontal", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/presentation/");

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});
