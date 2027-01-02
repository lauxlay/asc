import { randomUUID } from "node:crypto";
import type { GenerateVisitsResponse } from "@asc/contracts";
import {
  type Contract,
  catchUpVisits,
  completedVisitsOf,
  DomainError,
  type EquipmentType,
  type ExistingVisit,
  type Id,
  type IsoDate,
  isAfter,
  isDatedVisit,
  isoDate,
  lastCompletedVisitOn,
  missingVisits,
  PERIODIC_VISIT_SUMMARY,
  type ScheduledVisit,
  scheduleVisits,
  type Unit,
  type WorkOrder,
} from "@asc/domain";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { groupBy } from "../../common/group-by.js";
import { UNIT_REPOSITORY, WORK_ORDER_REPOSITORY } from "../../common/tokens.js";
import type { UnitRepository } from "../units/unit.repository.js";
import type { WorkOrderDraft, WorkOrderRepository } from "../work-orders/work-order.repository.js";

/**
 * Génération des visites périodiques d'un contrat (spec 009).
 *
 * Une visite générée est un **ordre de travail de type `visit`** : c'est ce qui
 * la rend plannifiable par le planning de L1.7 sans redoubler affectation,
 * statuts et fiche.
 *
 * Le service n'invente aucune date — `scheduleVisits` décide — et ne touche à
 * rien d'existant : la génération est purement additive.
 */
@Injectable()
export class VisitGenerationService {
  readonly #logger = new Logger(VisitGenerationService.name);

  constructor(
    @Inject(WORK_ORDER_REPOSITORY) private readonly workOrders: WorkOrderRepository,
    @Inject(UNIT_REPOSITORY) private readonly units: UnitRepository,
  ) {}

  async generate(contract: Contract): Promise<GenerateVisitsResponse> {
    const { visitIds: _ids, ...response } = await this.generateMany(contract.tenantId, [contract]);
    return response;
  }

