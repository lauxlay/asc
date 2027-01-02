import type { LocationStatus, MapStatus } from "@asc/domain";

/** Libellés et couleurs de la carte (spec 019). */

export const MAP_STATUS_LABELS: Readonly<Record<MapStatus, string>> = {
  overdue: "En retard",
  due_soon: "Bientôt due",
  unknown: "Inconnu",
  ok: "À jour",
};

/** Le rouge reste au retard réglementaire, et l'orange au repère choisi (spec 013). */
export const MAP_STATUS_PIN_CLASS: Readonly<Record<MapStatus, string>> = {
  overdue: "border-white bg-[var(--color-destructive)] text-white",
  due_soon: "border-[var(--color-ink)] bg-[var(--color-accent)] text-[var(--color-ink)]",
  unknown: "border-dashed border-[var(--color-ink)] bg-white text-[var(--color-ink)]",
  ok: "border-white bg-[var(--color-ink)] text-white",
};

export const LOCATION_STATUS_LABELS: Readonly<Record<LocationStatus, string>> = {
  pending: "En attente",
  placed: "Placé",
  to_check: "À vérifier",
  not_found: "Introuvable",
};

export function unitCountLabel(count: number): string {
  return `${count} appareil${count > 1 ? "s" : ""}`;
}
