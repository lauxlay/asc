import { randomUUID } from "node:crypto";
import type { CreateSectorRequest, UpdateSectorRequest } from "@asc/contracts";
import { type Id, normalizeSearchText, type Sector } from "@asc/domain";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { SECTOR_REPOSITORY, USER_REPOSITORY } from "../../common/tokens.js";
import type { UserRepository } from "../users/user.repository.js";
import type { SectorRepository } from "./sector.repository.js";

/** Secteurs et leurs codes postaux (spec 020, R3). */
@Injectable()
export class SectorsService {
  constructor(
    @Inject(SECTOR_REPOSITORY) private readonly sectors: SectorRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
  ) {}

  async list(tenantId: Id): Promise<readonly Sector[]> {
    return this.sectors.findAll(tenantId);
  }

  async create(tenantId: Id, { name, postalCodes }: CreateSectorRequest): Promise<Sector> {
    const sector: Sector = {
      id: randomUUID(),
      tenantId,
      name,
      postalCodes: sorted(postalCodes),
      originRefs: [],
    };
    await this.#assertFree(sector);
    await this.sectors.save(sector);
    return sector;
  }

  async update(tenantId: Id, id: Id, changes: UpdateSectorRequest): Promise<Sector> {
    const current = await this.#require(tenantId, id);
    const updated: Sector = {
      ...current,
      ...(changes.name === undefined ? {} : { name: changes.name }),
      ...(changes.postalCodes === undefined ? {} : { postalCodes: sorted(changes.postalCodes) }),
    };
    await this.#assertFree(updated);
    await this.sectors.save(updated);
    return updated;
  }

  /** Un secteur encore donné à une personne ne se supprime pas (R3.4). */
  async delete(tenantId: Id, id: Id): Promise<void> {
    const { name } = await this.#require(tenantId, id);
    const members = (await this.users.findAll(tenantId)).filter(({ sectorIds }) =>
      sectorIds.includes(id),
    );
    if (members.length > 0) {
      throw new ConflictException(
        `« ${name} » est encore le secteur de ${members.map((member) => member.name).join(", ")} : retirez-le d'abord de sa fiche`,
      );
    }
    await this.sectors.deleteMany(tenantId, [id]);
  }

  /** Un nom et un code postal ne désignent qu'un secteur (R3.2). */
  async #assertFree(sector: Sector): Promise<void> {
    for (const other of await this.sectors.findAll(sector.tenantId)) {
      if (other.id === sector.id) {
        continue;
      }
      if (normalizeSearchText(other.name) === normalizeSearchText(sector.name)) {
        throw new ConflictException(`Le secteur « ${other.name} » existe déjà`);
      }
      const shared = sector.postalCodes.find((code) => other.postalCodes.includes(code));
      if (shared !== undefined) {
        throw new ConflictException(`Le code postal ${shared} est déjà dans « ${other.name} »`);
      }
    }
  }

  async #require(tenantId: Id, id: Id): Promise<Sector> {
    const sector = await this.sectors.findById(tenantId, id);
    if (sector === null) {
      throw new NotFoundException(`Secteur ${id} introuvable`);
    }
    return sector;
  }
}

const sorted = (postalCodes: readonly string[]): readonly string[] =>
  [...new Set(postalCodes)].sort();
