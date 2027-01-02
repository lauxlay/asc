import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonCustomerRepository } from "../modules/customers/json-customer.repository.js";
import { JsonSiteRepository } from "../modules/sites/json-site.repository.js";
import { JsonUnitRepository } from "../modules/units/json-unit.repository.js";
import { JsonUserRepository } from "../modules/users/json-user.repository.js";
import { JsonWorkOrderRepository } from "../modules/work-orders/json-work-order.repository.js";
import { CURRENT_SCHEMA_VERSION, JsonCollectionStore } from "./json-collection-store.js";

/**
 * Lecture des fichiers écrits par une version antérieure.
 *
 * Le volume `data/` survit aux déploiements (ADR-002) : chaque champ ajouté à
 * une entité doit rester lisible sur le stock existant, sinon l'API ne
 * redémarre plus après la mise à jour. Ces tests figent cette garantie — ils
 * échoueraient au premier champ obligatoire ajouté sans valeur par défaut.
 */

const TENANT = "default";

let rootDir: string;
let store: JsonCollectionStore;

async function writeLegacyCollection(collection: string, items: unknown[]): Promise<void> {
  const tenantDir = join(rootDir, TENANT);
  await mkdir(tenantDir, { recursive: true });
  await writeFile(
    join(tenantDir, `${collection}.json`),
    JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, items }),
    "utf8",
  );
}

beforeEach(async () => {
  rootDir = await mkdtemp(join(tmpdir(), "asc-legacy-"));
  store = new JsonCollectionStore(rootDir);
});

afterEach(async () => {
  await rm(rootDir, { recursive: true, force: true });
});

describe("sites écrits avant le lot L1.2", () => {
  it("se lisent sans customerId, rattachés à personne", async () => {
    await writeLegacyCollection("sites", [
      {
        id: "site-1",
        tenantId: TENANT,
        name: "Résidence Les Tilleuls",
        addressLine: "12 rue des Lilas",
        postalCode: "69003",
        city: "Lyon",
      },
    ]);

    const site = await new JsonSiteRepository(store).findById(TENANT, "site-1");

    expect(site?.customerId).toBeNull();
    expect(site?.name).toBe("Résidence Les Tilleuls");
  });
});

describe("fiches écrites avant le lot L1.17", () => {
  it("se lisent sans référence d'origine ni accès", async () => {
    await writeLegacyCollection("customers", [
      { id: "customer-1", tenantId: TENANT, name: "Cabinet Dupont", type: "managing_agent" },
    ]);
    await writeLegacyCollection("sites", [
      {
        id: "site-1",
        tenantId: TENANT,
        customerId: "customer-1",
        name: "Résidence Les Tilleuls",
        addressLine: "12 rue des Lilas",
        postalCode: "69003",
        city: "Lyon",
      },
    ]);

    const customer = await new JsonCustomerRepository(store).findById(TENANT, "customer-1");
    const site = await new JsonSiteRepository(store).findById(TENANT, "site-1");

    expect(customer?.originRefs).toStrictEqual([]);
    expect(site?.originRefs).toStrictEqual([]);
    expect(site?.accessInfo).toBeNull();
  });
});

describe("appareils écrits avant le lot L1.1", () => {
  it("se lisent sans reference, avec un repère visiblement provisoire", async () => {
    await writeLegacyCollection("units", [
      {
        id: "unit-1",
        tenantId: TENANT,
        siteId: "site-1",
        commissionedOn: "2015-06-01",
        lastStatutoryInspectionOn: null,
      },
    ]);

    const unit = await new JsonUnitRepository(store).findById(TENANT, "unit-1");

    expect(unit?.reference).toBe("Sans repère");
    // Avant le lot L1.10, tout appareil était un ascenseur (spec 011, R6).
    expect(unit?.equipmentType).toBe("elevator");
    expect(unit?.commissionedOn).toBe("2015-06-01");
  });

  it("réécrit le champ manquant dès la première sauvegarde", async () => {
    await writeLegacyCollection("units", [
      {
        id: "unit-1",
        tenantId: TENANT,
        siteId: "site-1",
        commissionedOn: null,
        lastStatutoryInspectionOn: null,
      },
    ]);
    const units = new JsonUnitRepository(store);

    const legacy = await units.findById(TENANT, "unit-1");
    expect(legacy).not.toBeNull();
    if (legacy !== null) {
      await units.save({ ...legacy, reference: "Ascenseur A" });
    }

    expect((await units.findById(TENANT, "unit-1"))?.reference).toBe("Ascenseur A");
  });
});

describe("utilisateurs écrits avant le lot L1.7", () => {
  it("se lisent sans name ni active : nom provisoire, compte ouvert", async () => {
    await writeLegacyCollection("users", [
      {
        id: "user-1",
        tenantId: TENANT,
        email: "dispatcher@ascenseur.test",
        role: "dispatcher",
        passwordHash: "scrypt$32768$8$1$sel$empreinte",
      },
    ]);

    const user = await new JsonUserRepository(store).findById(TENANT, "user-1");

    expect(user?.name).toBe("Sans nom");
    // Actif par défaut : la mise à jour ne doit verrouiller personne dehors.
    expect(user?.active).toBe(true);
  });

  it("laisse le compte se connecter — donc `findByEmail` reste opérant", async () => {
    await writeLegacyCollection("users", [
      {
        id: "user-1",
        tenantId: TENANT,
        email: "dispatcher@ascenseur.test",
        role: "dispatcher",
        passwordHash: "scrypt$32768$8$1$sel$empreinte",
      },
    ]);

    const user = await new JsonUserRepository(store).findByEmail(
      TENANT,
      "Dispatcher@Ascenseur.test",
    );

    expect(user?.id).toBe("user-1");
  });
});

