import { createHash, randomUUID } from "node:crypto";
import {
  type ImportCancellationResponse,
  type ImportRunResponse,
  MAX_CANCELLATION_BLOCKERS,
} from "@asc/contracts";
import {
  type ComparisonContext,
  changesNothing,
  type DifferenceChoices,
  forgetRecord,
  type Id,
  type ImportCancellation,
  type ImportCounts,
  type ImportKind,
  type ImportRun,
  type ImprintedRecord,
  importBaselineOf,
  importChangesOf,
  importCountsOf,
  type MovedVisit,
  NO_IMPORT_CHANGES,
  planImportCancellation,
  type SavedRecords,
  type TeamMember,
} from "@asc/domain";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  CONTACT_REPOSITORY,
  CONTRACT_REPOSITORY,
  CUSTOMER_REPOSITORY,
  IMPORT_RUN_REPOSITORY,
  SECTOR_REPOSITORY,
  SITE_REPOSITORY,
  UNIT_REPOSITORY,
  USER_REPOSITORY,
  WORK_ORDER_REPOSITORY,
} from "../../common/tokens.js";
import type { ContactRepository } from "../contacts/contact.repository.js";
import type { ContractRepository } from "../contracts/contract.repository.js";
import type { CustomerRepository } from "../customers/customer.repository.js";
import { LocationsService } from "../locations/locations.service.js";
import type { SectorRepository } from "../sectors/sector.repository.js";
import type { SiteRepository } from "../sites/site.repository.js";
import type { UnitRepository } from "../units/unit.repository.js";
import { toTeamMember, type UserRepository } from "../users/user.repository.js";
import type { WorkOrderRepository } from "../work-orders/work-order.repository.js";
import type { ImportRunRepository } from "./import-run.repository.js";

/** Qui importe, et quoi : pris du jeton et de la requête par chaque import. */
export interface ImportOrigin {
  readonly tenantId: Id;
  readonly userId: Id;
  readonly kind: ImportKind;
  readonly fileName: string | null;
}

/**
 * Journal des imports et annulation (spec 017).
 *
 * `@asc/domain` dit ce qui a changé et ce qui empêche d'annuler ; ce service
 * rassemble les fiches et écrit.
 */
@Injectable()
export class ImportJournalService {
  constructor(
    @Inject(IMPORT_RUN_REPOSITORY) private readonly runs: ImportRunRepository,
    @Inject(CUSTOMER_REPOSITORY) private readonly customers: CustomerRepository,
    @Inject(CONTACT_REPOSITORY) private readonly contacts: ContactRepository,
    @Inject(SITE_REPOSITORY) private readonly sites: SiteRepository,
    @Inject(UNIT_REPOSITORY) private readonly units: UnitRepository,
    @Inject(CONTRACT_REPOSITORY) private readonly contracts: ContractRepository,
    @Inject(WORK_ORDER_REPOSITORY) private readonly workOrders: WorkOrderRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(SECTOR_REPOSITORY) private readonly sectors: SectorRepository,
    @Inject(LocationsService) private readonly locations: LocationsService,
  ) {}

  /** Ce que l'ancien logiciel disait, pour comparer un fichier redéposé (spec 018). */
  async comparisonContext(tenantId: Id, choices: DifferenceChoices): Promise<ComparisonContext> {
    return {
      baseline: importBaselineOf(await this.runs.findAll(tenantId)),
      choices,
      fingerprintOf,
    };
  }

  /**
   * Note un import, **avant** l'écriture des fiches (R1.3) : une panne entre les
   * deux laisse un import annulable, jamais des fiches sans trace.
   *
   * `before` : les fiches d'avant, pour distinguer créer de mettre à jour.
   * `kept` : les valeurs du fichier que l'utilisateur a refusées.
   *
   * @returns `null` si l'import ne change rien (R1.2)
   */
  async record(
    { tenantId, userId, kind, fileName }: ImportOrigin,
    saved: SavedRecords,
    before: SavedRecords,
    kept: readonly ImprintedRecord[],
  ): Promise<ImportRun | null> {
    const changes = importChangesOf(saved, before, kept, fingerprintOf);
    if (changesNothing(changes)) {
      return null;
    }
    const run: ImportRun = {
      id: randomUUID(),
      tenantId,
      kind,
      fileName,
      importedAt: new Date().toISOString(),
      importedBy: userId,
      cancelledAt: null,
      cancelledBy: null,
      counts: importCountsOf(changes),
      changes,
    };
    await this.runs.save(run);
    return run;
  }

