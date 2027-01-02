import {
  activeContractFor,
  completedVisitsOf,
  type Id,
  type IsoDate,
  isDatedVisit,
  isoDate,
  lastCompletedVisitOn,
  type MovedVisit,
  type PendingVisit,
  realignVisits,
  type WorkOrder,
} from "@asc/domain";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { groupBy } from "../../common/group-by.js";
import {
  CONTRACT_REPOSITORY,
  UNIT_REPOSITORY,
  WORK_ORDER_REPOSITORY,
} from "../../common/tokens.js";
import type { UnitRepository } from "../units/unit.repository.js";
import type { WorkOrderRepository } from "../work-orders/work-order.repository.js";
import type { ContractRepository } from "./contract.repository.js";

/**
 * Recalage des visites à venir sur la dernière visite faite (spec 014, R4).
 *
 * `realignVisits` décide des dates ; ce service rassemble l'appareil, son
 * contrat et ses visites, puis écrit en une fois.
 */
@Injectable()
export class VisitRealignmentService {
  readonly #logger = new Logger(VisitRealignmentService.name);

  constructor(
    @Inject(WORK_ORDER_REPOSITORY) private readonly workOrders: WorkOrderRepository,
    @Inject(UNIT_REPOSITORY) private readonly units: UnitRepository,
    @Inject(CONTRACT_REPOSITORY) private readonly contracts: ContractRepository,
  ) {}

  /**
   * Un échec ne remonte pas (R4.7) : la date réelle de la visite vient d'être
   * enregistrée, et c'est elle qui compte.
   */
  async realignQuietly(tenantId: Id, unitId: Id): Promise<void> {
    await this.realignManyQuietly(tenantId, [unitId]);
  }

  /**
   * Recalage de plusieurs appareils en une lecture et une écriture (spec 018).
   *
   * @returns les visites déplacées, pour pouvoir annuler
   */
  async realignManyQuietly(tenantId: Id, unitIds: readonly Id[]): Promise<readonly MovedVisit[]> {
    if (unitIds.length === 0) {
      return [];
    }
    try {
      return await this.#realign(tenantId, unitIds);
    } catch (error) {
      this.#logger.warn(
        `Visites non recalées pour ${unitIds.length} appareil(s), dont ${unitIds[0]} : ${String(error)}`,
      );
      return [];
    }
  }

  async #realign(tenantId: Id, unitIds: readonly Id[]): Promise<readonly MovedVisit[]> {
    const realignedOn = today();
    const [units, contracts, workOrders] = await Promise.all([
      this.units.findAll(tenantId),
      this.contracts.findAll(tenantId),
      this.workOrders.findAll(tenantId),
    ]);
    const unitById = new Map(units.map((unit) => [unit.id, unit]));
    const workOrdersByUnit = groupBy(workOrders, (workOrder) => workOrder.unitId);
    const contractsByUnit = groupBy(
      contracts.flatMap((contract) => contract.unitIds.map((unitId) => ({ unitId, contract }))),
      ({ unitId }) => unitId,
    );

    const toSave: WorkOrder[] = [];
    const movedVisits: MovedVisit[] = [];
    for (const unitId of unitIds) {
      // Un appareil sorti du parc ou sans contrat n'a pas de calendrier à tenir.
      const unit = unitById.get(unitId);
      const covering = (contractsByUnit.get(unitId) ?? []).map(({ contract }) => contract);
      const contract = unit === undefined ? null : activeContractFor(unit, covering, realignedOn);
      if (unit === undefined || contract === null) {
        continue;
      }
      const ofUnit = workOrdersByUnit.get(unitId) ?? [];
      const moved = realignVisits(
        contract,
        unit.equipmentType,
        lastCompletedVisitOn(completedVisitsOf(unit, ofUnit), realignedOn),
        realignedOn,
        ofUnit.flatMap(pendingVisitOf),
      );
      const dueOnById = new Map(moved.map(({ id, dueOn }) => [id, dueOn]));
      for (const workOrder of ofUnit) {
        const dueOn = dueOnById.get(workOrder.id);
        if (dueOn !== undefined && workOrder.dueOn !== null) {
          toSave.push({ ...workOrder, dueOn });
          movedVisits.push({ id: workOrder.id, from: workOrder.dueOn, to: dueOn });
        }
      }
    }
    await this.workOrders.saveMany(toSave);
    return movedVisits;
  }
}

function pendingVisitOf(workOrder: WorkOrder): PendingVisit[] {
  const { id, type, dueOn, status, assignee } = workOrder;
  if (type !== "visit" || dueOn === null || isDatedVisit(workOrder)) {
    return [];
  }
  // Seule une visite que personne n'a touchée peut changer de date (R4.3).
  return [{ id, dueOn, done: status === "done", movable: status === "new" && assignee === null }];
}

/** Jour calendaire UTC courant — la seule lecture d'horloge du parcours. */
function today(): IsoDate {
  return isoDate(new Date().toISOString().slice(0, 10));
}
