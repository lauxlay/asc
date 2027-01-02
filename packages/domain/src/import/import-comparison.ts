import type { Id } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";
import type { ImportIssue } from "./cells.js";
import type {
  FingerprintOf,
  ImportKind,
  ImportRun,
  Imprint,
  ImprintedRecord,
} from "./import-run.js";

/**
 * Comparer un fichier redéposé avec les fiches déjà là (spec 018).
 *
 * Trois valeurs se comparent : la nôtre, celle du fichier, et la dernière connue
 * de l'ancien logiciel, dont l'empreinte est au journal. C'est elle qui dit
 * **qui** a changé.
 */

/** Champs comparés (R2) ; l'écran leur donne un libellé. */
export const COMPARED_FIELDS = [
  "customerName",
  "customerType",
  "contactRole",
  "contactEmail",
  "contactPhone",
  "siteName",
  "address",
  "accessInfo",
  "reference",
  "equipmentType",
  "commissionedOn",
  "lastStatutoryInspectionOn",
  "lastVisitBeforeTakeoverOn",
  "contractType",
  "startsOn",
  "endsOn",
  "coveredUnits",
  "usualTechnician",
  "memberName",
  "memberEmail",
  "memberPhone",
  "sectors",
  "workingDays",
  "startingPoint",
  "qualifications",
] as const;
export type ComparedField = (typeof COMPARED_FIELDS)[number];

export const DIFFERENCE_CHOICES = ["ours", "file"] as const;
export type DifferenceChoice = (typeof DIFFERENCE_CHOICES)[number];

/** Réponses par clé de différence. */
export type DifferenceChoices = Readonly<Record<string, DifferenceChoice>>;

export interface ImportDifference {
  /** Liée aux deux valeurs montrées : si l'une change, la réponse tombe (R3.3). */
  readonly key: string;
  /** La fiche, en clair. */
  readonly subject: string;
  readonly field: ComparedField;
  /** `null` = vide, ou valeur qu'on n'affiche pas (R3.5). */
  readonly ours: string | null;
  readonly written: string | null;
  readonly lineNumber: number;
  /** `update` : rien n'a changé chez nous, la valeur du fichier est prise. */
  readonly kind: "question" | "update";
  /** Réponse à une question, `null` tant qu'elle est ouverte. */
  readonly choice: DifferenceChoice | null;
}

/** Ce que l'ancien logiciel disait, d'après le journal. */
export interface ImportBaseline {
  /** Dernière empreinte connue de chaque champ, par fiche. */
  readonly imprintOf: (recordId: Id) => Imprint | undefined;
  /** Fiches créées par les imports d'une nature, pour trouver les absentes (R4). */
  readonly createdBy: (kind: ImportKind) => ReadonlySet<Id>;
}

export interface ComparisonContext {
  readonly baseline: ImportBaseline;
  readonly choices: DifferenceChoices;
  readonly fingerprintOf: FingerprintOf;
}

export interface ComparisonResult {
  readonly differences: readonly ImportDifference[];
  /** Valeurs du fichier refusées, à retenir au journal (R3.4). */
  readonly kept: readonly ImprintedRecord[];
  /** Fiches absentes du fichier, en clair (R4). */
  readonly missing: readonly string[];
}

export const NO_COMPARISON: ComparisonContext = {
  baseline: { imprintOf: () => undefined, createdBy: () => new Set() },
  choices: {},
  fingerprintOf: (value) => JSON.stringify(value ?? null),
};

export const NOTHING_COMPARED: ComparisonResult = { differences: [], kept: [], missing: [] };

/** `runs` : du plus ancien au plus récent. Un import annulé n'a plus d'empreinte. */
export function importBaselineOf(runs: readonly ImportRun[]): ImportBaseline {
  const imprints = new Map<Id, Imprint>();
  const created = new Map<ImportKind, Set<Id>>();
  for (const { kind, changes } of runs) {
    const createdRecords = [
      ...changes.created.customers,
      ...changes.created.contacts,
      ...changes.created.sites,
      ...changes.created.units,
      ...changes.created.contracts,
      ...changes.created.members,
    ];
    const ids = created.get(kind) ?? new Set<Id>();
    created.set(kind, ids);
    for (const { id } of createdRecords) {
      ids.add(id);
    }
    // Les valeurs gardées en dernier : le fichier les a bien données.
    for (const { id, imprint } of [
      ...createdRecords,
      ...Object.values(changes.updated).flat(),
      ...changes.kept,
    ]) {
      imprints.set(id, { ...imprints.get(id), ...imprint });
    }
  }
  return {
    imprintOf: (recordId) => imprints.get(recordId),
    createdBy: (kind) => created.get(kind) ?? new Set(),
  };
}

export interface ComparedAbout {
  readonly subject: string;
  readonly field: ComparedField;
  readonly lineNumber: number;
  /** Écriture sans importance pour comparer ; casse et accents par défaut. */
  readonly normalize?: (value: string) => string;
  /** Une décision que le logiciel ne prend jamais seul (R2.4). */
  readonly alwaysAsk?: boolean;
}

