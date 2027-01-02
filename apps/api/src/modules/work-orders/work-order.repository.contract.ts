import { isoDate } from "@asc/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { WorkOrderDraft, WorkOrderRepository } from "./work-order.repository.js";

/**
 * Suite de tests de **contrat** du port `WorkOrderRepository` (ADR-001).
 *
 * Une seule suite, exécutée contre chaque implémentation : JSON aujourd'hui,
 * SQLite demain. Elle garantit qu'une migration de stockage ne change aucun
 * comportement observable — **numérotation comprise**, qui est la partie la
 * plus facile à casser en changeant de stockage.
 */

export interface WorkOrderRepositoryHarness {
  readonly repository: WorkOrderRepository;
  readonly cleanup?: () => Promise<void>;
}

const TENANT_A = "tenant-a";
const TENANT_B = "tenant-b";

function makeDraft(overrides: Partial<WorkOrderDraft> = {}): WorkOrderDraft {
  return {
    id: "wo-1",
    tenantId: TENANT_A,
    type: "breakdown",
    status: "new",
    priority: "normal",
    unitId: "unit-1",
    summary: "Cabine bloquée au 3e",
    onSiteContact: null,
    followUpOf: null,
    reportCount: 1,
    reportedAt: "2026-03-10T09:00:00.000Z",
    lastReportedAt: "2026-03-10T09:00:00.000Z",
    entrapment: null,
    // Un OT naît au backlog (spec 008, R6.3).
    assignee: null,
    scheduledOn: null,
    dueOn: null,
    completedOn: null,
    ...overrides,
  };
}

