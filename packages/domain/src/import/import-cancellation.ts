import { conflictingUnitIds } from "../contracts/contract-rules.js";
import type {
  Contact,
  Contract,
  Customer,
  Id,
  Sector,
  Site,
  TeamMember,
  Unit,
  WorkOrder,
} from "../entities.js";
import { isTerminalStatus } from "../work-orders/status-transitions.js";
import {
  type FingerprintOf,
  type ImportRun,
  type ImprintedRecord,
  isUntouchedVisit,
  matchesImprint,
  type UpdatedRecord,
} from "./import-run.js";

/** Annulation d'un import (spec 017, R2 et R3). */

/** Toutes les fiches du tenant appelant, et elles seules (R5). */
export interface ParkRecords {
  readonly customers: readonly Customer[];
  readonly contacts: readonly Contact[];
  readonly sites: readonly Site[];
  readonly units: readonly Unit[];
  readonly contracts: readonly Contract[];
  readonly sectors: readonly Sector[];
  readonly members: readonly TeamMember[];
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
    readonly sectorIds: readonly Id[];
    readonly memberIds: readonly Id[];
    readonly visitIds: readonly Id[];
  };
  /** Fiches remises comme avant (R2.2). */
  readonly restored: {
    readonly customers: readonly Customer[];
    readonly contacts: readonly Contact[];
    readonly sites: readonly Site[];
    readonly units: readonly Unit[];
    readonly contracts: readonly Contract[];
    readonly members: readonly TeamMember[];
    /** Visites recalées par l'import, à leur date d'avant (spec 018, R6). */
    readonly visits: readonly WorkOrder[];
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
    sector: ({ name }: Sector) => `le secteur « ${name} »`,
    member: ({ name }: TeamMember) => `la fiche de ${name}`,
    workOrder: ({ reference, type }: WorkOrder) =>
      `${type === "visit" ? "la visite" : "l'OT"} ${reference}`,
  };

  /** Fiches de l'import encore là ; celles supprimées à la main n'empêchent rien (R2.3). */
  const stillThere = <Item extends { readonly id: Id }>(
    records: readonly ImprintedRecord[],
    items: readonly Item[],
    labelOf: (item: Item) => string,
    isAlreadyRestored: (item: Item) => boolean = () => false,
  ): ReadonlyMap<Id, Item> => {
    const imprintById = new Map(records.map(({ id, imprint }) => [id, imprint]));
    const found = new Map<Id, Item>();
    for (const item of items) {
      const imprint = imprintById.get(item.id);
      if (imprint === undefined) {
        continue;
      }
      found.set(item.id, item);
      if (!matchesImprint(item, imprint, fingerprintOf) && !isAlreadyRestored(item)) {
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
  const sectors = stillThere(created.sectors, park.sectors, label.sector);
  const members = stillThere(created.members, park.members, label.member);

  /** Fiches mises à jour, telles qu'elles étaient avant (R2.2). */
  const restoredOf = <Item extends { readonly id: Id }>(
    records: readonly UpdatedRecord<Item>[],
    items: readonly Item[],
    labelOf: (item: Item) => string,
  ): ReadonlyMap<Id, Item> => {
    const previousById = new Map(records.map(({ id, previous }) => [id, previous]));
    // Déjà remise comme avant : à la main, ou par une annulation interrompue
    // qu'on reprend.
    const found = stillThere(records, items, labelOf, (item) =>
      Object.entries(restored(item, previousById.get(item.id) ?? {})).every(([field, value]) =>
        matchesImprint(item, { [field]: fingerprintOf(value) }, fingerprintOf),
      ),
    );
    return new Map(
      records.flatMap(({ id, previous }) => {
        const current = found.get(id);
        return current === undefined ? [] : [[id, restored(current, previous)] as const];
      }),
    );
  };
  const restoredCustomers = restoredOf(updated.customers, park.customers, label.customer);
  const restoredContacts = restoredOf(updated.contacts, park.contacts, label.contact);
  const restoredSites = restoredOf(updated.sites, park.sites, label.site);
  const restoredUnits = restoredOf(updated.units, park.units, label.unit);
  const restoredContracts = restoredOf(updated.contracts, park.contracts, label.contract);
  const restoredMembers = restoredOf(updated.members, park.members, label.member);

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
    const { customerId, usualTechnicianId } = restoredSites.get(site.id) ?? site;
    if (sites.has(site.id)) {
      continue;
    }
    if (customerId !== null && customers.has(customerId)) {
      dependsOn(site.id, `${label.site(site)}, rattaché à un client de l'import`);
    }
    const technician = members.get(usualTechnicianId ?? "");
    if (technician !== undefined) {
      dependsOn(site.id, `${label.site(site)}, dont ${technician.name} est le technicien habituel`);
    }
  }
  for (const member of park.members) {
    const { sectorIds } = restoredMembers.get(member.id) ?? member;
    if (!members.has(member.id) && sectorIds.some((sectorId) => sectors.has(sectorId))) {
      dependsOn(member.id, `${label.member(member)}, sur un secteur de l'import`);
    }
  }
  for (const unit of park.units) {
    if (!units.has(unit.id) && sites.has(unit.siteId)) {
      dependsOn(unit.id, label.unit(unit));
    }
  }
  const remaining = park.contracts.flatMap((contract) =>
    contracts.has(contract.id) ? [] : [restoredContracts.get(contract.id) ?? contract],
  );
  const stillCovered = new Set(remaining.flatMap((contract) => contract.unitIds));
  for (const contract of remaining) {
    if (contract.unitIds.some((unitId) => units.has(unitId))) {
      dependsOn(contract.id, label.contract(contract));
    }
    // Remis comme avant, un contrat peut reprendre la place d'un plus récent.
    const before = restoredContracts.get(contract.id);
    if (before !== undefined) {
      for (const other of remaining) {
        if (other.id !== before.id && conflictingUnitIds(before, [other]).length > 0) {
          dependsOn(
            other.id,
            `${label.contract(other)}, sur la période d'avant de « ${before.reference} »`,
          );
        }
      }
    }
  }

  const uncovered = new Set(
    park.contracts
      .filter((contract) => contracts.has(contract.id) || restoredContracts.has(contract.id))
      .flatMap((contract) => contract.unitIds)
      .filter((unitId) => !stillCovered.has(unitId) && unitById.has(unitId)),
  );
  for (const workOrder of park.workOrders) {
    if (visits.has(workOrder.id)) {
      continue;
    }
    const assignee = members.get(workOrder.assignee ?? "");
    if (assignee !== undefined) {
      dependsOn(workOrder.id, `${label.workOrder(workOrder)}, confié à ${assignee.name}`);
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
      sectorIds: [...sectors.keys()],
      memberIds: [...members.keys()],
      visitIds: [...visits.keys()],
    },
    restored: {
      customers: [...restoredCustomers.values()],
      contacts: [...restoredContacts.values()],
      sites: [...restoredSites.values()],
      units: [...restoredUnits.values()],
      contracts: [...restoredContracts.values()],
      members: [...restoredMembers.values()],
      visits: restoredVisits(run, park.workOrders, visits),
    },
  };
}

function restored<Item extends object>(current: Item, previous: object): Item {
  return {
    ...current,
    ...Object.fromEntries(Object.entries(previous).filter(([, value]) => value !== undefined)),
  };
}

/** Une visite touchée ou recalée depuis garde sa date : elle ne bloque rien. */
function restoredVisits(
  { changes }: ImportRun,
  workOrders: readonly WorkOrder[],
  removed: ReadonlyMap<Id, WorkOrder>,
): readonly WorkOrder[] {
  const moveById = new Map(changes.movedVisits.map((move) => [move.id, move]));
  return workOrders.flatMap((workOrder) => {
    const move = moveById.get(workOrder.id);
    return move !== undefined &&
      workOrder.dueOn === move.to &&
      isUntouchedVisit(workOrder) &&
      !removed.has(workOrder.id)
      ? [{ ...workOrder, dueOn: move.from }]
      : [];
  });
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
      ...created.sectors,
      ...created.members,
      ...Object.values(updated).flat(),
    ]) {
      index.set(id, run);
    }
    for (const id of created.visitIds) {
      index.set(id, run);
    }
  }
  return index;
}
