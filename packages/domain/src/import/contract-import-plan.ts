import {
  type CoveragePeriod,
  hasLegalDuration,
  periodsOverlap,
} from "../contracts/contract-rules.js";
import { type IsoDate, isBefore } from "../date/iso-date.js";
import type { Contract, ContractType, Id, Site, Unit } from "../entities.js";
import { maintenanceRulesOf } from "../equipment/maintenance-rules.js";
import { normalizeSearchText } from "../sites/site-search.js";
import { cellOf, type ImportIssue, readDate } from "./cells.js";
import {
  type ContractColumnMapping,
  type ContractImportField,
  duplicatedContractColumns,
  missingRequiredContractFields,
} from "./contract-mapping.js";
import type { CsvRow, CsvTable } from "./csv.js";
import {
  type ComparisonContext,
  type ComparisonResult,
  ImportComparison,
  NO_COMPARISON,
  NOTHING_COMPARED,
} from "./import-comparison.js";
import { UnitFinder } from "./unit-finder.js";

/**
 * Plan d'import des contrats (spec 016). Fonction pure, comme les deux autres :
 * l'écran d'analyse et l'exécution partagent la même vérité.
 */

/** Ce que veut dire une date de fin déjà passée (R4.3). */
export const PAST_END_MEANINGS = ["renewed", "ended"] as const;
export type PastEndMeaning = (typeof PAST_END_MEANINGS)[number];

export interface ContractAnswers {
  /** Type des contrats que le fichier ne précise pas (R5). */
  readonly defaultContractType: ContractType | null;
  readonly pastEndMeaning: PastEndMeaning | null;
}

export const NO_CONTRACT_ANSWERS: ContractAnswers = {
  defaultContractType: null,
  pastEndMeaning: null,
};

/** Le parc du tenant appelant, et lui seul (R10). */
export interface ContractImportContext {
  readonly contracts: readonly Contract[];
  readonly units: readonly Unit[];
  readonly sites: readonly Site[];
  /** Dernière visite connue, `null` s'il n'y en a aucune. */
  readonly lastVisitOf: (unit: Unit) => IsoDate | null;
  readonly importedOn: IsoDate;
  readonly comparison?: ComparisonContext;
}

export interface PlannedContract {
  readonly reference: string;
  /** `null` = à préciser par l'utilisateur. */
  readonly type: ContractType | null;
  readonly startsOn: IsoDate;
  readonly endsOn: IsoDate | null;
  readonly unitIds: readonly Id[];
  readonly lineNumber: number;
}

export interface ContractImportPlan {
  /** Contrats à créer. */
  readonly contracts: readonly PlannedContract[];
  /** Contrats du fichier déjà enregistrés, changés ou non. */
  readonly keptContractCount: number;
  /** Ceux-là, avec leurs nouvelles valeurs (spec 018). */
  readonly updatedContracts: readonly Contract[];
  readonly comparison: ComparisonResult;
  readonly untypedContractCount: number;
  readonly pastEndContractCount: number;
  /** Vide = exécutable. Sinon rien ne doit être écrit. */
  readonly issues: readonly ImportIssue[];
  /** À savoir, sans bloquer. */
  readonly notices: readonly ImportIssue[];
}

const FIELD_LABELS: Readonly<Record<ContractImportField, string>> = {
  contractReference: "numéro de contrat",
  startsOn: "date de début",
  endsOn: "date de fin",
  contractType: "type de contrat",
  unitRef: "appareil",
  siteRef: "immeuble",
};

/** Désignations reconnues, déjà normalisées (R5). */
const CONTRACT_TYPE_NAMES: ReadonlyMap<string, ContractType> = new Map([
  ["minimal", "minimal"],
  ["contrat minimal", "minimal"],
  ["minimum", "minimal"],
  ["simple", "minimal"],
  ["contrat simple", "minimal"],
  ["etendu", "extended"],
  ["contrat etendu", "extended"],
  ["complet", "extended"],
  ["contrat complet", "extended"],
]);

/** Au-delà, une liste d'appareils ne se lit plus : on donne le nombre. */
const MAX_NAMED_UNITS = 5;

