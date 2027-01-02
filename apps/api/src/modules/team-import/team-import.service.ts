import { randomUUID } from "node:crypto";
import type {
  AnalyzeTeamImportRequest,
  AnalyzeTeamImportResponse,
  CommitTeamImportRequest,
  CommitTeamImportResponse,
} from "@asc/contracts";
import {
  buildTeamImportPlan,
  type DifferenceChoices,
  type Id,
  type PlannedMember,
  parseCsv,
  type Sector,
  suggestTeamColumnMapping,
  type TeamColumnMapping,
  type TeamImportPlan,
  type TeamMember,
  workingDaysLabel,
} from "@asc/domain";
import { Inject, Injectable } from "@nestjs/common";
import { SECTOR_REPOSITORY, USER_REPOSITORY } from "../../common/tokens.js";
import {
  assertExecutable,
  assertRowCount,
  comparisonResponseOf,
} from "../customer-import/planned-records.js";
import { ImportJournalService } from "../import-runs/import-journal.service.js";
import type { SectorRepository } from "../sectors/sector.repository.js";
import { type PersistedUser, toTeamMember, type UserRepository } from "../users/user.repository.js";

const PREVIEW_SIZE = 5;

/**
 * Import de l'équipe (spec 020, R6). Même forme que les autres imports :
 * analyser sans rien écrire, puis confirmer en renvoyant le fichier.
 */
@Injectable()
export class TeamImportService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(SECTOR_REPOSITORY) private readonly sectors: SectorRepository,
    @Inject(ImportJournalService) private readonly journal: ImportJournalService,
  ) {}

  async analyze(
    tenantId: Id,
    request: AnalyzeTeamImportRequest,
  ): Promise<AnalyzeTeamImportResponse> {
    const table = parseCsv(request.csv);
    assertRowCount(table.rows.length);
    const mapping = request.mapping ?? suggestTeamColumnMapping(table.headers);
    const { plan, sectors } = await this.#plan(tenantId, table, mapping, request.differenceChoices);
    const sectorNames = new Map([
      ...sectors.map(({ id, name }) => [id, name] as const),
      ...plan.sectors.map(({ key, name }) => [key, name] as const),
    ]);
    return {
      headers: [...table.headers],
      mapping,
      rowCount: table.rows.length,
      ...countsOf(plan),
      comparison: comparisonResponseOf(plan.comparison),
      issues: [...plan.issues],
      notices: [...plan.notices],
      preview: plan.created.slice(0, PREVIEW_SIZE).map((member) => ({
        name: member.name,
        originRefs: [...member.originRefs],
        sectorNames: member.sectorIds.flatMap((id) => sectorNames.get(id) ?? []),
        workingDays: workingDaysLabel(member.workingDays),
        qualificationNames: member.qualifications.map(({ name }) => name),
      })),
    };
  }

  /** Tout ou rien : la validation est finie avant la première écriture. */
  async commit(
    tenantId: Id,
    userId: Id,
    request: CommitTeamImportRequest,
  ): Promise<CommitTeamImportResponse> {
    const table = parseCsv(request.csv);
    assertRowCount(table.rows.length);
    const { plan, users } = await this.#plan(
      tenantId,
      table,
      request.mapping,
      request.differenceChoices,
    );
    assertExecutable(plan.issues);

    const idByKey = new Map(plan.sectors.map(({ key }) => [key, randomUUID()]));
    const sectors = plan.sectors.map(
      ({ key, name, postalCodes }): Sector => ({
        id: idByKey.get(key) ?? key,
        tenantId,
        name,
        postalCodes,
        originRefs: [name],
      }),
    );
    const withSectorIds = <Member extends Pick<TeamMember, "sectorIds">>(
      member: Member,
    ): Member => ({
      ...member,
      sectorIds: member.sectorIds.map((id) => idByKey.get(id) ?? id).sort(),
    });

    const userById = new Map(users.map((user) => [user.id, user]));
    const saved: readonly PersistedUser[] = [
      ...plan.created.map((member) => newUserOf(tenantId, withSectorIds(member))),
      ...plan.updated.map(withSectorIds).map(({ hasAccount: _hasAccount, ...member }) => ({
        ...member,
        passwordHash: userById.get(member.id)?.passwordHash ?? null,
      })),
    ];
    await this.journal.record(
      { tenantId, userId, kind: "team", fileName: request.fileName },
      // Le journal reçoit les fiches du domaine : jamais le mot de passe haché.
      { sectors, members: saved.map(toTeamMember) },
      { members: users.map(toTeamMember) },
      plan.comparison.kept,
    );
    await this.sectors.saveMany(sectors);
    await this.users.saveMany(saved);
    return { ...countsOf(plan), updatedRecordCount: plan.updated.length };
  }

  /** Le plan se construit sur la seule équipe du tenant appelant (R9). */
  async #plan(
    tenantId: Id,
    table: ReturnType<typeof parseCsv>,
    mapping: TeamColumnMapping,
    choices: DifferenceChoices,
  ): Promise<{
    readonly plan: TeamImportPlan;
    readonly users: readonly PersistedUser[];
    readonly sectors: readonly Sector[];
  }> {
    const [users, sectors, comparison] = await Promise.all([
      this.users.findAll(tenantId),
      this.sectors.findAll(tenantId),
      this.journal.comparisonContext(tenantId, choices),
    ]);
    return {
      plan: buildTeamImportPlan(table, mapping, users.map(toTeamMember), sectors, comparison),
      users,
      sectors,
    };
  }
}

/** Technicien, actif, sur le terrain et sans compte (R6.6). */
function newUserOf(tenantId: Id, member: PlannedMember): PersistedUser {
  return {
    id: randomUUID(),
    tenantId,
    ...member,
    role: "technician",
    active: true,
    isFieldWorker: true,
    passwordHash: null,
  };
}

function countsOf(plan: TeamImportPlan): Omit<CommitTeamImportResponse, "updatedRecordCount"> {
  return {
    createdMemberCount: plan.created.length,
    reusedMemberCount: plan.reusedCount,
    createdSectorCount: plan.sectors.length,
  };
}
