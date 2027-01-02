import { randomUUID } from "node:crypto";
import type {
  AnalyzeImportRequest,
  AnalyzeImportResponse,
  CommitImportRequest,
  CommitImportResponse,
  ImportPreviewRow,
} from "@asc/contracts";
import {
  buildImportPlan,
  type ColumnMapping,
  type Contact,
  type Customer,
  type CustomerAnswers,
  type DifferenceChoices,
  DomainError,
  type Id,
  type ImportPlan,
  isoDate,
  parseCsv,
  type Site,
  suggestColumnMapping,
  type Unit,
} from "@asc/domain";
import { Inject, Injectable } from "@nestjs/common";
import {
  CONTACT_REPOSITORY,
  CUSTOMER_REPOSITORY,
  SITE_REPOSITORY,
  UNIT_REPOSITORY,
  USER_REPOSITORY,
} from "../../common/tokens.js";
import type { ContactRepository } from "../contacts/contact.repository.js";
import { VisitRealignmentService } from "../contracts/visit-realignment.service.js";
import {
  assertExecutable,
  assertRowCount,
  comparisonResponseOf,
  contactRecordsOf,
  customerRecordsOf,
  required,
} from "../customer-import/planned-records.js";
import type { CustomerRepository } from "../customers/customer.repository.js";
import { ImportJournalService } from "../import-runs/import-journal.service.js";
import { LocationsService } from "../locations/locations.service.js";
import type { SiteRepository } from "../sites/site.repository.js";
import type { UnitRepository } from "../units/unit.repository.js";
import { toTeamMember, type UserRepository } from "../users/user.repository.js";

/** Nombre de lignes d'aperçu : de quoi vérifier la correspondance, pas de quoi relire le fichier. */
const PREVIEW_SIZE = 5;

/**
 * Import du parc depuis un CSV (spec 004).
 *
 * Le service n'a pas de stockage à lui : il lit le parc existant pour détecter
 * les doublons et réutiliser les immeubles, puis écrit par les mêmes ports que
 * la saisie manuelle. Un import n'est rien d'autre qu'une saisie en masse — il
 * ne doit pas pouvoir produire ce que la saisie interdirait.
 *
 * Toute la logique de lecture et de validation vit dans `@asc/domain` : ici on
 * orchestre, on ne décide pas.
 */
@Injectable()
export class ParcImportService {
  constructor(
    @Inject(SITE_REPOSITORY) private readonly sites: SiteRepository,
    @Inject(UNIT_REPOSITORY) private readonly units: UnitRepository,
    @Inject(CUSTOMER_REPOSITORY) private readonly customers: CustomerRepository,
    @Inject(CONTACT_REPOSITORY) private readonly contacts: ContactRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(ImportJournalService) private readonly journal: ImportJournalService,
    @Inject(VisitRealignmentService) private readonly visits: VisitRealignmentService,
    @Inject(LocationsService) private readonly locations: LocationsService,
  ) {}

  /** Analyse sans rien écrire : deux analyses laissent le parc identique. */
  async analyze(tenantId: Id, request: AnalyzeImportRequest): Promise<AnalyzeImportResponse> {
    const table = parseCsv(request.csv);
    assertRowCount(table.rows.length);

    const suggestedMapping = suggestColumnMapping(table.headers);
    const mapping = request.mapping ?? suggestedMapping;
    const { plan, siteByKey } = await this.#plan(tenantId, table, mapping, request);
    const customerNames = new Map(plan.customers.map(({ key, name }) => [key, name]));

    return {
      separator: table.separator,
      headers: [...table.headers],
      mapping,
      suggestedMapping,
      rowCount: table.rows.length,
      createdSiteCount: plan.createdSiteCount,
      reusedSiteCount: plan.reusedSiteCount,
      unitCount: plan.units.length,
      reusedUnitCount: plan.reusedUnitCount,
      createdCustomerCount: createdCustomerCountOf(plan),
      createdContactCount: plan.contacts.length,
      untypedCustomerCount: plan.untypedCustomerCount,
      customerMatches: plan.matches.map((match) => ({
        ...match,
        candidates: [...match.candidates],
      })),
      comparison: comparisonResponseOf(plan.comparison),
      issues: plan.issues.map((issue) => ({ ...issue })),
      notices: [...plan.notices],
      preview: plan.units.slice(0, PREVIEW_SIZE).map((unit): ImportPreviewRow => {
        const site = siteByKey(plan, unit.siteKey);
        return {
          lineNumber: unit.lineNumber,
          siteName: site.name,
          addressLine: site.addressLine,
          postalCode: site.postalCode,
          city: site.city,
          reference: unit.reference,
          equipmentType: unit.equipmentType,
          commissionedOn: unit.commissionedOn,
          lastStatutoryInspectionOn: unit.lastStatutoryInspectionOn,
          lastVisitBeforeTakeoverOn: unit.lastVisitBeforeTakeoverOn,
          customerName:
            site.customerKey === null ? null : (customerNames.get(site.customerKey) ?? null),
          siteIsNew: site.existingId === null,
        };
      }),
    };
  }

