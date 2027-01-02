import type { Id } from "@asc/domain";
import type { PersistedUser, UserRepository } from "./user.repository.js";

/** Un email se compare sans casse ni espaces de bord — ici comme à la recherche. */
function normalizeEmail(email: string | null): string | null {
  return email === null ? null : email.trim().toLowerCase();
}

/** Adaptateur mémoire du port `UserRepository` — tests uniquement, rien ne survit. */
export class InMemoryUserRepository implements UserRepository {
  readonly #users = new Map<string, PersistedUser>();

  static #keyOf(tenantId: Id, id: Id): string {
    return `${tenantId} ${id}`;
  }

  /**
   * Vérification et insertion **sans point d'attente entre les deux** : rien ne
   * peut s'intercaler, ce qui reproduit l'atomicité du verrou de l'adaptateur
   * JSON.
   */
  async createIfEmailFree(
    user: PersistedUser & { readonly email: string },
  ): Promise<PersistedUser | null> {
    const normalized = normalizeEmail(user.email);
    const taken = [...this.#users.values()].some(
      (candidate) =>
        candidate.tenantId === user.tenantId && normalizeEmail(candidate.email) === normalized,
    );
    if (taken) {
      return null;
    }
    this.#users.set(InMemoryUserRepository.#keyOf(user.tenantId, user.id), { ...user });
    return user;
  }

  async findByEmail(tenantId: Id, email: string): Promise<PersistedUser | null> {
    const normalized = normalizeEmail(email);
    return (
      [...this.#users.values()].find(
        (user) => user.tenantId === tenantId && normalizeEmail(user.email) === normalized,
      ) ?? null
    );
  }

  async findById(tenantId: Id, id: Id): Promise<PersistedUser | null> {
    return this.#users.get(InMemoryUserRepository.#keyOf(tenantId, id)) ?? null;
  }

  async findAll(tenantId: Id): Promise<readonly PersistedUser[]> {
    // L'ordre d'insertion d'une `Map` est stable : même ordre que l'adaptateur
    // JSON, qui rend les enregistrements dans l'ordre du fichier.
    return [...this.#users.values()].filter((user) => user.tenantId === tenantId);
  }

  async save(user: PersistedUser): Promise<void> {
    this.#users.set(InMemoryUserRepository.#keyOf(user.tenantId, user.id), { ...user });
  }

  async saveMany(users: readonly PersistedUser[]): Promise<void> {
    for (const user of users) {
      await this.save(user);
    }
  }

  async openAccount(
    tenantId: Id,
    id: Id,
    account: { readonly email: string; readonly passwordHash: string },
  ): Promise<PersistedUser | null> {
    const key = InMemoryUserRepository.#keyOf(tenantId, id);
    const current = this.#users.get(key);
    const normalized = normalizeEmail(account.email);
    const isTaken = [...this.#users.values()].some(
      (user) =>
        user.tenantId === tenantId && user.id !== id && normalizeEmail(user.email) === normalized,
    );
    if (current === undefined || isTaken) {
      return null;
    }
    const opened = { ...current, ...account };
    this.#users.set(key, opened);
    return opened;
  }

  async deleteMany(tenantId: Id, ids: readonly Id[]): Promise<void> {
    for (const id of ids) {
      this.#users.delete(InMemoryUserRepository.#keyOf(tenantId, id));
    }
  }
}
