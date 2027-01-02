import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { openParc, signInToApp } from "./support/session";

/**
 * Équipe et secteurs (lot L1.20, spec 020) : reprendre l'équipe d'un fichier,
 * ouvrir un compte, et retrouver le bon technicien sur l'immeuble et au planning.
 *
 * Noms et code postal tirés au hasard : l'API est partagée entre les tests, et
 * un code postal n'appartient qu'à un secteur.
 */

const PASSWORD = "mot-de-passe-initial-2027";

test("le patron importe son équipe, et le technicien du secteur est proposé", async ({ page }) => {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 8);
  const postalCode = String(10_000 + Math.floor(Math.random() * 80_000));
  const hugo = `Hugo Essai${suffix}`;
  const north = `Nord ${suffix}`;
  const siteName = `Résidence ${suffix}`;

  await signInToApp(page);

  // Quatre techniciens, dont un avec deux habilitations sur deux lignes.
  await page.getByRole("link", { name: "Import", exact: true }).click();
  await page.getByRole("tab", { name: "Équipe" }).click();
  await page.getByLabel("Fichier Excel ou CSV").setInputFiles({
    name: "equipe.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Matricule;Nom;Prénom;Téléphone;Secteur;Jours travaillés;Habilitation;Date de fin",
        `A${suffix};Essai${suffix};Hugo;0600000001;${north};lun-ven;H1V;31/12/2020`,
        `A${suffix};Essai${suffix};Hugo;0600000001;${north};lun-ven;B2V;`,
        `B${suffix};Brun${suffix};Léa;0600000002;Sud ${suffix};lun-jeu;;`,
        `C${suffix};Roy${suffix};Paul;0600000003;Sud ${suffix};LMMJV;;`,
        `D${suffix};Petit${suffix};Ines;;;;;`,
      ].join("\r\n"),
      "utf8",
    ),
  });
  await expect(page.getByTestId("import-preview")).toContainText("lundi au jeudi");
  await page.getByRole("button", { name: "Importer 4 personne(s)" }).click();
  await expect(page.getByTestId("import-result")).toContainText(
    "4 personne(s) ajoutée(s), 2 secteur(s) créé(s)",
  );

  // Une habilitation périmée se voit avant d'ouvrir la moindre fiche.
  await page.getByRole("link", { name: "Voir l'équipe" }).click();
  await expect(page.getByTestId("qualification-alerts")).toContainText(
    `${hugo} : H1V, périmée, valable jusqu'au 31 déc. 2020`,
  );
  await expect(page.getByRole("row", { name: hugo })).toContainText("Sans compte");

  // Compte ouvert et habilitation renouvelée depuis la fiche.
  await page.getByRole("row", { name: hugo }).getByRole("link", { name: hugo }).click();
  const email = `hugo${suffix}@ascenseur.test`;
  const account = page.getByTestId("open-account");
  await account.getByLabel("E-mail de connexion").fill(email);
  await account.getByLabel("Mot de passe initial").fill(PASSWORD);
  await account.getByRole("button", { name: "Ouvrir le compte" }).click();
  await expect(account).toHaveCount(0);
  const profile = page.getByTestId("member-profile");
  await profile.getByLabel("Date de fin").last().fill("2099-12-31");
  await profile.getByRole("button", { name: "Enregistrer la fiche" }).click();
  await expect(profile.getByRole("status")).toHaveText("Fiche enregistrée.");
  await expect(profile).not.toContainText("périmée");

  // Un immeuble, avec une panne à confier.
  await openParc(page);
  await page.getByRole("button", { name: "Nouveau site" }).click();
  await page.getByLabel("Nom de l'immeuble").fill(siteName);
  await page.getByLabel("Adresse", { exact: true }).fill(`1 rue ${suffix}`);
  await page.getByLabel("Code postal").fill(postalCode);
  await page.getByLabel("Ville").fill("Testville");
  await page.getByRole("button", { name: "Créer le site" }).click();
  await page.getByText(siteName, { exact: true }).click();
  const technician = page.getByTestId("site-technician");
  await expect(technician).toContainText(`Le code postal ${postalCode} n'a pas de secteur.`);
  await page.getByRole("button", { name: "Ajouter un appareil" }).click();
  await page.getByLabel("Repère").fill("Ascenseur A");
  await page.getByRole("button", { name: "Ajouter l'appareil" }).click();
  await expect(page.getByTestId("units-list")).toContainText("Ascenseur A");
  const siteUrl = page.url();

  await page.getByRole("link", { name: "OT", exact: true }).click();
  await page.getByRole("link", { name: "Nouvel OT" }).click();
  await page.getByLabel("Immeuble ou adresse").fill(siteName);
  await page
    .getByTestId("unit-choices")
    .getByRole("button", { name: "Ascenseur A", exact: true })
    .click();
  await page.getByLabel("Description").fill("Bruit anormal");
  await page.getByRole("button", { name: "Créer l'OT" }).click();
  await expect(page.getByTestId("work-order-reference")).toHaveText(/^OT-/);

  // Le code postal entre dans le secteur, l'immeuble suit.
  await page.getByRole("link", { name: "Équipe", exact: true }).click();
  await page.getByRole("button", { name: `Modifier le secteur ${north}` }).click();
  await page.getByLabel("Codes postaux").fill(postalCode);
  await page.getByRole("button", { name: "Enregistrer le secteur" }).click();
  await expect(
    page.getByTestId("sectors").getByRole("listitem").filter({ hasText: north }),
  ).toContainText(postalCode);

  await page.goto(siteUrl);
  await expect(technician).toContainText(`Proposé : ${hugo}, seul technicien du secteur ${north}.`);
  await page.goto("/?semaine=2027-09-13");
  const card = page.getByTestId("planning-backlog").getByTestId("planning-card");
  await expect(card.filter({ hasText: siteName })).toContainText(`Proposé : ${hugo}`);
  await expect(
    page.getByRole("cell", { name: `${hugo}, sam. 18 sept., jour non travaillé` }),
  ).toBeAttached();

  // Un technicien choisi passe devant celui du secteur.
  await page.goto(siteUrl);
  await technician.getByRole("button", { name: "Choisir un technicien" }).click();
  await technician.getByLabel("Technicien").selectOption({ label: `Ines Petit${suffix}` });
  await technician.getByRole("button", { name: "Enregistrer le technicien" }).click();
  await expect(technician).toContainText(`Ines Petit${suffix}`);
  await expect(technician).not.toContainText("Proposé");

  // Le compte ouvert sert vraiment.
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mot de passe").fill(PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByTestId("session-email")).toHaveText(email);
});