  /**
   * Exécute l'import, en entier ou pas du tout (spec 004, R4.3).
   *
   * La validation est intégralement faite avant la première écriture : un
   * fichier fautif ne laisse aucune trace.
   */
  async commit(
    tenantId: Id,
    userId: Id,
    request: CommitImportRequest,
  ): Promise<CommitImportResponse> {
    const table = parseCsv(request.csv);
    assertRowCount(table.rows.length);

    const { plan, before } = await this.#plan(tenantId, table, request.mapping, request);
    assertExecutable(plan.issues);

    const customerRecords = customerRecordsOf(tenantId, plan.customers, before.customers);
    const existingSiteById = new Map(before.sites.map((site) => [site.id, site]));
    const siteIdByKey = new Map<string, Id>();
    const sitesToSave: Site[] = [];
    for (const planned of plan.sites) {
      const customerId =
        planned.customerKey === null ? null : customerRecords.idOf(planned.customerKey);
      const known =
        planned.existingId === null ? undefined : existingSiteById.get(planned.existingId);
      if (known !== undefined) {
        siteIdByKey.set(planned.key, known.id);
        if (planned.changed) {
          sitesToSave.push({
            ...known,
            customerId,
            name: planned.name,
            addressLine: planned.addressLine,
            postalCode: planned.postalCode,
            city: planned.city,
            accessInfo: planned.accessInfo,
            usualTechnicianId: planned.usualTechnicianId,
            originRefs: planned.originRefs,
          });
        }
        continue;
      }
      const id = randomUUID();
      siteIdByKey.set(planned.key, id);
      sitesToSave.push({
        id,
        tenantId,
        customerId,
        name: planned.name,
        addressLine: planned.addressLine,
        postalCode: planned.postalCode,
        city: planned.city,
        accessInfo: planned.accessInfo,
        usualTechnicianId: planned.usualTechnicianId,
        originRefs: planned.originRefs,
      });
    }

    const siteIdOf = (key: string): Id => required(siteIdByKey, key, "Immeuble");
    const createdUnits = plan.units.map(
      (planned): Unit => ({
        id: randomUUID(),
        tenantId,
        siteId: siteIdOf(planned.siteKey),
        equipmentType: planned.equipmentType,
        reference: planned.reference,
        commissionedOn: planned.commissionedOn,
        lastStatutoryInspectionOn: planned.lastStatutoryInspectionOn,
        lastVisitBeforeTakeoverOn: planned.lastVisitBeforeTakeoverOn,
        originRefs: planned.originRefs,
      }),
    );
    const unitsToSave = [...createdUnits, ...plan.updatedUnits];
    const contactsToSave = [
      ...contactRecordsOf(tenantId, plan.contacts, customerRecords.idOf, siteIdOf),
      ...plan.updatedContacts,
    ];

    const run = await this.journal.record(
      { tenantId, userId, kind: "parc", fileName: request.fileName },
      {
        customers: customerRecords.toSave,
        sites: sitesToSave,
        units: unitsToSave,
        contacts: contactsToSave,
      },
      before,
      plan.comparison.kept,
    );
    // Chaque fiche est écrite après celles qu'elle cite : une panne en cours de
    // route ne laisse aucun lien vers une fiche absente.
    await this.customers.saveMany(customerRecords.toSave);
    await this.sites.saveMany(sitesToSave);
    await this.units.saveMany(unitsToSave);
    await this.contacts.saveMany(contactsToSave);
    this.locations.searchPending(tenantId);

    // Une dernière visite plus récente déplace les visites à venir (spec 018, R5.1).
    const lastVisitById = new Map(
      before.units.map((unit) => [unit.id, unit.lastVisitBeforeTakeoverOn]),
    );
    const movedVisits = await this.visits.realignManyQuietly(
      tenantId,
      plan.updatedUnits
        .filter((unit) => unit.lastVisitBeforeTakeoverOn !== lastVisitById.get(unit.id))
        .map((unit) => unit.id),
    );
    if (run !== null) {
      await this.journal.addVisits(run, { movedVisits });
    }

    return {
      createdSiteCount: plan.createdSiteCount,
      reusedSiteCount: plan.reusedSiteCount,
      createdUnitCount: plan.units.length,
      createdCustomerCount: createdCustomerCountOf(plan),
      createdContactCount: plan.contacts.length,
      updatedRecordCount:
        [...plan.customers, ...plan.sites].filter(
          ({ existingId, changed }) => existingId !== null && changed,
        ).length +
        plan.updatedUnits.length +
        plan.updatedContacts.length,
    };
  }

  /** Le plan est construit sur le parc du tenant appelant, jamais au-delà (R7). */
  async #plan(
    tenantId: Id,
    table: Parameters<typeof buildImportPlan>[0],
    mapping: ColumnMapping,
    answers: CustomerAnswers & { readonly differenceChoices: DifferenceChoices },
  ): Promise<{
    readonly plan: ImportPlan;
    readonly before: {
      readonly customers: readonly Customer[];
      readonly contacts: readonly Contact[];
      readonly sites: readonly Site[];
      readonly units: readonly Unit[];
    };
    readonly siteByKey: (plan: ImportPlan, key: string) => ImportPlan["sites"][number];
  }> {
    const [sites, units, customers, contacts, users, comparison] = await Promise.all([
      this.sites.findAll(tenantId),
      this.units.findAll(tenantId),
      this.customers.findAll(tenantId),
      this.contacts.findAll(tenantId),
      this.users.findAll(tenantId),
      this.journal.comparisonContext(tenantId, answers.differenceChoices),
    ]);
    const importedOn = isoDate(new Date().toISOString().slice(0, 10));
    const plan = buildImportPlan(table, mapping, sites, units, importedOn, {
      customers,
      contacts,
      answers,
      team: users.map(toTeamMember),
      comparison,
    });

    return {
      plan,
      before: { customers, contacts, sites, units },
      siteByKey: (current, key) => {
        const site = current.sites.find((candidate) => candidate.key === key);
        if (site === undefined) {
          throw new DomainError(`Immeuble introuvable pour la clé ${key}`);
        }
        return site;
      },
    };
  }
}

function createdCustomerCountOf(plan: ImportPlan): number {
  return plan.customers.filter((customer) => customer.existingId === null).length;
}