/** Contrat en cours de lecture, complété ligne après ligne (R2). */
interface ContractDraft {
  readonly reference: string;
  readonly lineNumber: number;
  startsOn: IsoDate | null;
  endsOn: IsoDate | null;
  type: ContractType | null;
  /** Une de ses lignes est en erreur : ses autres contrôles attendent. */
  broken: boolean;
  readonly units: Map<Id, Unit>;
}

/** Période pendant laquelle un appareil est déjà pris. */
interface Coverage {
  readonly reference: string;
  readonly startsOn: IsoDate;
  readonly endsOn: IsoDate | null;
}

export function buildContractImportPlan(
  table: CsvTable,
  mapping: ContractColumnMapping,
  context: ContractImportContext,
  answers: ContractAnswers,
): ContractImportPlan {
  const fileIssues = fileIssuesOf(table, mapping);
  if (fileIssues.length > 0) {
    return {
      contracts: [],
      keptContractCount: 0,
      updatedContracts: [],
      comparison: NOTHING_COMPARED,
      untypedContractCount: 0,
      pastEndContractCount: 0,
      issues: fileIssues,
      notices: [],
    };
  }

  const finder = new UnitFinder(context.units, context.sites);
  const { drafts, issues, ignoredRowCount } = readDrafts(table, mapping, finder);
  const notices: ImportIssue[] = [];

  const comparison = new ImportComparison(context.comparison ?? NO_COMPARISON);
  const unitById = new Map(context.units.map((unit) => [unit.id, unit]));
  const nameOf = (unitId: Id) => {
    const unit = unitById.get(unitId);
    return unit === undefined ? "appareil retiré du parc" : finder.labelOf(unit);
  };
  const knownByReference = new Map<string, Contract>();
  for (const contract of context.contracts) {
    const key = normalizeSearchText(contract.reference);
    if (!knownByReference.has(key)) {
      knownByReference.set(key, contract);
    }
  }
  // Les contrats enregistrés d'abord : leur nouvelle période dit ce qui reste
  // libre pour les nouveaux.
  const knownContractIds = new Set<Id>();
  const updatedById = new Map<Id, Contract>();
  for (const [key, draft] of drafts) {
    const known = knownByReference.get(key);
    if (known === undefined) {
      continue;
    }
    knownContractIds.add(known.id);
    if (!draft.broken) {
      const changes = comparedContract(known, draft, context.importedOn, nameOf, comparison);
      if (Object.keys(changes).length > 0) {
        updatedById.set(known.id, { ...known, ...changes });
      }
    }
  }
  const coverages = new Map<Id, Coverage[]>();
  for (const contract of context.contracts) {
    if (!updatedById.has(contract.id)) {
      cover(coverages, contract.unitIds, contract);
    }
  }
  const conflictsOf = (units: readonly Unit[], period: CoveragePeriod): readonly string[] =>
    units.flatMap((unit) => {
      const other = coverages.get(unit.id)?.find((coverage) => periodsOverlap(coverage, period));
      return other === undefined
        ? []
        : [`${finder.labelOf(unit)} est déjà couvert par le contrat « ${other.reference} »`];
    });
  for (const updated of updatedById.values()) {
    const { reference } = updated;
    const isOver = updated.endsOn !== null && isBefore(updated.endsOn, context.importedOn);
    const problems = [
      ...(updated.endsOn !== null && isBefore(updated.endsOn, updated.startsOn)
        ? [`Le contrat « ${reference} » finirait avant d'avoir commencé`]
        : !isOver && !hasLegalDuration(updated)
          ? [`Le contrat « ${reference} » durerait moins d'un an, le minimum légal`]
          : []),
      ...conflictsOf(
        updated.unitIds.flatMap((unitId) => unitById.get(unitId) ?? []),
        updated,
      ).map((conflict) => `Contrat « ${reference} » : ${conflict} sur cette période`),
    ];
    issues.push(...problems.map((message) => ({ lineNumber: null, message })));
    cover(coverages, updated.unitIds, updated);
  }

  const contracts: PlannedContract[] = [];
  let untypedContractCount = 0;
  let pastEndContractCount = 0;

  for (const [key, draft] of drafts) {
    const { reference, lineNumber } = draft;
    if (knownByReference.has(key) || draft.broken) {
      continue;
    }
    const { startsOn } = draft;
    if (startsOn === null) {
      issues.push({ lineNumber, message: `Le contrat « ${reference} » n'a pas de date de début` });
      continue;
    }
    if (draft.endsOn !== null && isBefore(draft.endsOn, startsOn)) {
      issues.push({
        lineNumber,
        message: `Le contrat « ${reference} » finit avant d'avoir commencé`,
      });
      continue;
    }

    const type = draft.type ?? answers.defaultContractType;
    if (draft.type === null) {
      untypedContractCount += 1;
    }
    const isPast = draft.endsOn !== null && isBefore(draft.endsOn, context.importedOn);
    if (isPast) {
      pastEndContractCount += 1;
      if (answers.pastEndMeaning === null) {
        // Sa période dépend de la réponse : ses contrôles attendent.
        continue;
      }
    }
    const endsOn = isPast && answers.pastEndMeaning === "renewed" ? null : draft.endsOn;
    const period = { startsOn, endsOn };
    // Un contrat terminé a pu être résilié avant son premier anniversaire.
    const isOver = isPast && endsOn !== null;
    if (!isOver && !hasLegalDuration(period)) {
      issues.push({
        lineNumber,
        message: `Le contrat « ${reference} » dure moins d'un an, le minimum légal`,
      });
      continue;
    }

    const units = [...draft.units.values()];
    const conflicts = conflictsOf(units, period);
    if (conflicts.length > 0) {
      issues.push(
        ...conflicts.map((conflict) => ({
          lineNumber,
          message: `Contrat « ${reference} » : ${conflict} sur cette période`,
        })),
      );
      continue;
    }

    if (units.length === 0) {
      notices.push({
        lineNumber,
        message: `Le contrat « ${reference} » ne couvre aucun appareil : il ne produit aucune échéance`,
      });
    }
    const unitIds = units.map((unit) => unit.id);
    cover(coverages, unitIds, { reference, ...period });
    contracts.push({ reference, type, ...period, unitIds, lineNumber });
  }

  if (untypedContractCount > 0 && answers.defaultContractType === null) {
    issues.push({
      lineNumber: null,
      message: `${untypedContractCount} contrat(s) sans type : choisissez-le ci-dessus`,
    });
  }
  if (pastEndContractCount > 0 && answers.pastEndMeaning === null) {
    issues.push({
      lineNumber: null,
      message: `${pastEndContractCount} contrat(s) avec une date de fin passée : dites ci-dessus s'ils sont reconduits ou terminés`,
    });
  }
  if (ignoredRowCount > 0) {
    notices.push({
      lineNumber: null,
      message: `${ignoredRowCount} ligne(s) sans contrat, ignorée(s)`,
    });
  }
  comparison.noteMissing(
    "contracts",
    context.contracts,
    knownContractIds,
    (contract) => contract.reference,
  );
  issues.push(...comparison.openQuestions());
  // Tant que le fichier a des erreurs, le bilan du parc serait faux.
  if (issues.length === 0) {
    notices.push(...parkNotices(contracts, coverages, context, finder));
  }

  return {
    contracts,
    keptContractCount: knownContractIds.size,
    updatedContracts: [...updatedById.values()],
    comparison: comparison.result(),
    untypedContractCount,
    pastEndContractCount,
    issues,
    notices,
  };
}

