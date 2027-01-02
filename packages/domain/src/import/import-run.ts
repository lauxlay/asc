import type { Contact, Contract, Customer, Id, Site, Unit, WorkOrder } from "../entities.js";

/**
 * Journal des imports et annulation (spec 017). Fonctions pures : elles disent
 * ce qu'un import a changé et ce que son annulation ferait, sans rien écrire.
 */

export const IMPORT_KINDS = ["customers", "parc", "contracts"] as const;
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

export interface CreatedRecord {
  readonly id: Id;
  readonly imprint: Imprint;
}

/** Fiche déjà là, que l'import a complétée. `imprint` ne porte que les champs changés. */
export interface UpdatedRecord<Previous> extends CreatedRecord {
  readonly previous: Previous;
}

export interface PreviousCustomer {
  readonly originRefs: readonly string[];
}

/** Champ absent = l'import ne l'a pas changé. */
export interface PreviousSite {
  readonly customerId?: Id | null | undefined;
  readonly accessInfo?: string | null | undefined;
  readonly originRefs?: readonly string[] | undefined;
}

export interface ImportChanges {
  readonly created: {
    readonly customers: readonly CreatedRecord[];
    readonly contacts: readonly CreatedRecord[];
    readonly sites: readonly CreatedRecord[];
    readonly units: readonly CreatedRecord[];
    readonly contracts: readonly CreatedRecord[];
    /** Visites générées : on juge si elles ont servi, pas leurs champs (R3.2). */
    readonly visitIds: readonly Id[];
  };
  readonly updated: {
    readonly customers: readonly UpdatedRecord<PreviousCustomer>[];
    readonly sites: readonly UpdatedRecord<PreviousSite>[];
  };
}

export interface ImportCounts {
  readonly customers: number;
  readonly contacts: number;
  readonly sites: number;
  readonly units: number;
  readonly contracts: number;
  readonly visits: number;
  /** Fiches déjà là et complétées. */
  readonly updated: number;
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
  created: { customers: [], contacts: [], sites: [], units: [], contracts: [], visitIds: [] },
  updated: { customers: [], sites: [] },
};

/** Fiches écrites par un import, nouvelles et complétées mêlées. */
export interface SavedRecords {
  readonly customers?: readonly Customer[];
  readonly contacts?: readonly Contact[];
  readonly sites?: readonly Site[];
  readonly units?: readonly Unit[];
  readonly contracts?: readonly Contract[];
}

/** Ce qu'un import change, par rapport aux clients et immeubles d'avant (R1). */
export function importChangesOf(
  saved: SavedRecords,
  before: { readonly customers: readonly Customer[]; readonly sites: readonly Site[] },
  fingerprintOf: FingerprintOf,
): ImportChanges {
  const createdOf = (records: readonly { readonly id: Id }[] = []): readonly CreatedRecord[] =>
    records.map((record) => ({ id: record.id, imprint: imprintOf(record, fingerprintOf) }));
  const customers = split(saved.customers, before.customers);
  const sites = split(saved.sites, before.sites);

  return {
    created: {
      customers: createdOf(customers.created),
      contacts: createdOf(saved.contacts),
      sites: createdOf(sites.created),
      units: createdOf(saved.units),
      contracts: createdOf(saved.contracts),
      visitIds: [],
    },
    updated: {
      customers: customers.updated.map(({ known, next }) => ({
        id: next.id,
        previous: { originRefs: known.originRefs },
        imprint: imprintOf({ originRefs: next.originRefs }, fingerprintOf),
      })),
      sites: sites.updated.map(({ known, next }) => {
        const isChanged = (field: keyof PreviousSite) =>
          fingerprintOf(known[field]) !== fingerprintOf(next[field]);
        return {
          id: next.id,
          previous: {
            ...(isChanged("customerId") ? { customerId: known.customerId } : {}),
            ...(isChanged("accessInfo") ? { accessInfo: known.accessInfo } : {}),
            ...(isChanged("originRefs") ? { originRefs: known.originRefs } : {}),
          },
          imprint: imprintOf(
            {
              ...(isChanged("customerId") ? { customerId: next.customerId } : {}),
              ...(isChanged("accessInfo") ? { accessInfo: next.accessInfo } : {}),
              ...(isChanged("originRefs") ? { originRefs: next.originRefs } : {}),
            },
            fingerprintOf,
          ),
        };
      }),
    },
  };
}

export function importCountsOf({ created, updated }: ImportChanges): ImportCounts {
  return {
    customers: created.customers.length,
    contacts: created.contacts.length,
    sites: created.sites.length,
    units: created.units.length,
    contracts: created.contracts.length,
    visits: created.visitIds.length,
    updated: updated.customers.length + updated.sites.length,
  };
}

/** Un import qui ne change rien n'est pas noté (R1.2). */
export function changesNothing(changes: ImportChanges): boolean {
  return Object.values(importCountsOf(changes)).every((count) => count === 0);
}

function split<Item extends { readonly id: Id }>(
  saved: readonly Item[] = [],
  before: readonly Item[],
): {
  readonly created: readonly Item[];
  readonly updated: readonly { readonly known: Item; readonly next: Item }[];
} {
  const knownById = new Map(before.map((item) => [item.id, item]));
  return {
    created: saved.filter((item) => !knownById.has(item.id)),
    updated: saved.flatMap((next) => {
      const known = knownById.get(next.id);
      return known === undefined ? [] : [{ known, next }];
    }),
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
