import type { Id, Placement } from "@asc/domain";

/**
 * Port des positions d'immeubles et d'appareils (spec 019, ADR-001).
 *
 * Une position par identifiant, au plus.
 */
export interface PlacementRepository {
  findAll(tenantId: Id): Promise<readonly Placement[]>;

  /** Insère ou remplace, quelle que soit la source. */
  save(placement: Placement): Promise<void>;

  /**
   * Écrit des positions calculées, sans jamais remplacer une position placée à
   * la main (R3.2) : la recherche dure, et l'utilisateur a pu agir entre-temps.
   */
  saveCalculated(placements: readonly Placement[]): Promise<void>;

  /** Ignore les identifiants inconnus. */
  deleteMany(tenantId: Id, ids: readonly Id[]): Promise<void>;
}
