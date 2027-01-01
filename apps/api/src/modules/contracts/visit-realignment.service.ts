import {
  activeContractFor,
  completedVisitsOf,
  type Id,
  type IsoDate,
  isDatedVisit,
  isoDate,
  lastCompletedVisitOn,
  type PendingVisit,
  realignVisits,
  type WorkOrder,
} from "@asc/domain";
import { Inject, Injectable, Logger } from "@nestjs/common";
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
    try {
      await this.#realign(tenantId, unitId);
    } catch (error) {
      this.#logger.warn(`Visites non recalées pour l'appareil ${unitId} : ${String(error)}`);
    }
  }

  async #realign(tenantId: Id, unitId: Id): Promise<void> {
    const realignedOn = today();
    const [unit, contracts, workOrders] = await Promise.all([
      this.units.findById(tenantId, unitId),
      this.contracts.findAll(tenantId),
      this.workOrders.findAll(tenantId),
    ]);
    // Un appareil sorti du parc ou sans contrat n'a pas de calendrier à tenir.
    const contract = unit === null ? null : activeContractFor(unit, contracts, realignedOn);
    if (unit === null || contract === null) {
      return;
    }

    const moved = realignVisits(
      contract,
      unit.equipmentType,
      lastCompletedVisitOn(completedVisitsOf(unit, workOrders), realignedOn),
      realignedOn,
      workOrders.filter((workOrder) => workOrder.unitId === unitId).flatMap(pendingVisitOf),
    );
    const dueOnById = new Map(moved.map(({ id, dueOn }) => [id, dueOn]));
    await this.workOrders.saveMany(
      workOrders.flatMap((workOrder) => {
        const dueOn = dueOnById.get(workOrder.id);
        return dueOn === undefined ? [] : [{ ...workOrder, dueOn }];
      }),
    );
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