function fileIssuesOf(table: CsvTable, mapping: ContractColumnMapping): ImportIssue[] {
  const messages = [
    ...missingRequiredContractFields(mapping).map(
      (field) => `Aucune colonne ne correspond au champ obligatoire « ${FIELD_LABELS[field]} »`,
    ),
    ...duplicatedContractColumns(mapping).map(
      (column) =>
        `La colonne « ${table.headers[column] ?? column} » est affectée à plusieurs champs`,
    ),
    ...(table.rows.length === 0 ? ["Le fichier ne contient aucune ligne de données"] : []),
  ];
  return messages.map((message) => ({ lineNumber: null, message }));
}

/** Regroupe les lignes par numéro de contrat (R2). */
function readDrafts(
  table: CsvTable,
  mapping: ContractColumnMapping,
  finder: UnitFinder,
): {
  readonly drafts: ReadonlyMap<string, ContractDraft>;
  readonly issues: ImportIssue[];
  readonly ignoredRowCount: number;
} {
  const drafts = new Map<string, ContractDraft>();
  const issues: ImportIssue[] = [];
  let ignoredRowCount = 0;

  for (const row of table.rows) {
    const { lineNumber } = row;
    const reference = cellOf(row, mapping.contractReference);
    if (reference === "") {
      if (describesContract(row, mapping)) {
        issues.push({ lineNumber, message: "Le champ « numéro de contrat » est vide" });
      } else {
        ignoredRowCount += 1;
      }
      continue;
    }

    const key = normalizeSearchText(reference);
    let draft = drafts.get(key);
    if (draft === undefined) {
      draft = {
        reference,
        lineNumber,
        startsOn: null,
        endsOn: null,
        type: null,
        broken: false,
        units: new Map(),
      };
      drafts.set(key, draft);
    }

    const problems: string[] = [];
    draft.startsOn = completed(draft.startsOn, readDateCell(row, mapping, "startsOn", problems), {
      draft,
      label: "dates de début différentes",
      problems,
    });
    draft.endsOn = completed(draft.endsOn, readDateCell(row, mapping, "endsOn", problems), {
      draft,
      label: "dates de fin différentes",
      problems,
    });
    draft.type = completed(draft.type, readTypeCell(row, mapping, problems), {
      draft,
      label: "types différents",
      problems,
    });

    const lookup = finder.find(cellOf(row, mapping.unitRef), cellOf(row, mapping.siteRef));
    if (lookup.units === null) {
      problems.push(lookup.problem);
    } else {
      for (const unit of lookup.units) {
        draft.units.set(unit.id, unit);
      }
    }

    if (problems.length > 0) {
      draft.broken = true;
      issues.push(...problems.map((message) => ({ lineNumber, message })));
    }
  }
  return { drafts, issues, ignoredRowCount };
}