export function describeWorkOrderRepositoryContract(
  implementation: string,
  createHarness: () => Promise<WorkOrderRepositoryHarness>,
): void {
  describe(`contrat WorkOrderRepository — ${implementation}`, () => {
    let harness: WorkOrderRepositoryHarness;
    let repository: WorkOrderRepository;

    beforeEach(async () => {
      harness = await createHarness();
      repository = harness.repository;
    });

    afterEach(async () => {
      await harness.cleanup?.();
    });

    /** Spec 007, R6 — la propriété la plus coûteuse à perdre. */
    describe("numérotation", () => {
      it("attribue le premier rang de l'année", async () => {
        const created = await repository.create(makeDraft());

        expect(created.reference).toBe("OT-2026-00001");
      });

      it("incrémente à chaque création", async () => {
        const first = await repository.create(makeDraft({ id: "wo-1" }));
        const second = await repository.create(makeDraft({ id: "wo-2" }));
        const third = await repository.create(makeDraft({ id: "wo-3" }));

        expect([first.reference, second.reference, third.reference]).toStrictEqual([
          "OT-2026-00001",
          "OT-2026-00002",
          "OT-2026-00003",
        ]);
      });

      it("ne réutilise jamais le numéro d'un OT supprimé", async () => {
        await repository.create(makeDraft({ id: "wo-1" }));
        const second = await repository.create(makeDraft({ id: "wo-2" }));
        await repository.deleteById(TENANT_A, second.id);

        const third = await repository.create(makeDraft({ id: "wo-3" }));

        // Le rang 2 est perdu avec l'OT supprimé : un trou est acceptable,
        // un doublon ne l'est pas.
        expect(third.reference).toBe("OT-2026-00003");
      });

      it("repart à 1 l'année suivante", async () => {
        await repository.create(makeDraft({ id: "wo-1" }));
        const nouvelle = await repository.create(
          makeDraft({ id: "wo-2", reportedAt: "2027-01-04T08:30:00.000Z" }),
        );

        expect(nouvelle.reference).toBe("OT-2027-00001");
      });

      it("tient deux séquences d'années en parallèle", async () => {
        await repository.create(makeDraft({ id: "wo-1", reportedAt: "2026-12-31T23:00:00.000Z" }));
        await repository.create(makeDraft({ id: "wo-2", reportedAt: "2027-01-01T01:00:00.000Z" }));
        const retardataire = await repository.create(
          makeDraft({ id: "wo-3", reportedAt: "2026-12-31T23:30:00.000Z" }),
        );

        expect(retardataire.reference).toBe("OT-2026-00002");
      });

      it("numérote chaque tenant indépendamment", async () => {
        await repository.create(makeDraft({ id: "wo-1", tenantId: TENANT_A }));
        await repository.create(makeDraft({ id: "wo-2", tenantId: TENANT_A }));
        const autre = await repository.create(makeDraft({ id: "wo-3", tenantId: TENANT_B }));

        expect(autre.reference).toBe("OT-2026-00001");
      });

      it("ne renumérote pas un OT réenregistré", async () => {
        const created = await repository.create(makeDraft());
        await repository.save({ ...created, status: "in_progress" });

        expect((await repository.findById(TENANT_A, created.id))?.reference).toBe(
          created.reference,
        );
      });

      it("ne produit aucun doublon sur des créations concurrentes", async () => {
        const drafts = Array.from({ length: 20 }, (_value, index) =>
          makeDraft({ id: `wo-${index}` }),
        );

        const created = await Promise.all(drafts.map((draft) => repository.create(draft)));
        const references = new Set(created.map((workOrder) => workOrder.reference));

        expect(references.size).toBe(drafts.length);
      });
    });

    /** Spec 009, R5 — création en lot des visites générées. */
    describe("createMany", () => {
      it("crée tout le lot en une fois", async () => {
        const drafts = Array.from({ length: 5 }, (_value, index) =>
          makeDraft({ id: `wo-${index}`, type: "visit" }),
        );

        const created = await repository.createMany(drafts);

        expect(created).toHaveLength(5);
        expect(await repository.findAll(TENANT_A)).toHaveLength(5);
      });

      it("attribue des références consécutives et sans trou", async () => {
        const drafts = Array.from({ length: 4 }, (_value, index) =>
          makeDraft({ id: `wo-${index}` }),
        );

        const references = (await repository.createMany(drafts)).map(
          (workOrder) => workOrder.reference,
        );

        expect(references).toStrictEqual([
          "OT-2026-00001",
          "OT-2026-00002",
          "OT-2026-00003",
          "OT-2026-00004",
        ]);
      });

      it("reprend la séquence après une création à l'unité", async () => {
        await repository.create(makeDraft({ id: "wo-seul" }));

        const created = await repository.createMany([makeDraft({ id: "wo-lot" })]);

        expect(created[0]?.reference).toBe("OT-2026-00002");
      });

      it("laisse la séquence intacte sur un lot vide", async () => {
        expect(await repository.createMany([])).toStrictEqual([]);

        const next = await repository.create(makeDraft({ id: "wo-apres" }));
        expect(next.reference).toBe("OT-2026-00001");
      });

      it("ne mélange pas deux lots concurrents", async () => {
        // Réserver les rangs un par un laisserait une autre requête s'intercaler
        // au milieu d'un lot : les références d'une même génération ne seraient
        // plus contiguës.
        const batch = (prefix: string) =>
          repository.createMany(
            Array.from({ length: 10 }, (_value, index) => makeDraft({ id: `${prefix}-${index}` })),
          );

        const [first, second] = await Promise.all([batch("a"), batch("b")]);
        const rankOf = (reference: string) => Number(reference.slice(-5));

        for (const created of [first, second]) {
          const ranks = created.map((workOrder) => rankOf(workOrder.reference));
          expect(ranks).toStrictEqual(
            Array.from({ length: 10 }, (_value, index) => (ranks[0] ?? 0) + index),
          );
        }
        const all = [...first, ...second].map((workOrder) => workOrder.reference);
        expect(new Set(all).size).toBe(20);
      });

      it("porte l'échéance réglementaire des visites générées", async () => {
        const created = await repository.createMany([
          makeDraft({ id: "wo-visite", type: "visit", dueOn: isoDate("2026-04-16") }),
        ]);

        expect(created[0]?.dueOn).toBe("2026-04-16");
        expect((await repository.findById(TENANT_A, "wo-visite"))?.dueOn).toBe("2026-04-16");
      });
    });

    /** Spec 014, R4 — le recalage écrit en une fois. */
    describe("saveMany", () => {
      it("remplace chaque OT sans toucher aux autres ni à l'ordre", async () => {
        const [first, second, third] = await repository.createMany([
          makeDraft({ id: "wo-1", type: "visit" }),
          makeDraft({ id: "wo-2", type: "visit" }),
          makeDraft({ id: "wo-3", type: "visit" }),
        ]);
        if (first === undefined || second === undefined || third === undefined) {
          throw new Error("trois OT attendus");
        }

        await repository.saveMany([
          { ...third, dueOn: isoDate("2026-05-01") },
          { ...first, dueOn: isoDate("2026-04-01") },
        ]);

        expect(await repository.findAll(TENANT_A)).toStrictEqual([
          { ...third, dueOn: "2026-05-01" },
          second,
          { ...first, dueOn: "2026-04-01" },
        ]);
      });

      it("ne touche à rien sur une liste vide", async () => {
        const created = await repository.create(makeDraft());

        await repository.saveMany([]);

        expect(await repository.findAll(TENANT_A)).toStrictEqual([created]);
      });

      it("ne ressuscite pas un OT supprimé entre-temps", async () => {
        const created = await repository.create(makeDraft());
        await repository.deleteById(TENANT_A, created.id);

        await repository.saveMany([created]);

        expect(await repository.findAll(TENANT_A)).toStrictEqual([]);
      });
    });

    describe("findById", () => {
      it("rend null quand l'OT n'existe pas", async () => {
        expect(await repository.findById(TENANT_A, "inconnu")).toBeNull();
      });

      it("rend l'OT créé, référence comprise", async () => {
        const created = await repository.create(makeDraft());

        expect(await repository.findById(TENANT_A, created.id)).toStrictEqual(created);
      });

      it("conserve les champs facultatifs et le script de désincarcération", async () => {
        const created = await repository.create(
          makeDraft({
            priority: "entrapment",
            onSiteContact: "Mme Diallo, gardienne — code portail 1234A",
            followUpOf: "wo-precedent",
            entrapment: { medicalEmergency: false, peopleCount: 2, betweenFloors: true },
          }),
        );

        const reread = await repository.findById(TENANT_A, created.id);

        expect(reread?.onSiteContact).toBe("Mme Diallo, gardienne — code portail 1234A");
        expect(reread?.followUpOf).toBe("wo-precedent");
        expect(reread?.entrapment).toStrictEqual({
          medicalEmergency: false,
          peopleCount: 2,
          betweenFloors: true,
        });
      });

      it("distingue une réponse non demandée d'une réponse négative", async () => {
        // `null` = pas encore demandé ; `false` = demandé, la réponse est non.
        const created = await repository.create(
          makeDraft({
            priority: "entrapment",
            entrapment: { medicalEmergency: null, peopleCount: null, betweenFloors: false },
          }),
        );

        const reread = await repository.findById(TENANT_A, created.id);

        expect(reread?.entrapment?.medicalEmergency).toBeNull();
        expect(reread?.entrapment?.betweenFloors).toBe(false);
      });
    });

    /** Spec 007, R9.1 — l'inverse des autres ports, et c'est voulu. */
    describe("findAll", () => {
      it("rend une liste vide pour un tenant sans données", async () => {
        expect(await repository.findAll("tenant-vide")).toStrictEqual([]);
      });

      it("rend du plus récent au plus ancien", async () => {
        await repository.create(makeDraft({ id: "wo-1" }));
        await repository.create(makeDraft({ id: "wo-2" }));
        await repository.create(makeDraft({ id: "wo-3" }));

        expect((await repository.findAll(TENANT_A)).map((workOrder) => workOrder.id)).toStrictEqual(
          ["wo-3", "wo-2", "wo-1"],
        );
      });

      it("ne déplace pas un OT modifié dans l'ordre", async () => {
        const first = await repository.create(makeDraft({ id: "wo-1" }));
        await repository.create(makeDraft({ id: "wo-2" }));
        await repository.save({ ...first, status: "in_progress" });

        expect((await repository.findAll(TENANT_A)).map((workOrder) => workOrder.id)).toStrictEqual(
          ["wo-2", "wo-1"],
        );
      });

      it("rend un instantané détaché du magasin", async () => {
        await repository.create(makeDraft({ id: "wo-1" }));
        const snapshot = await repository.findAll(TENANT_A);
        await repository.create(makeDraft({ id: "wo-2" }));

        expect(snapshot).toHaveLength(1);
      });
    });

    describe("save", () => {
      it("remplace l'OT existant au lieu d'en créer un deuxième", async () => {
        const created = await repository.create(makeDraft());
        await repository.save({ ...created, status: "done", reportCount: 4 });

        const all = await repository.findAll(TENANT_A);

        expect(all).toHaveLength(1);
        expect(all[0]?.status).toBe("done");
        expect(all[0]?.reportCount).toBe(4);
      });

      it("garde les autres OT intacts", async () => {
        const first = await repository.create(makeDraft({ id: "wo-1" }));
        const second = await repository.create(makeDraft({ id: "wo-2" }));
        await repository.save({ ...first, status: "cancelled" });

        expect((await repository.findById(TENANT_A, second.id))?.status).toBe("new");
      });
    });

    describe("deleteMany", () => {
      it("supprime la liste, ignore les inconnus et garde les autres tenants", async () => {
        for (const id of ["a", "b", "c"]) {
          await repository.create(makeDraft({ id }));
        }
        await repository.create(makeDraft({ id: "a", tenantId: TENANT_B }));

        await repository.deleteMany(TENANT_A, ["a", "c", "inconnu"]);

        expect((await repository.findAll(TENANT_A)).map((item) => item.id)).toStrictEqual(["b"]);
        expect(await repository.findAll(TENANT_B)).toHaveLength(1);
      });

      it("ne touche à rien sur une liste vide", async () => {
        await repository.create(makeDraft({ id: "a" }));

        await repository.deleteMany(TENANT_A, []);

        expect(await repository.findAll(TENANT_A)).toHaveLength(1);
      });
    });

    describe("deleteById", () => {
      it("supprime et rend true", async () => {
        const created = await repository.create(makeDraft());

        expect(await repository.deleteById(TENANT_A, created.id)).toBe(true);
        expect(await repository.findById(TENANT_A, created.id)).toBeNull();
      });

      it("rend false quand l'OT n'existe pas", async () => {
        expect(await repository.deleteById(TENANT_A, "inconnu")).toBe(false);
      });

      it("ne touche pas aux autres OT", async () => {
        await repository.create(makeDraft({ id: "wo-1" }));
        await repository.create(makeDraft({ id: "wo-2" }));
        await repository.deleteById(TENANT_A, "wo-1");

        expect(await repository.findAll(TENANT_A)).toHaveLength(1);
      });
    });

    describe("isolation entre tenants", () => {
      it("ne rend pas par findById l'OT d'un autre tenant", async () => {
        const created = await repository.create(makeDraft({ tenantId: TENANT_A }));

        expect(await repository.findById(TENANT_B, created.id)).toBeNull();
      });

      it("ne mélange pas les listes de deux tenants", async () => {
        await repository.create(makeDraft({ id: "wo-1", tenantId: TENANT_A }));
        await repository.create(makeDraft({ id: "wo-2", tenantId: TENANT_B }));

        expect((await repository.findAll(TENANT_A)).map((w) => w.id)).toStrictEqual(["wo-1"]);
        expect((await repository.findAll(TENANT_B)).map((w) => w.id)).toStrictEqual(["wo-2"]);
      });

      it("laisse coexister le même identifiant dans deux tenants", async () => {
        await repository.create(makeDraft({ id: "wo-1", tenantId: TENANT_A, summary: "Chez A" }));
        await repository.create(makeDraft({ id: "wo-1", tenantId: TENANT_B, summary: "Chez B" }));

        expect((await repository.findById(TENANT_A, "wo-1"))?.summary).toBe("Chez A");
        expect((await repository.findById(TENANT_B, "wo-1"))?.summary).toBe("Chez B");
      });

      it("ne supprime pas l'homonyme d'un autre tenant", async () => {
        await repository.create(makeDraft({ id: "wo-1", tenantId: TENANT_A }));
        await repository.create(makeDraft({ id: "wo-1", tenantId: TENANT_B }));

        expect(await repository.deleteById(TENANT_A, "wo-1")).toBe(true);
        expect(await repository.findById(TENANT_B, "wo-1")).not.toBeNull();
      });
    });
  });
}