describe("fiches écrites avant le lot L1.20", () => {
  it("gardent leur ligne au planning et leur compte, sans technicien habituel", async () => {
    await writeLegacyCollection("users", [
      {
        id: "user-1",
        tenantId: TENANT,
        email: "dispatcher@ascenseur.test",
        name: "Claire Dupont",
        role: "dispatcher",
        active: true,
        passwordHash: "scrypt$32768$8$1$sel$empreinte",
      },
    ]);
    await writeLegacyCollection("sites", [
      {
        id: "site-1",
        tenantId: TENANT,
        name: "Résidence Les Tilleuls",
        addressLine: "12 rue des Lilas",
        postalCode: "69003",
        city: "Lyon",
      },
    ]);

    const user = await new JsonUserRepository(store).findById(TENANT, "user-1");
    const site = await new JsonSiteRepository(store).findById(TENANT, "site-1");

    expect(user).toMatchObject({
      isFieldWorker: true,
      phone: null,
      sectorIds: [],
      workingDays: [],
      qualifications: [],
    });
    expect(user?.passwordHash).not.toBeNull();
    expect(site?.usualTechnicianId).toBeNull();
  });
});

describe("ordres de travail écrits avant le lot L1.7", () => {
  it("se lisent sans assignee ni scheduledOn, c'est-à-dire non planifiés", async () => {
    await writeLegacyCollection("work_orders", [
      {
        id: "wo-1",
        tenantId: TENANT,
        reference: "OT-2026-00001",
        type: "breakdown",
        status: "new",
        priority: "normal",
        unitId: "unit-1",
        summary: "Cabine bloquée au 3e",
        onSiteContact: null,
        followUpOf: null,
        reportCount: 1,
        reportedAt: "2026-08-13T08:00:00.000Z",
        lastReportedAt: "2026-08-13T08:00:00.000Z",
        entrapment: null,
      },
    ]);

    const workOrder = await new JsonWorkOrderRepository(store).findById(TENANT, "wo-1");

    expect(workOrder?.assignee).toBeNull();
    expect(workOrder?.scheduledOn).toBeNull();
    expect(workOrder?.reference).toBe("OT-2026-00001");
  });
});

describe("ordres de travail écrits avant le lot L1.8", () => {
  it("se lisent sans dueOn : une panne n'a pas d'échéance réglementaire", async () => {
    await writeLegacyCollection("work_orders", [
      {
        id: "wo-1",
        tenantId: TENANT,
        reference: "OT-2026-00002",
        type: "breakdown",
        status: "assigned",
        priority: "normal",
        unitId: "unit-1",
        summary: "Porte qui grince",
        onSiteContact: null,
        followUpOf: null,
        reportCount: 1,
        reportedAt: "2026-08-13T08:00:00.000Z",
        lastReportedAt: "2026-08-13T08:00:00.000Z",
        entrapment: null,
        assignee: "user-1",
        scheduledOn: "2026-08-13",
      },
    ]);

    const workOrder = await new JsonWorkOrderRepository(store).findById(TENANT, "wo-1");

    expect(workOrder?.dueOn).toBeNull();
    // L'affectation déjà écrite survit intacte à l'ajout du champ.
    expect(workOrder?.assignee).toBe("user-1");
    expect(workOrder?.scheduledOn).toBe("2026-08-13");
  });
});

describe("enregistrements écrits avant le lot L1.13", () => {
  it("un appareil se lit sans dernière visite connue", async () => {
    await writeLegacyCollection("units", [
      {
        id: "unit-1",
        tenantId: TENANT,
        siteId: "site-1",
        equipmentType: "elevator",
        reference: "Ascenseur A",
        commissionedOn: null,
        lastStatutoryInspectionOn: null,
      },
    ]);

    const unit = await new JsonUnitRepository(store).findById(TENANT, "unit-1");

    expect(unit?.lastVisitBeforeTakeoverOn).toBeNull();
  });

  it("une visite déjà clôturée se lit sans date : rien n'est supposé", async () => {
    await writeLegacyCollection("work_orders", [
      {
        id: "wo-1",
        tenantId: TENANT,
        reference: "OT-2026-00003",
        type: "visit",
        status: "done",
        priority: "normal",
        unitId: "unit-1",
        summary: "Visite périodique",
        onSiteContact: null,
        followUpOf: null,
        reportCount: 1,
        reportedAt: "2026-08-13T08:00:00.000Z",
        lastReportedAt: "2026-08-13T08:00:00.000Z",
        entrapment: null,
        assignee: "user-1",
        scheduledOn: "2026-08-13",
        dueOn: "2026-08-20",
      },
    ]);

    const workOrder = await new JsonWorkOrderRepository(store).findById(TENANT, "wo-1");

    expect(workOrder?.completedOn).toBeNull();
  });
});