  /** Une fiche supprimée ne laisse aucune de ses valeurs au journal (spec 018, R6). */
  async forget(tenantId: Id, recordId: Id): Promise<void> {
    for (const run of await this.runs.findAll(tenantId)) {
      if (
        Object.values(run.changes.updated).some((list) => list.some(({ id }) => id === recordId))
      ) {
        await this.runs.save(forgetRecord(run, recordId));
      }
    }
  }

  /** Les visites suivent les fiches : elles complètent leur import. */
  async addVisits(
    run: ImportRun,
    {
      visitIds = [],
      movedVisits = [],
    }: { readonly visitIds?: readonly Id[]; readonly movedVisits?: readonly MovedVisit[] },
  ): Promise<void> {
    if (visitIds.length + movedVisits.length === 0) {
      return;
    }
    const changes = {
      ...run.changes,
      created: { ...run.changes.created, visitIds },
      movedVisits,
    };
    await this.runs.save({ ...run, changes, counts: importCountsOf(changes) });
  }

  /** Du plus récent au plus ancien. */
  async list(tenantId: Id): Promise<readonly ImportRunResponse[]> {
    const [runs, nameOf] = await Promise.all([
      this.runs.findAll(tenantId),
      this.#userNames(tenantId),
    ]);
    return runs.map((run) => responseOf(run, nameOf)).reverse();
  }

  /** Ce que l'annulation ferait, sans rien écrire (R4). */
  async previewCancellation(tenantId: Id, id: Id): Promise<ImportCancellationResponse> {
    const [{ run, cancellation }, nameOf] = await Promise.all([
      this.#plan(tenantId, id),
      this.#userNames(tenantId),
    ]);
    const { blockingRuns, blockers } = cancellation;
    return {
      canCancel: isPossible(cancellation),
      blockingRuns: blockingRuns.map((blocking) => responseOf(blocking, nameOf)),
      blockers: blockers.slice(0, MAX_CANCELLATION_BLOCKERS),
      blockerCount: blockers.length,
      counts: countsOf(cancellation, run),
    };
  }

  /** Tout ou rien : les obstacles sont revérifiés avant la première écriture. */
  async cancel(tenantId: Id, userId: Id, id: Id): Promise<ImportRunResponse> {
    const { run, cancellation } = await this.#plan(tenantId, id);
    if (!isPossible(cancellation)) {
      throw new ConflictException(
        "Cet import a servi depuis : rien n'a été annulé. Regardez ce qui l'empêche",
      );
    }

    // L'inverse de l'import : une fiche part avant celles qu'elle cite. Une
    // panne en route laisse l'import annulable, et recommencer finit le travail.
    const { removed, restored } = cancellation;
    await this.workOrders.deleteMany(tenantId, removed.visitIds);
    await this.workOrders.saveMany(restored.visits);
    await this.contracts.deleteMany(tenantId, removed.contractIds);
    await this.contracts.saveMany(restored.contracts);
    await this.contacts.deleteMany(tenantId, removed.contactIds);
    await this.contacts.saveMany(restored.contacts);
    await this.units.deleteMany(tenantId, removed.unitIds);
    await this.units.saveMany(restored.units);
    await this.sites.deleteMany(tenantId, removed.siteIds);
    await this.sites.saveMany(restored.sites);
    await this.customers.deleteMany(tenantId, removed.customerIds);
    await this.customers.saveMany(restored.customers);
    await this.users.deleteMany(tenantId, removed.memberIds);
    await this.#restoreMembers(tenantId, restored.members);
    await this.sectors.deleteMany(tenantId, removed.sectorIds);

    const cancelled: ImportRun = {
      ...run,
      cancelledAt: new Date().toISOString(),
      cancelledBy: userId,
      // Plus rien à défaire : ni empreinte ni valeur d'avant à garder (R2.5).
      changes: NO_IMPORT_CHANGES,
    };
    await this.runs.save(cancelled);
    // Des immeubles sont partis, d'autres ont retrouvé leur ancienne adresse.
    this.locations.searchPending(tenantId);
    return responseOf(cancelled, await this.#userNames(tenantId));
  }

  /** Le plan ne connaît pas les mots de passe : chaque compte garde le sien. */
  async #restoreMembers(tenantId: Id, members: readonly TeamMember[]): Promise<void> {
    const userById = new Map((await this.users.findAll(tenantId)).map((user) => [user.id, user]));
    await this.users.saveMany(
      members.flatMap(({ hasAccount: _hasAccount, ...member }) => {
        const user = userById.get(member.id);
        return user === undefined ? [] : [{ ...user, ...member }];
      }),
    );
  }

