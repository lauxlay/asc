import type { MapResponse, SiteLocationResponse } from "@asc/contracts";
import {
  type GeoPoint,
  type Id,
  locationOf,
  maintenanceRulesOf,
  manualPlacement,
  needsLocating,
  type Placement,
  placementFromMatch,
  type Site,
  type Unit,
} from "@asc/domain";
import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import {
  CUSTOMER_REPOSITORY,
  GEOCODER,
  PLACEMENT_REPOSITORY,
  SITE_REPOSITORY,
  UNIT_REPOSITORY,
} from "../../common/tokens.js";
import { ComplianceService } from "../compliance/compliance.service.js";
import type { CustomerRepository } from "../customers/customer.repository.js";
import type { SiteRepository } from "../sites/site.repository.js";
import type { UnitRepository } from "../units/unit.repository.js";
import type { Geocoder } from "./geocoder.js";
import type { PlacementRepository } from "./placement.repository.js";

/** Immeubles cherchés en un appel : les premiers s'affichent sans attendre les derniers. */
const BATCH_SIZE = 500;

/** Après un échec, le service d'adresses n'est pas relancé à chaque lecture (R2.4). */
const RETRY_DELAY_MS = 60_000;

/** Recherche en cours pour un tenant. */
interface Search {
  isRunning: boolean;
  /** Demandée pendant la recherche : de nouveaux immeubles l'attendent peut-être. */
  isRequestedAgain: boolean;
  failedAt: number | null;
}

/**
 * Positions des immeubles et carte (spec 019).
 *
 * La recherche d'adresses se fait **après** la réponse à l'utilisateur : un
 * service extérieur lent ou en panne ne doit ni ralentir ni faire échouer une
 * création ou un import.
 */
@Injectable()
export class LocationsService {
  readonly #logger = new Logger(LocationsService.name);
  readonly #searches = new Map<Id, Search>();

  constructor(
    @Inject(PLACEMENT_REPOSITORY) private readonly placements: PlacementRepository,
    @Inject(SITE_REPOSITORY) private readonly sites: SiteRepository,
    @Inject(UNIT_REPOSITORY) private readonly units: UnitRepository,
    @Inject(CUSTOMER_REPOSITORY) private readonly customers: CustomerRepository,
    @Inject(ComplianceService) private readonly compliance: ComplianceService,
    @Inject(GEOCODER) private readonly geocoder: Geocoder | null,
  ) {}

  /** Cherche les immeubles en attente, sans faire attendre l'appelant ni échouer. */
  searchPending(tenantId: Id): void {
    const search = this.#searchOf(tenantId);
    if (search.isRunning) {
      search.isRequestedAgain = true;
      return;
    }
    if (search.failedAt !== null && Date.now() - search.failedAt < RETRY_DELAY_MS) {
      return;
    }
    search.isRunning = true;
    void this.#run(tenantId, search);
  }

  /** La carte entière : les filtres se font à l'écran, sur un parc déjà chargé. */
  async map(tenantId: Id): Promise<MapResponse> {
    const [sites, units, customers, compliance] = await Promise.all([
      this.sites.findAll(tenantId),
      this.units.findAll(tenantId),
      this.customers.findAll(tenantId),
      this.compliance.overview(tenantId, {}),
    ]);
    const placementById = await this.#placementsFor(tenantId, sites);
    const customerNameById = new Map(customers.map(({ id, name }) => [id, name]));
    const complianceByUnit = new Map(compliance.items.map((row) => [row.unitId, row]));
    const unitsBySite = new Map<Id, Unit[]>();
    for (const unit of units) {
      unitsBySite.set(unit.siteId, [...(unitsBySite.get(unit.siteId) ?? []), unit]);
    }

    return {
      evaluatedOn: compliance.evaluatedOn,
      isAddressServiceAvailable: this.#isServiceAvailable(tenantId),
      sites: sites.map((site) => ({
        id: site.id,
        name: site.name,
        addressLine: site.addressLine,
        postalCode: site.postalCode,
        city: site.city,
        customerId: site.customerId,
        customerName:
          site.customerId === null ? null : (customerNameById.get(site.customerId) ?? null),
        location: locationOf(site, placementById.get(site.id)),
        units: (unitsBySite.get(site.id) ?? []).map((unit) => ({
          id: unit.id,
          reference: unit.reference,
          equipmentType: unit.equipmentType,
          status: complianceByUnit.get(unit.id)?.status ?? "unknown",
          visitDueOn: complianceByUnit.get(unit.id)?.visit?.dueOn ?? null,
          point: ownPointOf(unit, placementById),
        })),
      })),
    };
  }

  async getSiteLocation(tenantId: Id, siteId: Id): Promise<SiteLocationResponse> {
    return this.#responseFor(tenantId, await this.#siteOf(tenantId, siteId));
  }

  async placeSite(tenantId: Id, siteId: Id, point: GeoPoint): Promise<SiteLocationResponse> {
    const site = await this.#siteOf(tenantId, siteId);
    await this.placements.save(manualPlacement(site, site.id, point));
    return this.#responseFor(tenantId, site);
  }

  /** Oublie la position : l'immeuble est cherché de nouveau d'après son adresse (R3.4). */
  async resetSite(tenantId: Id, siteId: Id): Promise<SiteLocationResponse> {
    const site = await this.#siteOf(tenantId, siteId);
    await this.placements.deleteMany(tenantId, [site.id]);
    return this.#responseFor(tenantId, site);
  }

