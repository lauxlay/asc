import type { Id, Sector } from "@asc/domain";

/** Port de persistance des secteurs (ADR-001, spec 020). */
export interface SectorRepository {
  /** `null` si le secteur n'existe pas **ou** appartient à un autre tenant. */
  findById(tenantId: Id, id: Id): Promise<Sector | null>;

  /** Tous les secteurs du tenant, dans leur ordre d'insertion. */
  findAll(tenantId: Id): Promise<readonly Sector[]>;

  /** Insère ou remplace le secteur, selon son `id`. */
  save(sector: Sector): Promise<void>;

  /** Comme `save`, pour toute une liste **du même tenant**, en une écriture. */
  saveMany(sectors: readonly Sector[]): Promise<void>;

  /** Supprime toute une liste en une seule écriture ; les inconnus sont ignorés. */
  deleteMany(tenantId: Id, ids: readonly Id[]): Promise<void>;
}
