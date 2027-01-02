import type { Id, TeamMember } from "@asc/domain";

/**
 * Utilisateur tel qu'il est stocké : la fiche du domaine plus son secret.
 *
 * Le domaine ignore volontairement `passwordHash` — l'authentification est une
 * affaire d'adaptateur, pas de règle métier. Il en connaît seulement
 * l'existence (`hasAccount`).
 */
export interface PersistedUser extends Omit<TeamMember, "hasAccount"> {
  /** `null` = aucun compte ouvert (spec 020, R2). */
  readonly passwordHash: string | null;
}

/** La fiche, **sans** le secret : seule forme qui sort du stockage. */
export function toTeamMember({ passwordHash, ...member }: PersistedUser): TeamMember {
  return { ...member, hasAccount: passwordHash !== null };
}

/** Ce qu'une fiche vaut avant que personne ne l'ait remplie (spec 020, R1). */
export const BLANK_PROFILE = {
  phone: null,
  sectorIds: [],
  workingDays: [],
  startingPoint: null,
  qualifications: [],
  originRefs: [],
} as const satisfies Partial<PersistedUser>;

/** Port de persistance des utilisateurs (ADR-001). */
export interface UserRepository {
  /**
   * Insère l'utilisateur **si son email est libre dans le tenant**, et rend
   * `null` si l'email est déjà pris.
   *
   * La vérification appartient à l'adaptateur et non au service, pour la même
   * raison que la numérotation des OT (spec 007, R6.3) : un « je lis, puis
   * j'écris » côté service laisse deux créations simultanées passer toutes les
   * deux. Deux comptes du même email, c'est une identité de connexion qui en
   * désigne deux — l'un des deux ne se connectera jamais.
   *
   * L'email est comparé **sans tenir compte de la casse ni des espaces**,
   * comme `findByEmail`.
   */
  createIfEmailFree(
    user: PersistedUser & { readonly email: string },
  ): Promise<PersistedUser | null>;

  /** Recherche par email, **insensible à la casse**. `null` si aucun. */
  findByEmail(tenantId: Id, email: string): Promise<PersistedUser | null>;

  findById(tenantId: Id, id: Id): Promise<PersistedUser | null>;

  /**
   * Tous les utilisateurs du tenant, **actifs et désactivés**, du plus ancien
   * au plus récent.
   *
   * Les désactivés en font partie volontairement : ils portent encore des OT
   * passés, et le planning doit pouvoir les afficher pour que rien ne
   * disparaisse en silence (spec 008, R5.3).
   */
  findAll(tenantId: Id): Promise<readonly PersistedUser[]>;

  save(user: PersistedUser): Promise<void>;

  /** Comme `save`, pour toute une liste **du même tenant**, en une écriture. */
  saveMany(users: readonly PersistedUser[]): Promise<void>;

  /**
   * Donne un email et un mot de passe à une personne sans compte, **si l'email
   * est libre** ; `null` s'il est pris par quelqu'un d'autre (spec 020, R2.2).
   * Atomique, pour la même raison que `createIfEmailFree`.
   */
  openAccount(
    tenantId: Id,
    id: Id,
    account: { readonly email: string; readonly passwordHash: string },
  ): Promise<PersistedUser | null>;

  /** Réservé à l'annulation d'un import : ailleurs, on désactive. */
  deleteMany(tenantId: Id, ids: readonly Id[]): Promise<void>;
}
