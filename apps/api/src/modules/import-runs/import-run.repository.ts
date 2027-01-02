import type { Id, ImportRun } from "@asc/domain";

/**
 * Port du journal des imports (spec 017, ADR-001).
 *
 * Pas de suppression : un import annulé reste au journal, marqué comme tel.
 */
export interface ImportRunRepository {
  /** `null` si l'import n'existe pas **ou** appartient à un autre tenant. */
  findById(tenantId: Id, id: Id): Promise<ImportRun | null>;

  /** Tous les imports du tenant, du plus ancien au plus récent. */
  findAll(tenantId: Id): Promise<readonly ImportRun[]>;

  /** Insère ou remplace l'import, selon son `id`. */
  save(run: ImportRun): Promise<void>;
}