test("qui ne va plus sur le terrain quitte le planning, sans perdre son compte", async ({
  page,
}) => {
  const name = `Tech${randomUUID().slice(0, 8)}`;
  await signInToApp(page);
  await page.goto("/utilisateurs");
  await expect(page).toHaveURL(/\/equipe$/);
  await page.getByRole("button", { name: "Ajouter une personne" }).click();
  await page.getByLabel("Nom", { exact: true }).fill(name);
  await page.getByLabel("Email").fill(`${name.toLowerCase()}@ascenseur.test`);
  await page.getByLabel("Mot de passe initial").fill(PASSWORD);
  await page.getByRole("button", { name: "Créer la personne" }).click();

  await page.getByRole("link", { name }).click();
  await page.getByLabel(/^Intervient sur le terrain/).uncheck();
  await page.getByRole("button", { name: "Enregistrer la fiche" }).click();
  await expect(page.getByRole("status")).toHaveText("Fiche enregistrée.");

  await page.goto("/?semaine=2027-09-13");
  await expect(page.getByRole("rowheader", { name: "Marc Vidal", exact: true })).toBeVisible();
  await expect(page.getByRole("rowheader", { name })).toHaveCount(0);
  await page.getByRole("link", { name: "Équipe", exact: true }).click();
  await expect(page.getByRole("row", { name })).toContainText("hors planning");
  await expect(page.getByRole("row", { name })).toContainText("Actif");
});