function describesContract(row: CsvRow, mapping: ContractColumnMapping): boolean {
  return [mapping.startsOn, mapping.endsOn, mapping.contractType].some(
    (column) => cellOf(row, column) !== "",
  );
}

function readDateCell(
  row: CsvRow,
  mapping: ContractColumnMapping,
  field: "startsOn" | "endsOn",
  problems: string[],
): IsoDate | null {
  const raw = cellOf(row, mapping[field]);
  const date = readDate(raw);
  if (date === undefined) {
    problems.push(`Valeur invalide pour « ${FIELD_LABELS[field]} » : « ${raw} »`);
  }
  return date ?? null;
}

function readTypeCell(
  row: CsvRow,
  mapping: ContractColumnMapping,
  problems: string[],
): ContractType | null {
  const raw = cellOf(row, mapping.contractType);
  if (raw === "") {
    return null;
  }
  const type = CONTRACT_TYPE_NAMES.get(normalizeSearchText(raw));
  if (type === undefined) {
    problems.push(
      `Type de contrat inconnu : « ${raw} » (attendu : minimal ou étendu). Sans cette colonne, vous le choisissez à l'écran`,
    );
  }
  return type ?? null;
}

/** Complète une valeur ; deux valeurs différentes se contredisent (R2.2). */
function completed<Value extends string>(
  known: Value | null,
  read: Value | null,
  {
    draft,
    label,
    problems,
  }: { readonly draft: ContractDraft; readonly label: string; readonly problems: string[] },
): Value | null {
  if (known !== null && read !== null && known !== read) {
    problems.push(`Le contrat « ${draft.reference} » a deux ${label} dans le fichier`);
  }
  return known ?? read;
}