  async placeUnit(tenantId: Id, unitId: Id, point: GeoPoint): Promise<SiteLocationResponse> {
    const unit = await this.#unitOf(tenantId, unitId);
    if (!maintenanceRulesOf(unit.equipmentType).canHaveOwnPosition) {
      throw new UnprocessableEntityException(
        "Cet appareil est dans son immeuble : il n'a pas de position à lui",
      );
    }
    const site = await this.#siteOf(tenantId, unit.siteId);
    await this.placements.save(manualPlacement(site, unit.id, point));
    return this.#responseFor(tenantId, site);
  }

  /** L'appareil revient à la position de son immeuble. */
  async resetUnit(tenantId: Id, unitId: Id): Promise<SiteLocationResponse> {
    const unit = await this.#unitOf(tenantId, unitId);
    await this.placements.deleteMany(tenantId, [unit.id]);
    return this.#responseFor(tenantId, await this.#siteOf(tenantId, unit.siteId));
  }

  /** La position d'une fiche supprimée part avec elle (R8). */
  async forget(tenantId: Id, id: Id): Promise<void> {
    await this.placements.deleteMany(tenantId, [id]);
  }

  async #responseFor(tenantId: Id, site: Site): Promise<SiteLocationResponse> {
    const placementById = await this.#placementsFor(tenantId, [site]);
    const units = (await this.units.findAll(tenantId)).filter((unit) => unit.siteId === site.id);
    return {
      location: locationOf(site, placementById.get(site.id)),
      ownUnitPoints: units.flatMap((unit) => {
        const point = ownPointOf(unit, placementById);
        return point === null ? [] : [{ unitId: unit.id, point }];
      }),
      isAddressServiceAvailable: this.#isServiceAvailable(tenantId),
    };
  }

  /** Lit les positions, et relance la recherche si l'un de ces immeubles l'attend. */
  async #placementsFor(tenantId: Id, sites: readonly Site[]): Promise<ReadonlyMap<Id, Placement>> {
    const placementById = byId(await this.placements.findAll(tenantId));
    if (sites.some((site) => needsLocating(site, placementById.get(site.id)))) {
      this.searchPending(tenantId);
    }
    return placementById;
  }

  async #run(tenantId: Id, search: Search): Promise<void> {
    try {
      do {
        search.isRequestedAgain = false;
        await this.#removeOrphans(tenantId);
        await this.#locatePending(tenantId);
        search.failedAt = null;
      } while (search.isRequestedAgain);
    } catch (error) {
      search.failedAt = Date.now();
      this.#logger.warn(
        `Recherche d'adresses interrompue : ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      search.isRunning = false;
    }
  }

  async #locatePending(tenantId: Id): Promise<void> {
    if (this.geocoder === null) {
      return;
    }
    const placementById = byId(await this.placements.findAll(tenantId));
    const pending = (await this.sites.findAll(tenantId)).filter((site) =>
      needsLocating(site, placementById.get(site.id)),
    );
    for (let start = 0; start < pending.length; start += BATCH_SIZE) {
      const batch = pending.slice(start, start + BATCH_SIZE);
      const matches = await this.geocoder.locate(
        batch.map(({ addressLine, postalCode, city }) => ({ addressLine, postalCode, city })),
      );
      await this.placements.saveCalculated(
        batch.map((site, index) => placementFromMatch(site, matches[index] ?? null)),
      );
    }
  }

  /** Un import annulé supprime des immeubles sans passer par leur fiche (R8). */
  async #removeOrphans(tenantId: Id): Promise<void> {
    // Les positions d'abord : une fiche créée pendant la lecture n'est pas orpheline.
    const placements = await this.placements.findAll(tenantId);
    const known = new Set<Id>();
    for (const { id } of await this.sites.findAll(tenantId)) {
      known.add(id);
    }
    for (const { id } of await this.units.findAll(tenantId)) {
      known.add(id);
    }
    await this.placements.deleteMany(
      tenantId,
      placements.filter(({ id }) => !known.has(id)).map(({ id }) => id),
    );
  }

  #isServiceAvailable(tenantId: Id): boolean {
    return this.geocoder !== null && this.#searchOf(tenantId).failedAt === null;
  }

  #searchOf(tenantId: Id): Search {
    const known = this.#searches.get(tenantId);
    if (known !== undefined) {
      return known;
    }
    const search: Search = { isRunning: false, isRequestedAgain: false, failedAt: null };
    this.#searches.set(tenantId, search);
    return search;
  }

  async #siteOf(tenantId: Id, siteId: Id): Promise<Site> {
    const site = await this.sites.findById(tenantId, siteId);
    if (site === null) {
      throw new NotFoundException(`Site ${siteId} introuvable`);
    }
    return site;
  }

  async #unitOf(tenantId: Id, unitId: Id): Promise<Unit> {
    const unit = await this.units.findById(tenantId, unitId);
    if (unit === null) {
      throw new NotFoundException(`Appareil ${unitId} introuvable`);
    }
    return unit;
  }
}

function byId(placements: readonly Placement[]): ReadonlyMap<Id, Placement> {
  return new Map(placements.map((placement) => [placement.id, placement]));
}

/** Un portail devenu ascenseur est de nouveau dans son immeuble (R4). */
function ownPointOf(unit: Unit, placementById: ReadonlyMap<Id, Placement>): GeoPoint | null {
  return maintenanceRulesOf(unit.equipmentType).canHaveOwnPosition
    ? (placementById.get(unit.id)?.point ?? null)
    : null;
}
