import type { Contact, Contract, Customer, Id, Site, Unit, WorkOrder } from "../entities.js";
import { isTerminalStatus } from "../work-orders/status-transitions.js";
import {
  type CreatedRecord,
  type FingerprintOf,
  type ImportRun,
  isUntouchedVisit,
  matchesImprint,
  type PreviousSite,
} from "./import-run.js";

/** Annulation d'un import (spec 017, R2 et R3). */

/** Toutes les fiches du tenant appelant, et elles seules (R5). */
export interface ParkRecords {
  readonly customers: readonly Customer[];
  readonly contacts: readonly Contact[];
  readonly sites: readonly Site[];
  readonly units: readonly Unit[];
  readonly contracts: readonly Contract[];
  readonly workOrders: readonly WorkOrder[];
}

export interface ImportCancellation {
  /** Imports suivants qui s'appuient sur celui-ci, à annuler d'abord (R3.4). */
  readonly blockingRuns: readonly ImportRun[];
  /** Autres obstacles, en clair. Vides tous les deux = annulable. */
  readonly blockers: readonly string[];
  readonly removed: {
    readonly customerIds: readonly Id[];
    readonly contactIds: readonly Id[];
    readonly siteIds: readonly Id[];
    readonly unitIds: readonly Id[];
    readonly contractIds: readonly Id[];
    readonly visitIds: readonly Id[];
  };
  /** Fiches remises comme avant (R2.2). */
  readonly restored: {
    readonly customers: readonly Customer[];
    readonly sites: readonly Site[];
  };
}

/**
 * Dit ce que l'annulation de `run` ferait, et ce qui l'empêche.
 *
 * Le principe : on imagine le parc **après** l'annulation, et on cherche ce qui
 * ne tiendrait plus debout.
 *
 * `laterRuns` : les imports faits ensuite, annulés ou non.
 */
