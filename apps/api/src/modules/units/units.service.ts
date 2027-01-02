import { randomUUID } from "node:crypto";
import type { CreateUnitRequest, UpdateUnitRequest } from "@asc/contracts";
import { type Id, type IsoDate, isAfter, isoDate, type Unit } from "@asc/domain";
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { SITE_REPOSITORY, UNIT_REPOSITORY } from "../../common/tokens.js";
import { VisitRealignmentService } from "../contracts/visit-realignment.service.js";
import { LocationsService } from "../locations/locations.service.js";
import type { SiteRepository } from "../sites/site.repository.js";
import type { UnitRepository } from "./unit.repository.js";

/**
 * Orchestration du parc d'appareils.
 *
 * Le service dépend des **ports**, jamais d'une implémentation (ADR-001), et
 * reçoit toujours le `tenantId` du jeton : aucune méthode ne peut lire ou
 * écrire hors du tenant de l'appelant.
 */
@Injectable()
export class UnitsService {
  constructor(
    @Inject(UNIT_REPOSITORY) private readonly units: UnitRepository,
    @Inject(SITE_REPOSITORY) private readonly sites: SiteRepository,
    @Inject(VisitRealignmentService) private readonly visits: VisitRealignmentService,
    @Inject(LocationsService) private readonly locations: LocationsService,
  ) {}

  /** `siteId` restreint la liste aux appareils d'un immeuble. */
  async list(tenantId: Id, siteId: Id | undefined): Promise<readonly Unit[]> {
    const units = await this.units.findAll(tenantId);
    if (siteId === undefined) {
      return units;
    }
    return units.filter((unit) => unit.siteId === siteId);
  }

  async getById(tenantId: Id, id: Id): Promise<Unit> {
    const unit = await this.units.findById(tenantId, id);
    if (unit === null) {
      throw new NotFoundException(`Appareil ${id} introuvable`);
    }
    return unit;
  }

  /** L'identifiant est un UUID généré par l'application (ADR-001). */
  async create(tenantId: Id, input: CreateUnitRequest): Promise<Unit> {
    await this.#assertSiteExists(tenantId, input.siteId);
    assertAlreadyHappened(input.lastVisitBeforeTakeoverOn);

    const unit: Unit = {
      id: randomUUID(),
      tenantId,
      siteId: input.siteId,
      equipmentType: input.equipmentType,
      reference: input.reference,
      commissionedOn: input.commissionedOn,
      lastStatutoryInspectionOn: input.lastStatutoryInspectionOn,
      lastVisitBeforeTakeoverOn: input.lastVisitBeforeTakeoverOn,
      originRefs: [],
    };
    await this.units.save(unit);
    return unit;
  }

  /** PATCH : seuls les champs fournis remplacent l'existant. */
  async update(tenantId: Id, id: Id, changes: UpdateUnitRequest): Promise<Unit> {
    const current = await this.getById(tenantId, id);
    if (changes.siteId !== undefined) {
      await this.#assertSiteExists(tenantId, changes.siteId);
    }
    assertAlreadyHappened(changes.lastVisitBeforeTakeoverOn ?? null);

    const updated: Unit = {
      ...current,
      ...(changes.siteId === undefined ? {} : { siteId: changes.siteId }),
      ...(changes.equipmentType === undefined ? {} : { equipmentType: changes.equipmentType }),
      ...(changes.reference === undefined ? {} : { reference: changes.reference }),
      ...(changes.commissionedOn === undefined ? {} : { commissionedOn: changes.commissionedOn }),
      ...(changes.lastStatutoryInspectionOn === undefined
        ? {}
        : { lastStatutoryInspectionOn: changes.lastStatutoryInspectionOn }),
      ...(changes.lastVisitBeforeTakeoverOn === undefined
        ? {}
        : { lastVisitBeforeTakeoverOn: changes.lastVisitBeforeTakeoverOn }),
    };
    await this.units.save(updated);
    if (updated.lastVisitBeforeTakeoverOn !== current.lastVisitBeforeTakeoverOn) {
      // L'échéance vient de bouger : les visites à venir suivent (spec 014, R4.2).
      await this.visits.realignQuietly(tenantId, id);
    }
    return updated;
  }

  async delete(tenantId: Id, id: Id): Promise<void> {
    if (!(await this.units.deleteById(tenantId, id))) {
      throw new NotFoundException(`Appareil ${id} introuvable`);
    }
    await this.locations.forget(tenantId, id);
  }

  /**
   * Un appareil est toujours rattaché à un immeuble existant (spec 002, R1).
   *
   * Le site d'un autre tenant est traité comme inconnu — même code, même
   * message : un écart révélerait l'existence de la donnée d'autrui.
   */
  async #assertSiteExists(tenantId: Id, siteId: Id): Promise<void> {
    if ((await this.sites.findById(tenantId, siteId)) === null) {
      throw new BadRequestException(`Site ${siteId} introuvable`);
    }
  }
}

/** Une visite « déjà faite » ne peut pas être dans le futur (spec 014, R2.2). */
function assertAlreadyHappened(visitedOn: IsoDate | null): void {
  const today = isoDate(new Date().toISOString().slice(0, 10));
  if (visitedOn !== null && isAfter(visitedOn, today)) {
    throw new UnprocessableEntityException(
      "La dernière visite avant reprise ne peut pas être dans le futur",
    );
  }
}