/** Ce qui change sur un contrat déjà enregistré (spec 018). */
function comparedContract(
  known: Contract,
  draft: ContractDraft,
  importedOn: IsoDate,
  nameOf: (unitId: Id) => string,
  comparison: ImportComparison,
): Partial<Contract> {
  const about = { subject: `Contrat ${known.reference}`, lineNumber: draft.lineNumber };
  const { startsOn, endsOn, type } = draft;
  // Un contrat reconduit n'a plus de terme chez nous : ce n'est pas un écart.
  const isRenewed = endsOn !== null && known.endsOn === null && isBefore(endsOn, importedOn);
  return {
    ...comparison.resolve<Contract>(
      known,
      type === null ? [] : [{ type }],
      { ...about, field: "contractType" },
      (shown) => shown.type ?? null,
    ),
    ...comparison.resolve<Contract>(
      known,
      startsOn === null ? [] : [{ startsOn }],
      { ...about, field: "startsOn" },
      (shown) => shown.startsOn ?? null,
    ),
    ...comparison.resolve<Contract>(
      known,
      endsOn === null || isRenewed ? [] : [{ endsOn }],
      { ...about, field: "endsOn" },
      (shown) => shown.endsOn ?? null,
    ),
    ...comparison.resolve<Contract>(
      known,
      draft.units.size === 0 ? [] : [{ unitIds: [...draft.units.keys()] }],
      // Couvrir un appareil crée des visites : on ne le décide pas seul (R2.4).
      { ...about, field: "coveredUnits", alwaysAsk: true },
      ({ unitIds = [] }) => (unitIds.length === 0 ? null : unitIds.map(nameOf).join(", ")),
    ),
  };
}

function cover(
  coverages: Map<Id, Coverage[]>,
  unitIds: readonly Id[],
  { reference, startsOn, endsOn }: Coverage,
): void {
  for (const unitId of unitIds) {
    const known = coverages.get(unitId);
    if (known === undefined) {
      coverages.set(unitId, [{ reference, startsOn, endsOn }]);
    } else {
      known.push({ reference, startsOn, endsOn });
    }
  }
}

/** Ce qu'il faut savoir du parc avant de confirmer (R7.2 et R7.3). */
function parkNotices(
  contracts: readonly PlannedContract[],
  coverages: ReadonlyMap<Id, readonly Coverage[]>,
  context: ContractImportContext,
  finder: UnitFinder,
): readonly ImportIssue[] {
  const { importedOn } = context;
  const isOver = ({ endsOn }: Pick<Coverage, "endsOn">) =>
    endsOn !== null && isBefore(endsOn, importedOn);
  const notices: ImportIssue[] = [];

  const unitById = new Map(context.units.map((unit) => [unit.id, unit]));
  const wouldLookLate = contracts
    .filter((contract) => !isOver(contract))
    .flatMap((contract) =>
      contract.unitIds.flatMap((unitId) => {
        const unit = unitById.get(unitId);
        return unit !== undefined &&
          context.lastVisitOf(unit) === null &&
          isBefore(
            maintenanceRulesOf(unit.equipmentType).nextVisitDueOn(contract.startsOn),
            importedOn,
          )
          ? [unit]
          : [];
      }),
    );
  if (wouldLookLate.length > 0) {
    notices.push({
      lineNumber: null,
      message: `${wouldLookLate.length} appareil(s) sans dernière visite connue s'afficheront en retard tant qu'elle n'est pas saisie sur la fiche de l'immeuble : ${namesOf(wouldLookLate, finder)}`,
    });
  }

  const uncovered = context.units.filter((unit) =>
    (coverages.get(unit.id) ?? []).every((coverage) => isOver(coverage)),
  );
  if (uncovered.length > 0) {
    notices.push({
      lineNumber: null,
      message: `${uncovered.length} appareil(s) du parc resteront sans contrat, donc sans échéance de visite : ${namesOf(uncovered, finder)}`,
    });
  }
  return notices;
}

function namesOf(units: readonly Unit[], finder: UnitFinder): string {
  const named = units.slice(0, MAX_NAMED_UNITS).map((unit) => finder.labelOf(unit));
  const others = units.length - named.length;
  return others === 0 ? named.join(", ") : `${named.join(", ")} et ${others} autre(s)`;
}
