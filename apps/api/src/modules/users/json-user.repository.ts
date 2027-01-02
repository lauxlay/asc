import type { Id } from "@asc/domain";
import type { JsonCollectionStore } from "../../storage/json-collection-store.js";
import type { PersistedUser, UserRepository } from "./user.repository.js";
import { persistedUserSchema } from "./user.schema.js";

const COLLECTION = "users";

/** Un email se compare sans casse ni espaces de bord — ici comme à la recherche. */
function normalizeEmail(email: string | null): string | null {
  return email === null ? null : email.trim().toLowerCase();
}

/** Adaptateur JSON du port `UserRepository` — implémentation Phase 0 (ADR-001). */
export class JsonUserRepository implements UserRepository {
  readonly #store: JsonCollectionStore;

  constructor(store: JsonCollectionStore) {
    this.#store = store;
  }

  /**
   * L'unicité de l'email est décidée **sous le verrou du fichier**, dans la même
   * opération que l'écriture : deux créations simultanées ne peuvent pas
   * constater toutes les deux que l'email est libre.
   */
  async createIfEmailFree(
    user: PersistedUser & { readonly email: string },
  ): Promise<PersistedUser | null> {
    const normalized = normalizeEmail(user.email);
    let taken = false;

    await this.#store.update(
      { tenantId: user.tenantId, collection: COLLECTION },
      persistedUserSchema,
      (users) => {
        if (users.some((candidate) => normalizeEmail(candidate.email) === normalized)) {
          taken = true;
          return users;
        }
        return [...users, user];
      },
    );

    return taken ? null : user;
  }

  async findByEmail(tenantId: Id, email: string): Promise<PersistedUser | null> {
    const normalized = normalizeEmail(email);
    const users = await this.#all(tenantId);
    return users.find((user) => normalizeEmail(user.email) === normalized) ?? null;
  }

  async findById(tenantId: Id, id: Id): Promise<PersistedUser | null> {
    const users = await this.#all(tenantId);
    return users.find((user) => user.id === id) ?? null;
  }

  async findAll(tenantId: Id): Promise<readonly PersistedUser[]> {
    return this.#all(tenantId);
  }

  async save(user: PersistedUser): Promise<void> {
    await this.#store.update(
      { tenantId: user.tenantId, collection: COLLECTION },
      persistedUserSchema,
      (users) => {
        const index = users.findIndex((candidate) => candidate.id === user.id);
        if (index === -1) {
          return [...users, user];
        }
        return users.map((candidate, position) => (position === index ? user : candidate));
      },
    );
  }

  async saveMany(users: readonly PersistedUser[]): Promise<void> {
    const [first] = users;
    if (first === undefined) {
      return;
    }
    await this.#store.update(
      { tenantId: first.tenantId, collection: COLLECTION },
      persistedUserSchema,
      (existing) => [...new Map([...existing, ...users].map((item) => [item.id, item])).values()],
    );
  }

  async openAccount(
    tenantId: Id,
    id: Id,
    account: { readonly email: string; readonly passwordHash: string },
  ): Promise<PersistedUser | null> {
    const normalized = normalizeEmail(account.email);
    let opened: PersistedUser | null = null;
    await this.#store.update({ tenantId, collection: COLLECTION }, persistedUserSchema, (users) => {
      const current = users.find((user) => user.id === id);
      const isTaken = users.some(
        (user) => user.id !== id && normalizeEmail(user.email) === normalized,
      );
      if (current === undefined || isTaken) {
        return users;
      }
      const next = { ...current, ...account };
      opened = next;
      return users.map((user) => (user.id === id ? next : user));
    });
    return opened;
  }

  async deleteMany(tenantId: Id, ids: readonly Id[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    const removed = new Set(ids);
    await this.#store.update({ tenantId, collection: COLLECTION }, persistedUserSchema, (users) =>
      users.filter((user) => !removed.has(user.id)),
    );
  }

  async #all(tenantId: Id): Promise<readonly PersistedUser[]> {
    return this.#store.read({ tenantId, collection: COLLECTION }, persistedUserSchema);
  }
}
