import type { IsoDate } from "../date/iso-date.js";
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

/**
 * Journal des imports et annulation (spec 017). Fonctions pures : elles disent
 * ce qu'un import a changé et ce que son annulation ferait, sans rien écrire.
 */

export const IMPORT_KINDS = ["customers", "parc", "contracts", "team"] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

/** Intitulé des visites générées : c'est ce qui les distingue d'une visite saisie. */
export const PERIODIC_VISIT_SUMMARY = "Visite périodique";

/**
 * Empreinte de chaque champ, tel que l'import l'a écrit.
 *
 * Une empreinte et non la valeur : le journal sait si une fiche a changé, sans
 * garder les téléphones et les codes d'accès après leur suppression.
 */
export type Imprint = Readonly<Record<string, string>>;

/** Calcule l'empreinte d'une valeur ; fournie par l'appelant. */
export type FingerprintOf = (value: unknown) => string;

export interface ImprintedRecord {
  readonly id: Id;
  readonly imprint: Imprint;
}

/**
 * Valeurs d'avant des seuls champs changés (spec 018, R6) ; un champ absent n'a
 * pas été touché.
 */
export type Previous<Item> = {
  readonly [Field in Exclude<keyof Item, "id" | "tenantId">]?: Item[Field] | undefined;
};

/** Fiche déjà là, que l'import a changée. `imprint` ne porte que les champs changés. */
export interface UpdatedRecord<Item> extends ImprintedRecord {
  readonly previous: Previous<Item>;
}

/** Visite recalée après une nouvelle dernière visite (spec 018, R5.1). */
export interface MovedVisit {
  readonly id: Id;
  readonly from: IsoDate;
  readonly to: IsoDate;
}

export interface ImportChanges {
  readonly created: {
    readonly customers: readonly ImprintedRecord[];
    readonly contacts: readonly ImprintedRecord[];
    readonly sites: readonly ImprintedRecord[];
    readonly units: readonly ImprintedRecord[];
    readonly contracts: readonly ImprintedRecord[];
    readonly sectors: readonly ImprintedRecord[];
    readonly members: readonly ImprintedRecord[];
    /** Visites générées : on juge si elles ont servi, pas leurs champs (R3.2). */
    readonly visitIds: readonly Id[];
  };
  readonly updated: {
    readonly customers: readonly UpdatedRecord<Customer>[];
    readonly contacts: readonly UpdatedRecord<Contact>[];
    readonly sites: readonly UpdatedRecord<Site>[];
    readonly units: readonly UpdatedRecord<Unit>[];
    readonly contracts: readonly UpdatedRecord<Contract>[];
    readonly members: readonly UpdatedRecord<TeamMember>[];
  };
  readonly movedVisits: readonly MovedVisit[];
  /** Valeurs du fichier refusées : la question ne sera pas reposée (spec 018, R3.4). */
  readonly kept: readonly ImprintedRecord[];
}

export interface ImportCounts {
  readonly customers: number;
  readonly contacts: number;
  readonly sites: number;
  readonly units: number;
  readonly contracts: number;
  readonly visits: number;
  readonly sectors: number;
  readonly members: number;
  /** Fiches déjà là et mises à jour. */
  readonly updated: number;
  /** Fiches où une valeur du fichier a été refusée. */
  readonly kept: number;
}

export interface ImportRun {
  readonly id: Id;
  readonly tenantId: Id;
  readonly kind: ImportKind;
  readonly fileName: string | null;
  /** Instant ISO. */
  readonly importedAt: string;
  readonly importedBy: Id;
  readonly cancelledAt: string | null;
  readonly cancelledBy: Id | null;
  readonly counts: ImportCounts;
  /** Vidé à l'annulation (R2.5) ; `counts` reste. */
  readonly changes: ImportChanges;
}

export const NO_IMPORT_CHANGES: ImportChanges = {
  created: {
    customers: [],
    contacts: [],
    sites: [],
    units: [],
    contracts: [],
    sectors: [],
    members: [],
    visitIds: [],
  },
  updated: { customers: [], contacts: [], sites: [], units: [], contracts: [], members: [] },
  movedVisits: [],
  kept: [],
};

/** Fiches écrites par un import, nouvelles et complétées mêlées. */
export interface SavedRecords {
  readonly customers?: readonly Customer[];
  readonly contacts?: readonly Contact[];
  readonly sites?: readonly Site[];
  readonly units?: readonly Unit[];
  readonly contracts?: readonly Contract[];
  /** Toujours nouveaux : un import ne change pas un secteur. */
  readonly sectors?: readonly Sector[];
  readonly members?: readonly TeamMember[];
}

