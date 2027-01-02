import { randomUUID } from "node:crypto";
import type {
  AnalyzeContractImportRequest,
  AnalyzeContractImportResponse,
  CommitContractImportRequest,
  CommitContractImportResponse,
} from "@asc/contracts";
import {
  buildContractImportPlan,
  type Contract,
  type ContractAnswers,
  type ContractColumnMapping,
  type ContractImportPlan,
  completedVisitsOf,
  DomainError,
  type Id,
  isoDate,
  lastCompletedVisitOn,
  parseCsv,
  suggestContractColumnMapping,
} from "@asc/domain";
import { Inject, Injectable } from "@nestjs/common";
import { groupBy } from "../../common/group-by.js";
import {
  CONTRACT_REPOSITORY,
  SITE_REPOSITORY,
  UNIT_REPOSITORY,
  WORK_ORDER_REPOSITORY,
} from "../../common/tokens.js";
import type { ContractRepository } from "../contracts/contract.repository.js";
import { VisitGenerationService } from "../contracts/visit-generation.service.js";
import { assertExecutable, assertRowCount } from "../customer-import/planned-records.js";
import { ImportJournalService } from "../import-runs/import-journal.service.js";
import type { SiteRepository } from "../sites/site.repository.js";
import type { UnitRepository } from "../units/unit.repository.js";
import type { WorkOrderRepository } from "../work-orders/work-order.repository.js";

const PREVIEW_SIZE = 5;

/**
 * Import des contrats (spec 016).
 *
 * Même forme que les deux autres imports : analyser sans rien écrire, puis
 * confirmer en renvoyant le fichier et les réponses. Les visites sont créées
 * par le service qui sert déjà la saisie à la main.
 */
@Injectable()
export class ContractImportService {
  constructor(
    @Inject(CONTRACT_REPOSITORY) private readonly contracts: ContractRepository,
    @Inject(UNIT_REPOSITORY) private readonly units: UnitRepository,
    @Inject(SITE_REPOSITORY) private readonly sites: SiteRepository,
    @Inject(WORK_ORDER_REPOSITORY) private readonly workOrders: WorkOrderRepository,
    @Inject(VisitGenerationService) private readonly visits: VisitGenerationService,
    @Inject(ImportJournalService) private readonly journal: ImportJournalService,
  ) {}

  async analyze(
    tenantId: Id,
    request: AnalyzeContractImportRequest,
  ): Promise<AnalyzeContractImportResponse> {
    const table = parseCsv(request.csv);
    assertRowCount(table.rows.length);

    const mapping = request.mapping ?? suggestContractColumnMapping(table.headers);
    const plan = await this.#plan(tenantId, table, mapping, request);

    return {
      headers: [...table.headers],
      mapping,
      rowCount: table.rows.length,
      createdContractCount: plan.contracts.length,
      keptContractCount: plan.keptContractCount,
      coveredUnitCount: new Set(plan.contracts.flatMap((contract) => contract.unitIds)).size,
      untypedContractCount: plan.untypedContractCount,
      pastEndContractCount: plan.pastEndContractCount,
      issues: [...plan.issues],
      notices: [...plan.notices],
      preview: plan.contracts.slice(0, PREVIEW_SIZE).map(({ unitIds, ...contract }) => ({
        ...contract,
        unitCount: unitIds.length,
      })),
    };
  }

  /** Tout ou rien : la validation est finie avant la première écriture. */
  async commit(
    tenantId: Id,
    userId: Id,
    request: CommitContractImportRequest,
  ): Promise<CommitContractImportResponse> {
    const table = parseCsv(request.csv);
    assertRowCount(table.rows.length);

    const plan = await this.#plan(tenantId, table, request.mapping, request);
    assertExecutable(plan.issues);

    const contracts = plan.contracts.map(({ type, lineNumber: _line, ...planned }): Contract => {
      if (type === null) {
        // Inatteignable : un contrat sans type est une erreur du plan, et un
        // plan en erreur n'est jamais exécuté.
        throw new DomainError(`Contrat sans type : ${planned.reference}`);
      }
      return { id: randomUUID(), tenantId, type, ...planned };
    });
    const run = await this.journal.record(
      { tenantId, userId, kind: "contracts", fileName: request.fileName },
      { contracts },
      { customers: [], sites: [] },
    );
    await this.contracts.saveMany(contracts);
    const visitIds = await this.visits.generateManyQuietly(tenantId, contracts);
    if (run !== null && visitIds !== null) {
      await this.journal.addVisits(run, visitIds);
    }
    return {
      createdContractCount: contracts.length,
      keptContractCount: plan.keptContractCount,
      createdVisitCount: visitIds?.length ?? null,
    };
  }

  /** Le plan se construit sur les seules fiches du tenant appelant (R10). */
  async #plan(
    tenantId: Id,
    table: ReturnType<typeof parseCsv>,
    mapping: ContractColumnMapping,
    answers: ContractAnswers,
  ): Promise<ContractImportPlan> {
    const importedOn = isoDate(new Date().toISOString().slice(0, 10));
    const [contracts, units, sites, workOrders] = await Promise.all([
      this.contracts.findAll(tenantId),
      this.units.findAll(tenantId),
      this.sites.findAll(tenantId),
      this.workOrders.findAll(tenantId),
    ]);
    const workOrdersByUnit = groupBy(workOrders, (workOrder) => workOrder.unitId);
    return buildContractImportPlan(
      table,
      mapping,
      {
        contracts,
        units,
        sites,
        lastVisitOf: (unit) =>
          lastCompletedVisitOn(
            completedVisitsOf(unit, workOrdersByUnit.get(unit.id) ?? []),
            importedOn,
          ),
        importedOn,
      },
      answers,
    );
  }
}