  /**
   * Génération de plusieurs contrats en une lecture et une écriture (spec 016,
   * R7). Les contrats se suivent : les visites de l'un comptent pour le suivant,
   * exactement comme s'ils avaient été générés l'un après l'autre.
   */
  async generateMany(
    tenantId: Id,
    contracts: readonly Contract[],
  ): Promise<GenerateVisitsResponse & { readonly visitIds: readonly Id[] }> {
    const generatedOn = today();
    const [units, workOrders] = await Promise.all([
      this.units.findAll(tenantId),
      this.workOrders.findAll(tenantId),
    ]);
    const unitById = new Map(units.map((unit) => [unit.id, unit]));
    const workOrdersByUnit = groupBy(workOrders, (workOrder) => workOrder.unitId);
    const existingByUnit = new Map<Id, readonly ExistingVisit[]>(
      [...workOrdersByUnit].map(([unitId, ofUnit]) => [unitId, existingVisitsOf(ofUnit)]),
    );
    const unitOf = (unitId: Id): Unit => {
      const unit = unitById.get(unitId);
      if (unit === undefined) {
        // Inatteignable : le contrat ne garde que les appareils connus.
        throw new DomainError(`Appareil ${unitId} inconnu`);
      }
      return unit;
    };
    const equipmentTypeOf = (unitId: Id): EquipmentType => unitOf(unitId).equipmentType;
    // La série repart de la dernière visite faite (spec 014, R4.1).
    const lastVisitOf = (unitId: Id): IsoDate | null =>
      lastCompletedVisitOn(
        completedVisitsOf(unitOf(unitId), workOrdersByUnit.get(unitId) ?? []),
        generatedOn,
      );

    const toCreate: ScheduledVisit[] = [];
    let alreadyPlanned = 0;
    let coveredUntil: IsoDate | null = null;
    for (const contract of contracts) {
      // Un appareil retiré du parc mais resté dans le contrat est ignoré, sans
      // faire échouer le reste (R7.3).
      const unitIds = contract.unitIds.filter((unitId) => unitById.has(unitId));
      const covered = { ...contract, unitIds };
      const existing = unitIds.flatMap((unitId) => existingByUnit.get(unitId) ?? []);

      const planned = scheduleVisits(covered, generatedOn, equipmentTypeOf, lastVisitOf);
      const missing = missingVisits(planned, existing, equipmentTypeOf);
      // Un contrat repris en cours de route : la visite déjà exigible passe
      // devant la grille (R8).
      const visits = [
        ...catchUpVisits(covered, generatedOn, equipmentTypeOf, existing, lastVisitOf),
        ...missing,
      ];
      for (const visit of visits) {
        const known = existingByUnit.get(visit.unitId) ?? [];
        existingByUnit.set(visit.unitId, [...known, { ...visit, done: false }]);
      }
      toCreate.push(...visits);
      alreadyPlanned += planned.length - missing.length;
      const last = planned.at(-1)?.dueOn ?? null;
      if (last !== null && (coveredUntil === null || isAfter(last, coveredUntil))) {
        coveredUntil = last;
      }
    }

    const now = new Date().toISOString();
    const drafts: WorkOrderDraft[] = toCreate.map((visit) => ({
      id: randomUUID(),
      tenantId,
      type: "visit",
      status: "new",
      // Une visite prévue n'est pas une urgence : elle passe après les pannes
      // dans le backlog, ce qui est le bon ordre.
      priority: "normal",
      unitId: visit.unitId,
      summary: PERIODIC_VISIT_SUMMARY,
      onSiteContact: null,
      followUpOf: null,
      // `reportCount` et `reportedAt` décrivent des signalements, notion qui n'a
      // pas de sens ici : ils gardent une valeur cohérente plutôt qu'un cas
      // particulier dans le modèle.
      reportCount: 1,
      reportedAt: now,
      lastReportedAt: now,
      entrapment: null,
      // La visite attend au backlog : c'est le dispatcher qui la place.
      assignee: null,
      scheduledOn: null,
      dueOn: visit.dueOn,
      completedOn: null,
    }));

    await this.workOrders.createMany(drafts);

    return {
      visitIds: drafts.map((draft) => draft.id),
      created: drafts.length,
      alreadyPlanned,
      coveredUntil,
    };
  }

  /**
   * Génération de confort à la création d'un contrat (R4.4).
   *
   * Un échec ne remonte pas : le contrat vient d'être enregistré, et le perdre
   * pour un calendrier manquant serait un mauvais échange. Le dispatcher peut
   * relancer la génération depuis la fiche.
   */
  async generateQuietly(contract: Contract): Promise<void> {
    await this.generateManyQuietly(contract.tenantId, [contract]);
  }

  /** @returns les visites créées, `null` si la génération a échoué */
  async generateManyQuietly(
    tenantId: Id,
    contracts: readonly Contract[],
  ): Promise<readonly Id[] | null> {
    try {
      return (await this.generateMany(tenantId, contracts)).visitIds;
    } catch (error) {
      this.#logger.warn(
        `Visites non générées pour ${contracts.length} contrat(s), dont ${contracts[0]?.reference ?? "aucun"} : ${String(error)}`,
      );
      return null;
    }
  }
}

/**
 * Visites déjà en base, **tous statuts confondus** (R3.2).
 *
 * Une visite annulée compte comme couverte : l'annulation est une décision, pas
 * un accident, et la regénérer la défferait. Seule une visite faite et datée n'y
 * figure pas : elle est le point de départ de la série (spec 014, R4.1).
 */
function existingVisitsOf(workOrders: readonly WorkOrder[]): ExistingVisit[] {
  return workOrders.flatMap((workOrder) => {
    const { type, unitId, dueOn, status } = workOrder;
    return type === "visit" && dueOn !== null && !isDatedVisit(workOrder)
      ? [{ unitId, dueOn, done: status === "done" }]
      : [];
  });
}

/** Jour calendaire UTC courant — la seule lecture d'horloge du parcours. */
function today(): IsoDate {
  return isoDate(new Date().toISOString().slice(0, 10));
}