/** Ce qu'un import change, par rapport aux fiches d'avant (R1). */
export function importChangesOf(
  saved: SavedRecords,
  before: SavedRecords,
  kept: readonly ImprintedRecord[],
  fingerprintOf: FingerprintOf,
): ImportChanges {
  const customers = split(saved.customers, before.customers, fingerprintOf);
  const contacts = split(saved.contacts, before.contacts, fingerprintOf);
  const sites = split(saved.sites, before.sites, fingerprintOf);
  const units = split(saved.units, before.units, fingerprintOf);
  const contracts = split(saved.contracts, before.contracts, fingerprintOf);
  const sectors = split(saved.sectors, before.sectors, fingerprintOf);
  const members = split(saved.members, before.members, fingerprintOf);
  return {
    created: {
      customers: customers.created,
      contacts: contacts.created,
      sites: sites.created,
      units: units.created,
      contracts: contracts.created,
      sectors: sectors.created,
      members: members.created,
      visitIds: [],
    },
    updated: {
      customers: customers.updated,
      contacts: contacts.updated,
      sites: sites.updated,
      units: units.updated,
      contracts: contracts.updated,
      members: members.updated,
    },
    movedVisits: [],
    kept,
  };
}

export function importCountsOf({ created, updated, kept }: ImportChanges): ImportCounts {
  return {
    customers: created.customers.length,
    contacts: created.contacts.length,
    sites: created.sites.length,
    units: created.units.length,
    contracts: created.contracts.length,
    visits: created.visitIds.length,
    sectors: created.sectors.length,
    members: created.members.length,
    updated: Object.values(updated).flat().length,
    kept: kept.length,
  };
}

/** Un import qui ne change rien n'est pas noté (R1.2). */
export function changesNothing(changes: ImportChanges): boolean {
  return Object.values(importCountsOf(changes)).every((count) => count === 0);
}

function split<Item extends { readonly id: Id }>(
  saved: readonly Item[] = [],
  before: readonly Item[] = [],
  fingerprintOf: FingerprintOf,
): {
  readonly created: readonly ImprintedRecord[];
  readonly updated: readonly UpdatedRecord<Item>[];
} {
  const knownById = new Map(before.map((item) => [item.id, item]));
  const created: ImprintedRecord[] = [];
  const updated: UpdatedRecord<Item>[] = [];
  for (const next of saved) {
    const imprint = imprintOf(next, fingerprintOf);
    const known = knownById.get(next.id);
    if (known === undefined) {
      created.push({ id: next.id, imprint });
      continue;
    }
    const knownImprint = imprintOf(known, fingerprintOf);
    const isChanged = ([field]: [string, unknown]) => imprint[field] !== knownImprint[field];
    const changed = Object.entries(imprint).filter(isChanged);
    if (changed.length > 0) {
      updated.push({
        id: next.id,
        imprint: Object.fromEntries(changed),
        previous: Object.fromEntries(
          Object.entries(known).filter(
            (entry) => Object.hasOwn(knownImprint, entry[0]) && isChanged(entry),
          ),
        ) as Previous<Item>,
      });
    }
  }
  return { created, updated };
}

/** Oublie une fiche supprimée : plus aucune de ses valeurs ne reste (spec 018, R6). */
export function forgetRecord(run: ImportRun, recordId: Id): ImportRun {
  const without = <Item extends ImprintedRecord>(records: readonly Item[]): readonly Item[] =>
    records.filter(({ id }) => id !== recordId);
  const { updated } = run.changes;
  return {
    ...run,
    changes: {
      ...run.changes,
      updated: {
        customers: without(updated.customers),
        contacts: without(updated.contacts),
        sites: without(updated.sites),
        units: without(updated.units),
        contracts: without(updated.contracts),
        members: without(updated.members),
      },
    },
  };
}

function imprintOf(record: object, fingerprintOf: FingerprintOf): Imprint {
  return Object.fromEntries(
    Object.entries(record)
      // L'identité ne change jamais : inutile de la surveiller.
      .filter(([field]) => field !== "id" && field !== "tenantId")
      .map(([field, value]) => [field, fingerprintOf(value)]),
  );
}

/**
 * `true` si la fiche porte toujours les valeurs de l'import.
 *
 * Seuls les champs notés comptent : un champ ajouté au modèle plus tard ne rend
 * pas un vieil import impossible à annuler.
 */
export function matchesImprint(
  record: object,
  imprint: Imprint,
  fingerprintOf: FingerprintOf,
): boolean {
  const values = new Map(Object.entries(record));
  return Object.entries(imprint).every(
    ([field, fingerprint]) => fingerprintOf(values.get(field)) === fingerprint,
  );
}

/**
 * `true` si personne n'a touché à cette visite générée (R3.2).
 *
 * Sa date limite n'est pas regardée : le logiciel la recale lui-même quand une
 * dernière visite est saisie (spec 014, R4).
 */
export function isUntouchedVisit(workOrder: WorkOrder): boolean {
  return (
    workOrder.type === "visit" &&
    workOrder.status === "new" &&
    workOrder.assignee === null &&
    workOrder.scheduledOn === null &&
    workOrder.priority === "normal" &&
    workOrder.onSiteContact === null &&
    workOrder.reportCount === 1 &&
    workOrder.summary === PERIODIC_VISIT_SUMMARY
  );
}
