import type { MaintenanceVisit, Unit, WorkOrder } from "../entities.js";

/**
 * Visites qui comptent pour la conformité d'un appareil (spec 014, R3).
 *
 * Deux sources : les OT de visite clôturés **et datés**, et la dernière visite
 * faite avant la reprise. Une panne n'y figure jamais, une visite clôturée sans
 * date non plus : mieux vaut un retard à vérifier qu'une conformité inventée.
 */
export function completedVisitsOf(
  unit: Unit,
  workOrders: readonly WorkOrder[],
): MaintenanceVisit[] {
  const visits = workOrders
    .filter(
      (workOrder) =>
        workOrder.tenantId === unit.tenantId &&
        workOrder.unitId === unit.id &&
        isDatedVisit(workOrder),
    )
    .map(({ id, tenantId, unitId, completedOn }) => ({ id, tenantId, unitId, completedOn }));

  if (unit.lastVisitBeforeTakeoverOn !== null) {
    visits.push({
      id: `${unit.id}:takeover`,
      tenantId: unit.tenantId,
      unitId: unit.id,
      completedOn: unit.lastVisitBeforeTakeoverOn,
    });
  }
  return visits;
}

/** Une visite faite, dont on sait quand. */
export function isDatedVisit(workOrder: WorkOrder): boolean {
  return (
    workOrder.type === "visit" && workOrder.status === "done" && workOrder.completedOn !== null
  );
}