export function planImportCancellation(
  run: ImportRun,
  laterRuns: readonly ImportRun[],
  park: ParkRecords,
  fingerprintOf: FingerprintOf,
): ImportCancellation {
  const { created, updated } = run.changes;
  const laterRunByRecord = indexLaterRuns(laterRuns);
  const blockingRuns = new Set<ImportRun>();
  const blockers: string[] = [];

  /** Un import suivant est nommé une fois, au lieu de ses centaines de fiches. */
  const block = (recordId: Id, message: string): void => {
    const later = laterRunByRecord.get(recordId);
    if (later === undefined) {
      blockers.push(message);
    } else {
      blockingRuns.add(later);
    }
  };

  const siteNames = new Map(park.sites.map((site) => [site.id, site.name]));
  const unitById = new Map(park.units.map((unit) => [unit.id, unit]));
  const label = {
    customer: ({ name }: Customer) => `le client « ${name} »`,
    contact: ({ name }: Contact) => `le contact « ${name} »`,
    site: ({ name }: Site) => `l'immeuble « ${name} »`,
    unit: ({ reference, siteId }: Unit) =>
      `l'appareil « ${reference} » (${siteNames.get(siteId) ?? "immeuble inconnu"})`,
    contract: ({ reference }: Contract) => `le contrat « ${reference} »`,
    workOrder: ({ reference, type }: WorkOrder) =>
      `${type === "visit" ? "la visite" : "l'OT"} ${reference}`,
  };

  /** Fiches de l'import encore là ; celles supprimées à la main n'empêchent rien (R2.3). */
  const stillThere = <Item extends { readonly id: Id }>(
    records: readonly CreatedRecord[],
    items: readonly Item[],
    labelOf: (item: Item) => string,
  ): ReadonlyMap<Id, Item> => {
    const imprintById = new Map(records.map(({ id, imprint }) => [id, imprint]));
    const found = new Map<Id, Item>();
    for (const item of items) {
      const imprint = imprintById.get(item.id);
      if (imprint === undefined) {
        continue;
      }
      found.set(item.id, item);
      if (!matchesImprint(item, imprint, fingerprintOf)) {
        block(item.id, `Modifié depuis : ${labelOf(item)}`);
      }
    }
    return found;
  };

  const customers = stillThere(created.customers, park.customers, label.customer);
  const contacts = stillThere(created.contacts, park.contacts, label.contact);
  const sites = stillThere(created.sites, park.sites, label.site);
  const units = stillThere(created.units, park.units, label.unit);
  const contracts = stillThere(created.contracts, park.contracts, label.contract);
  const completedCustomers = stillThere(updated.customers, park.customers, label.customer);
  const completedSites = stillThere(updated.sites, park.sites, label.site);

  const generatedVisitIds = new Set(created.visitIds);
  const visits = new Map<Id, WorkOrder>();
  for (const workOrder of park.workOrders) {
    if (generatedVisitIds.has(workOrder.id)) {
      visits.set(workOrder.id, workOrder);
      if (!isUntouchedVisit(workOrder)) {
        block(workOrder.id, `Déjà utilisée : ${label.workOrder(workOrder)}`);
      }
    }
  }

  const restoredCustomers = updated.customers.flatMap(({ id, previous }) => {
    const current = completedCustomers.get(id);
    return current === undefined ? [] : [{ ...current, originRefs: previous.originRefs }];
  });
  const restoredSites = new Map(
    updated.sites.flatMap(({ id, previous }) => {
      const current = completedSites.get(id);
      return current === undefined ? [] : [[id, restoredSite(current, previous)] as const];
    }),
  );

  // Ce qui resterait après l'annulation, et qui pointerait dans le vide (R3.3).
  const dependsOn = (id: Id, text: string): void => block(id, `Ajouté depuis : ${text}`);

  for (const contact of park.contacts) {
    if (contacts.has(contact.id)) {
      continue;
    }
    const site = contact.siteId === null ? undefined : restoredSites.get(contact.siteId);
    if (
      customers.has(contact.customerId) ||
      (contact.siteId !== null && sites.has(contact.siteId)) ||
      // Un contact d'immeuble appartient au client de l'immeuble (spec 003, R2).
      (site !== undefined && site.customerId !== contact.customerId)
    ) {
      dependsOn(contact.id, label.contact(contact));
    }
  }
  for (const site of park.sites) {
    const { customerId } = restoredSites.get(site.id) ?? site;
    if (!sites.has(site.id) && customerId !== null && customers.has(customerId)) {
      dependsOn(site.id, `${label.site(site)}, rattaché à un client de l'import`);
    }
  }
  for (const unit of park.units) {
    if (!units.has(unit.id) && sites.has(unit.siteId)) {
      dependsOn(unit.id, label.unit(unit));
    }
  }
  const stillCovered = new Set<Id>();
  for (const contract of park.contracts) {
    if (contracts.has(contract.id)) {
      continue;
    }
    for (const unitId of contract.unitIds) {
      stillCovered.add(unitId);
    }
    if (contract.unitIds.some((unitId) => units.has(unitId))) {
      dependsOn(contract.id, label.contract(contract));
    }
  }

  const uncovered = new Set(
    [...contracts.values()]
      .flatMap((contract) => contract.unitIds)
      .filter((unitId) => !stillCovered.has(unitId) && unitById.has(unitId)),
  );
  for (const workOrder of park.workOrders) {
    if (visits.has(workOrder.id)) {
      continue;
    }
    // Une visite générée plus tard pour un contrat qui disparaîtrait.
    const isOrphanVisit =
      workOrder.type === "visit" &&
      !isTerminalStatus(workOrder.status) &&
      workOrder.reportedAt >= run.importedAt &&
      uncovered.has(workOrder.unitId);
    if (
      units.has(workOrder.unitId) ||
      (workOrder.followUpOf !== null && visits.has(workOrder.followUpOf)) ||
      isOrphanVisit
    ) {
      dependsOn(workOrder.id, label.workOrder(workOrder));
    }
  }

  return {
    blockingRuns: [...blockingRuns],
    blockers,
    removed: {
      customerIds: [...customers.keys()],
      contactIds: [...contacts.keys()],
      siteIds: [...sites.keys()],
      unitIds: [...units.keys()],
      contractIds: [...contracts.keys()],
      visitIds: [...visits.keys()],
    },
    restored: { customers: restoredCustomers, sites: [...restoredSites.values()] },
  };
}

function restoredSite(current: Site, previous: PreviousSite): Site {
  return {
    ...current,
    customerId: previous.customerId === undefined ? current.customerId : previous.customerId,
    accessInfo: previous.accessInfo === undefined ? current.accessInfo : previous.accessInfo,
    originRefs: previous.originRefs ?? current.originRefs,
  };
}

/** Fiche → import suivant qui l'a créée ou complétée. */
function indexLaterRuns(laterRuns: readonly ImportRun[]): ReadonlyMap<Id, ImportRun> {
  const index = new Map<Id, ImportRun>();
  for (const run of laterRuns) {
    if (run.cancelledAt !== null) {
      continue;
    }
    const { created, updated } = run.changes;
    for (const { id } of [
      ...created.customers,
      ...created.contacts,
      ...created.sites,
      ...created.units,
      ...created.contracts,
      ...updated.customers,
      ...updated.sites,
    ]) {
      index.set(id, run);
    }
    for (const id of created.visitIds) {
      index.set(id, run);
    }
  }
  return index;
}
