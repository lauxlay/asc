import { isoDate } from "@asc/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BLANK_PROFILE, type PersistedUser, type UserRepository } from "./user.repository.js";

/**
 * Suite de tests de contrat du port `UserRepository` (ADR-001) — même principe
 * que celle de `UnitRepository` : une seule suite, chaque implémentation.
 */

export interface UserRepositoryHarness {
  readonly repository: UserRepository;
  readonly cleanup?: () => Promise<void>;
}

const TENANT_A = "tenant-a";
const TENANT_B = "tenant-b";

type Account = PersistedUser & { readonly email: string };

function makeUser(overrides: Partial<Account> = {}): Account {
  return {
    ...BLANK_PROFILE,
    id: "user-1",
    tenantId: TENANT_A,
    email: "dispatcher@ascenseur.test",
    name: "Claire Dupont",
    role: "dispatcher",
    active: true,
    isFieldWorker: true,
    passwordHash: "scrypt$32768$8$1$sel$empreinte",
    ...overrides,
  };
}

export function describeUserRepositoryContract(
  implementation: string,
  createHarness: () => Promise<UserRepositoryHarness>,
): void {
  describe(`contrat UserRepository — ${implementation}`, () => {
    let harness: UserRepositoryHarness;
    let repository: UserRepository;

    beforeEach(async () => {
      harness = await createHarness();
      repository = harness.repository;
    });

    afterEach(async () => {
      await harness.cleanup?.();
    });

    it("rend null quand l'utilisateur n'existe pas", async () => {
      expect(await repository.findByEmail(TENANT_A, "personne@ascenseur.test")).toBeNull();
      expect(await repository.findById(TENANT_A, "inconnu")).toBeNull();
    });

    it("retrouve un utilisateur par email et par identifiant", async () => {
      const user = makeUser();
      await repository.save(user);

      expect(await repository.findByEmail(TENANT_A, user.email)).toStrictEqual(user);
      expect(await repository.findById(TENANT_A, user.id)).toStrictEqual(user);
    });

    it("cherche par email sans tenir compte de la casse ni des espaces", async () => {
      await repository.save(makeUser({ email: "Dispatcher@Ascenseur.test" }));

      expect(
        await repository.findByEmail(TENANT_A, "  dispatcher@ascenseur.TEST  "),
      ).not.toBeNull();
    });

    it("remplace l'utilisateur existant au lieu d'en créer un deuxième", async () => {
      await repository.save(makeUser({ role: "dispatcher" }));
      await repository.save(makeUser({ role: "admin" }));

      expect((await repository.findById(TENANT_A, "user-1"))?.role).toBe("admin");
    });

    it("isole les tenants", async () => {
      await repository.save(makeUser({ id: "user-1", tenantId: TENANT_A }));

      expect(await repository.findByEmail(TENANT_B, "dispatcher@ascenseur.test")).toBeNull();
      expect(await repository.findById(TENANT_B, "user-1")).toBeNull();
    });

    it("conserve le nom et l'état d'activité", async () => {
      await repository.save(makeUser({ name: "Marc Vidal", role: "technician", active: false }));

      const user = await repository.findById(TENANT_A, "user-1");
      expect(user?.name).toBe("Marc Vidal");
      expect(user?.active).toBe(false);
    });

    it("rend tous les utilisateurs du tenant, désactivés compris", async () => {
      // Un désactivé porte encore des OT passés : le planning doit pouvoir
      // l'afficher (spec 008, R5.3).
      await repository.save(makeUser({ id: "user-1", name: "Claire" }));
      await repository.save(
        makeUser({ id: "user-2", email: "marc@a.test", name: "Marc", active: false }),
      );

      const all = await repository.findAll(TENANT_A);

      expect(all.map((user) => user.name).sort()).toStrictEqual(["Claire", "Marc"]);
    });

    it("rend une liste vide quand le tenant n'a aucun utilisateur", async () => {
      expect(await repository.findAll(TENANT_B)).toStrictEqual([]);
    });

    it("n'inclut jamais les utilisateurs d'un autre tenant dans la liste", async () => {
      await repository.save(makeUser({ id: "user-a", tenantId: TENANT_A }));
      await repository.save(makeUser({ id: "user-b", tenantId: TENANT_B }));

      expect((await repository.findAll(TENANT_A)).map((user) => user.id)).toStrictEqual(["user-a"]);
      expect((await repository.findAll(TENANT_B)).map((user) => user.id)).toStrictEqual(["user-b"]);
    });

    it("ne duplique pas un utilisateur remplacé dans la liste", async () => {
      await repository.save(makeUser({ name: "Claire" }));
      await repository.save(makeUser({ name: "Claire Dupont" }));

      const all = await repository.findAll(TENANT_A);
      expect(all).toHaveLength(1);
      expect(all[0]?.name).toBe("Claire Dupont");
    });

    it("crée l'utilisateur quand l'email est libre", async () => {
      expect(await repository.createIfEmailFree(makeUser())).not.toBeNull();
      expect(await repository.findById(TENANT_A, "user-1")).not.toBeNull();
    });

    it("refuse un email déjà pris, quelle que soit la casse ou les espaces", async () => {
      await repository.createIfEmailFree(makeUser({ email: "Marc@Ascenseur.test" }));

      const duplicate = await repository.createIfEmailFree(
        makeUser({ id: "user-2", email: "  marc@ascenseur.TEST  " }),
      );

      expect(duplicate).toBeNull();
      expect(await repository.findById(TENANT_A, "user-2")).toBeNull();
    });

    it("n'accepte qu'une création parmi vingt simultanées sur le même email", async () => {
      // Le service ne peut pas garantir ça : entre son `findByEmail` et son
      // écriture, une autre requête passe. L'atomicité appartient à
      // l'adaptateur — même raison que la numérotation des OT.
      const attempts = Array.from({ length: 20 }, (_, index) =>
        repository.createIfEmailFree(makeUser({ id: `user-${index}` })),
      );

      const created = (await Promise.all(attempts)).filter((user) => user !== null);

      expect(created).toHaveLength(1);
      expect(await repository.findAll(TENANT_A)).toHaveLength(1);
    });

    it("laisse le même email être créé dans deux tenants", async () => {
      await repository.createIfEmailFree(makeUser({ id: "user-a", tenantId: TENANT_A }));

      expect(
        await repository.createIfEmailFree(makeUser({ id: "user-b", tenantId: TENANT_B })),
      ).not.toBeNull();
    });

    it("laisse le même email exister dans deux tenants", async () => {
      await repository.save(makeUser({ id: "user-a", tenantId: TENANT_A }));
      await repository.save(makeUser({ id: "user-b", tenantId: TENANT_B }));

      expect((await repository.findByEmail(TENANT_A, "dispatcher@ascenseur.test"))?.id).toBe(
        "user-a",
      );
      expect((await repository.findByEmail(TENANT_B, "dispatcher@ascenseur.test"))?.id).toBe(
        "user-b",
      );
    });

    it("garde une personne sans compte, et toute sa fiche", async () => {
      const member: PersistedUser = {
        ...makeUser(),
        email: null,
        passwordHash: null,
        isFieldWorker: false,
        phone: "0600000001",
        sectorIds: ["north"],
        workingDays: [1, 2],
        startingPoint: "Dépôt",
        qualifications: [{ name: "H1V", expiresOn: isoDate("2027-12-31") }],
        originRefs: ["T-01"],
      };
      await repository.saveMany([member, makeUser({ id: "user-2" })]);

      expect(await repository.findById(TENANT_A, "user-1")).toStrictEqual(member);
      expect((await repository.findByEmail(TENANT_A, "dispatcher@ascenseur.test"))?.id).toBe(
        "user-2",
      );
    });

    it("ouvre un compte si l'email est libre, sans tenir compte de la casse", async () => {
      await repository.saveMany([
        makeUser(),
        { ...makeUser({ id: "user-2" }), email: null, passwordHash: null },
      ]);

      const account = { email: " Dispatcher@ascenseur.TEST ", passwordHash: "empreinte" };
      expect(await repository.openAccount(TENANT_A, "user-2", account)).toBeNull();
      expect((await repository.findById(TENANT_A, "user-2"))?.passwordHash).toBeNull();
      expect(await repository.openAccount(TENANT_B, "user-2", account)).toBeNull();

      const free = { email: "marc@ascenseur.test", passwordHash: "empreinte" };
      expect(await repository.openAccount(TENANT_A, "user-2", free)).toMatchObject(free);
      expect((await repository.findByEmail(TENANT_A, free.email))?.id).toBe("user-2");
    });

    it("supprime une liste, dans le seul tenant demandé", async () => {
      await repository.saveMany([makeUser(), makeUser({ id: "user-2", email: "b@a.test" })]);
      await repository.deleteMany(TENANT_B, ["user-1"]);
      await repository.deleteMany(TENANT_A, ["user-2", "inconnu"]);

      expect((await repository.findAll(TENANT_A)).map(({ id }) => id)).toStrictEqual(["user-1"]);
    });
  });
}
