/**
 * Jetons d'injection des ports.
 *
 * Une interface TypeScript n'existe pas à l'exécution : elle ne peut pas servir
 * de clé d'injection. Ces symboles sont le point de branchement entre un
 * service et l'adaptateur de stockage choisi — c'est là, et nulle part ailleurs,
 * que se décide « JSON aujourd'hui, SQLite demain » (ADR-001).
 */
export const CONTACT_REPOSITORY = Symbol("CONTACT_REPOSITORY");
export const CONTRACT_REPOSITORY = Symbol("CONTRACT_REPOSITORY");
export const CUSTOMER_REPOSITORY = Symbol("CUSTOMER_REPOSITORY");
export const IMPORT_RUN_REPOSITORY = Symbol("IMPORT_RUN_REPOSITORY");
export const PLACEMENT_REPOSITORY = Symbol("PLACEMENT_REPOSITORY");
export const SECTOR_REPOSITORY = Symbol("SECTOR_REPOSITORY");
export const SITE_REPOSITORY = Symbol("SITE_REPOSITORY");
export const UNIT_REPOSITORY = Symbol("UNIT_REPOSITORY");
export const USER_REPOSITORY = Symbol("USER_REPOSITORY");
export const WORK_ORDER_REPOSITORY = Symbol("WORK_ORDER_REPOSITORY");

/** Service d'adresses (ADR-004), `null` s'il est coupé par la configuration. */
export const GEOCODER = Symbol("GEOCODER");