export class ImportComparison {
  readonly #context: ComparisonContext;
  readonly #differences: ImportDifference[] = [];
  readonly #kept = new Map<Id, Imprint>();
  readonly #missing: string[] = [];
  /** Le fichier cite au moins une fiche déjà reprise. */
  #isReimport = false;

  constructor(context: ComparisonContext) {
    this.#context = context;
  }

  /**
   * Compare un champ — ou un bloc de champs, comme une adresse — et rend ce
   * qu'il faut changer sur la fiche ; un objet vide = rien.
   *
   * `written` : les valeurs du fichier, une par ligne qui en donne une.
   */
  resolve<Item extends { readonly id: Id }>(
    record: Item,
    written: readonly Partial<Item>[],
    about: ComparedAbout,
    textOf: (values: Partial<Item>) => string | null,
  ): Partial<Item> {
    const [theirs] = written;
    const normalize = about.normalize ?? normalizeSearchText;
    if (theirs === undefined || written.some((value) => agrees(record, value, normalize))) {
      return {};
    }

    const fields = Object.keys(theirs) as (keyof Item & string)[];
    const ours = Object.fromEntries(fields.map((field) => [field, record[field]])) as Partial<Item>;
    const { baseline, choices, fingerprintOf } = this.#context;
    const imprint = baseline.imprintOf(record.id) ?? {};
    const isLastKnown = (values: Partial<Item>) =>
      fields.every((field) => imprint[field] === fingerprintOf(values[field]));
    const contradicts = written.some((value) => !agrees(theirs, value, normalize));

    if (isLastKnown(theirs)) {
      // Le fichier n'a pas bougé : l'écart vient de nous.
      return {};
    }
    const isBlank = fields.every((field) => isEmpty(record[field]));
    const isNew = fields.every((field) => imprint[field] === undefined);
    const isUntouched = isLastKnown(ours) || (isBlank && isNew);

    const key = fingerprintOf([record.id, about.field, ours, theirs]);
    const difference = {
      key,
      subject: about.subject,
      field: about.field,
      ours: textOf(ours),
      written: textOf(theirs),
      lineNumber: about.lineNumber,
    };
    if (isUntouched && !contradicts && about.alwaysAsk !== true) {
      this.#differences.push({ ...difference, kind: "update", choice: null });
      return theirs;
    }
    const choice = Object.hasOwn(choices, key) ? (choices[key] ?? null) : null;
    this.#differences.push({ ...difference, kind: "question", choice });
    if (choice === "ours") {
      this.keep(record.id, theirs);
    }
    return choice === "file" ? theirs : {};
  }

  /** Retient que le fichier dit autre chose, et que c'est réglé. */
  keep(recordId: Id, written: object): void {
    this.#kept.set(recordId, {
      ...this.#kept.get(recordId),
      ...Object.fromEntries(
        Object.entries(written).map(([field, value]) => [
          field,
          this.#context.fingerprintOf(value),
        ]),
      ),
    });
  }

  /**
   * Fiches reprises par un import de cette nature et que le fichier ne cite
   * plus (R4).
   */
  noteMissing<Item extends { readonly id: Id }>(
    kind: ImportKind,
    records: readonly Item[],
    seen: ReadonlySet<Id>,
    labelOf: (record: Item) => string,
  ): void {
    const created = this.#context.baseline.createdBy(kind);
    const imported = records.filter((record) => created.has(record.id));
    this.#isReimport ||= imported.some((record) => seen.has(record.id));
    this.#missing.push(...imported.filter((record) => !seen.has(record.id)).map(labelOf));
  }

  /** Questions ouvertes : elles bloquent comme une erreur (R3.1). */
  openQuestions(): readonly ImportIssue[] {
    const open = this.#differences.filter(
      ({ kind, choice }) => kind === "question" && choice === null,
    ).length;
    return open === 0
      ? []
      : [
          {
            lineNumber: null,
            message: `${open} valeur(s) différente(s) chez vous et dans le fichier : choisissez ci-dessus`,
          },
        ];
  }

  result(): ComparisonResult {
    return {
      differences: this.#differences,
      kept: [...this.#kept].map(([id, imprint]) => ({ id, imprint })),
      missing: this.#isReimport ? this.#missing : [],
    };
  }
}

/** `true` si la fiche porte déjà ces valeurs, à l'écriture près. */
function agrees(record: object, values: object, normalize: (value: string) => string): boolean {
  const known = new Map<string, unknown>(Object.entries(record));
  return Object.entries(values).every(([field, value]) =>
    isSameValue(known.get(field), value, normalize),
  );
}

function isSameValue(left: unknown, right: unknown, normalize: (value: string) => string): boolean {
  if (typeof left === "string" && typeof right === "string") {
    return normalize(left) === normalize(right);
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    const known = new Set(left.map(comparableOf));
    const written = new Set(right.map(comparableOf));
    return known.size === written.size && [...written].every((item) => known.has(item));
  }
  return left === right;
}

/** Deux habilitations égales sont deux objets distincts. */
const comparableOf = (item: unknown): string => JSON.stringify(item);

function isEmpty(value: unknown): boolean {
  return value === null || value === "" || (Array.isArray(value) && value.length === 0);
}