  async #plan(
    tenantId: Id,
    id: Id,
  ): Promise<{ readonly run: ImportRun; readonly cancellation: ImportCancellation }> {
    const runs = await this.runs.findAll(tenantId);
    const position = runs.findIndex((run) => run.id === id);
    const run = runs[position];
    if (run === undefined) {
      throw new NotFoundException(`Import ${id} introuvable`);
    }
    if (run.cancelledAt !== null) {
      throw new ConflictException("Cet import est déjà annulé");
    }
    const [customers, contacts, sites, units, contracts, workOrders, users, sectors] =
      await Promise.all([
        this.customers.findAll(tenantId),
        this.contacts.findAll(tenantId),
        this.sites.findAll(tenantId),
        this.units.findAll(tenantId),
        this.contracts.findAll(tenantId),
        this.workOrders.findAll(tenantId),
        this.users.findAll(tenantId),
        this.sectors.findAll(tenantId),
      ]);
    return {
      run,
      cancellation: planImportCancellation(
        run,
        runs.slice(position + 1),
        {
          customers,
          contacts,
          sites,
          units,
          contracts,
          sectors,
          members: users.map(toTeamMember),
          workOrders,
        },
        fingerprintOf,
      ),
    };
  }

  async #userNames(tenantId: Id): Promise<(id: Id) => string> {
    const users = await this.users.findAll(tenantId);
    const nameById = new Map(users.map((user) => [user.id, user.name]));
    return (id) => nameById.get(id) ?? "Utilisateur inconnu";
  }
}

/** Douze caractères suffisent à voir un changement, et ne rendent pas la valeur. */
function fingerprintOf(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(value ?? null))
    .digest("base64url")
    .slice(0, 12);
}

function isPossible({ blockingRuns, blockers }: ImportCancellation): boolean {
  return blockingRuns.length === 0 && blockers.length === 0;
}

function countsOf({ removed, restored }: ImportCancellation, run: ImportRun): ImportCounts {
  return {
    customers: removed.customerIds.length,
    contacts: removed.contactIds.length,
    sites: removed.siteIds.length,
    units: removed.unitIds.length,
    contracts: removed.contractIds.length,
    visits: removed.visitIds.length,
    sectors: removed.sectorIds.length,
    members: removed.memberIds.length,
    updated:
      restored.customers.length +
      restored.contacts.length +
      restored.sites.length +
      restored.units.length +
      restored.contracts.length +
      restored.members.length,
    kept: run.changes.kept.length,
  };
}

function responseOf(run: ImportRun, nameOf: (id: Id) => string): ImportRunResponse {
  return {
    id: run.id,
    kind: run.kind,
    fileName: run.fileName,
    importedAt: run.importedAt,
    importedByName: nameOf(run.importedBy),
    counts: run.counts,
    cancelledAt: run.cancelledAt,
    cancelledByName: run.cancelledBy === null ? null : nameOf(run.cancelledBy),
  };
}
