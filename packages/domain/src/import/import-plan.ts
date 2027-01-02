import { type IsoDate, isAfter } from "../date/iso-date.js";
import type { Contact, Customer, EquipmentType, Id, Site, TeamMember, Unit } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";
import { TechnicianFinder } from "../team/person-names.js";
import { cellOf, type ImportIssue, readDate, readPhone, readPostalCode } from "./cells.js";
import {
  type ColumnMapping,
  duplicatedColumns,
  type ImportField,
  missingRequiredFields,
} from "./column-mapping.js";
import { ContactCollector, type PlannedContact } from "./contact-collector.js";
import type { CsvTable } from "./csv.js";
import {
  type CustomerAnswers,
  NO_CUSTOMER_ANSWERS,
  noticeOtherName,
  openCustomerQuestions,
} from "./customer-import-plan.js";
import { type CustomerMatch, CustomerMatcher, type PlannedCustomer } from "./customer-matcher.js";
import {
  type ComparisonContext,
  type ComparisonResult,
  ImportComparison,
  NO_COMPARISON,
  NOTHING_COMPARED,
} from "./import-comparison.js";

/**
 * Construction du plan d'import (spec 004, R3 à R6 ; spec 015, R2 et R7).
 *
 * Fonction pure : elle ne décide pas des identifiants et n'écrit rien. Elle
 * répond à « qu'est-ce que cet import ferait, et qu'est-ce qui cloche ? », ce
 * qui permet à l'écran d'analyse et à l'exécution de partager exactement la
 * même vérité.
 */

/** Immeuble du plan : soit réutilisé (`existingId`), soit à créer. */
export interface PlannedSite {
  /** Clé d'adresse normalisée : le lien avec les appareils du plan. */
  readonly key: string;
  readonly existingId: Id | null;
  readonly name: string;
  readonly addressLine: string;
  readonly postalCode: string;
  readonly city: string;
  /** Client du plan, ou `null` si le fichier n'en donne pas. */
  readonly customerKey: string | null;
  readonly accessInfo: string | null;
  readonly usualTechnicianId: Id | null;
  readonly originRefs: readonly string[];
  /** `true` si un immeuble déjà au parc change. */
  readonly changed: boolean;
}

export interface PlannedUnit {
  readonly siteKey: string;
  readonly reference: string;
  readonly equipmentType: EquipmentType;
  readonly commissionedOn: IsoDate | null;
  readonly lastStatutoryInspectionOn: IsoDate | null;
  readonly lastVisitBeforeTakeoverOn: IsoDate | null;
  readonly originRefs: readonly string[];
  /** Ligne du fichier d'où vient l'appareil, pour remonter à l'erreur. */
  readonly lineNumber: number;
}

/** Ce qui existe déjà côté clients, et les réponses de l'utilisateur (spec 015). */
export interface ParcCustomerContext {
  readonly customers: readonly Customer[];
  readonly contacts: readonly Contact[];
  readonly answers: CustomerAnswers;
  /** Équipe, pour reconnaître le technicien habituel (spec 020, R7). */
  readonly team?: readonly TeamMember[];
  readonly comparison?: ComparisonContext;
}

const NO_CUSTOMERS: ParcCustomerContext = {
  customers: [],
  contacts: [],
  answers: NO_CUSTOMER_ANSWERS,
};

const GUARDIAN = "Gardien";

export interface ImportPlan {
  readonly sites: readonly PlannedSite[];
  /** Appareils à créer. */
  readonly units: readonly PlannedUnit[];
  /** Appareils et contacts déjà là, avec leurs nouvelles valeurs (spec 018). */
  readonly updatedUnits: readonly Unit[];
  readonly updatedContacts: readonly Contact[];
  /** Appareils du fichier déjà au parc, changés ou non. */
  readonly reusedUnitCount: number;
  readonly comparison: ComparisonResult;
  /** Vide = le plan est exécutable. Sinon rien ne doit être écrit (R4.3). */
  readonly issues: readonly ImportIssue[];
  /** Immeubles qui seraient créés (les autres sont réutilisés). */
  readonly createdSiteCount: number;
  readonly reusedSiteCount: number;
  /** Clients cités par le fichier, et gardiens (spec 015, R7). */
  readonly customers: readonly PlannedCustomer[];
  readonly matches: readonly CustomerMatch[];
  readonly contacts: readonly PlannedContact[];
  /** À savoir, sans bloquer. */
  readonly notices: readonly ImportIssue[];
  readonly untypedCustomerCount: number;
  readonly keptContactCount: number;
}

/** Immeuble en cours de construction, complété ligne après ligne. */
interface SiteDraft {
  readonly existing: Site | null;
  readonly name: string;
  readonly addressLine: string;
  readonly postalCode: string;
  readonly city: string;
  customerKey: string | null;
  /** Une question sur son client attend : ses autres contrôles aussi. */
  customerPending: boolean;
  /** Accès du fichier, sans répétition (R7.4). */
  readonly accessNotes: string[];
  /** Techniciens reconnus, sans répétition (spec 020, R7). */
  readonly technicianIds: Id[];
  readonly newRefs: string[];
  /** Première ligne qui cite l'immeuble, et les noms qu'elles lui donnent. */
  readonly lineNumber: number;
  readonly writtenNames: string[];
  /** Adresse du fichier, comparée si l'immeuble est reconnu par sa référence. */
  readonly writtenAddress: SiteAddress;
}

type SiteAddress = Pick<Site, "addressLine" | "postalCode" | "city">;

interface GuardianMention {
  readonly siteKey: string;
  readonly draft: SiteDraft;
  readonly name: string;
  readonly phone: string | null;
  readonly lineNumber: number;
}

/** Libellés français des champs, pour des messages d'erreur lisibles. */
const FIELD_LABELS: Readonly<Record<ImportField, string>> = {
  siteName: "nom de l'immeuble",
  addressLine: "adresse",
  postalCode: "code postal",
  city: "ville",
  reference: "repère de l'appareil",
  equipmentType: "type d'appareil",
  commissionedOn: "mise en service",
  lastStatutoryInspectionOn: "dernier contrôle technique",
  lastVisitBeforeTakeoverOn: "dernière visite",
  siteOriginRef: "référence d'origine de l'immeuble",
  unitOriginRef: "référence d'origine de l'appareil",
  customerOriginRef: "référence d'origine du client",
  customerName: "client",
  accessInfo: "accès",
  guardianName: "gardien",
  guardianPhone: "téléphone du gardien",
  usualTechnician: "technicien habituel",
};

/**
 * Clé de regroupement d'un immeuble : son adresse, normalisée (R3.1).
 *
 * Le nom n'en fait pas partie (R3.4) : deux bâtiments à la même adresse sous
 * deux appellations sont le même immeuble.
 */
export function siteKeyOf(addressLine: string, postalCode: string, city: string): string {
  return [addressLine, postalCode, city].map((part) => normalizeSearchText(part)).join(" | ");
}

/** Un appareil à créer : son repère dans son immeuble (R5). */
function unitKeyOf(siteKey: string, reference: string): string {
  return `${siteKey} :: ${normalizeSearchText(reference)}`;
}

/** Désignations reconnues, déjà normalisées (spec 011, R5.2). */
const EQUIPMENT_NAMES: ReadonlyMap<string, EquipmentType> = new Map([
  ["ascenseur", "elevator"],
  ["portail", "gate"],
  ["portail automatique", "gate"],
  ["porte de garage", "gate"],
  ["porte automatique de garage", "gate"],
  ["porte de garage automatique", "gate"],
]);

/**
 * Lit un type d'appareil. Vide = ascenseur ; `undefined` = désignation
 * inconnue, qui doit bloquer la ligne plutôt que produire de fausses échéances.
 */
function readEquipmentType(raw: string): EquipmentType | undefined {
  return raw === "" ? "elevator" : EQUIPMENT_NAMES.get(normalizeSearchText(raw));
}

/**
 * Construit le plan à partir du fichier, de la correspondance confirmée et du
 * parc existant.
 *
 * `existingSites` et `existingUnits` doivent déjà être restreints au tenant de
 * l'appelant : le domaine ne connaît pas les tenants, il fait confiance à ce
 * qu'on lui donne (R7 est une responsabilité de l'appelant).
 *
 * `importedOn` est le jour de l'import : une visite « déjà faite » ne peut pas
 * être datée après lui (spec 014, R2.2).
 */
export function buildImportPlan(
  table: CsvTable,
  mapping: ColumnMapping,
  existingSites: readonly Site[],
  existingUnits: readonly Unit[],
  importedOn: IsoDate,
  customerContext: ParcCustomerContext = NO_CUSTOMERS,
): ImportPlan {
  const issues: ImportIssue[] = [];
  const notices: ImportIssue[] = [];

  for (const field of missingRequiredFields(mapping)) {
    issues.push({
      lineNumber: null,
      message: `Aucune colonne ne correspond au champ obligatoire « ${FIELD_LABELS[field]} »`,
    });
  }
  for (const column of duplicatedColumns(mapping)) {
    issues.push({
      lineNumber: null,
      message: `La colonne « ${table.headers[column] ?? column} » est affectée à plusieurs champs`,
    });
  }
  if (table.rows.length === 0) {
    issues.push({ lineNumber: null, message: "Le fichier ne contient aucune ligne de données" });
  }
  if (issues.length > 0) {
    // Sans correspondance exploitable, valider les lignes n'apprendrait rien
    // d'utile : on rendrait des centaines d'erreurs toutes dues à la même cause.
    return {
      sites: [],
      units: [],
      updatedUnits: [],
      updatedContacts: [],
      reusedUnitCount: 0,
      comparison: NOTHING_COMPARED,
      issues,
      createdSiteCount: 0,
      reusedSiteCount: 0,
      customers: [],
      matches: [],
      contacts: [],
      notices,
      untypedCustomerCount: 0,
      keptContactCount: 0,
    };
  }

  const matcher = new CustomerMatcher(
    customerContext.customers,
    customerContext.answers.decisions,
    table.rows.map((row) => ({
      originRef: cellOf(row, mapping.customerOriginRef),
      name: cellOf(row, mapping.customerName),
    })),
  );
  const collector = new ContactCollector(customerContext.contacts);
  const comparison = new ImportComparison(customerContext.comparison ?? NO_COMPARISON);
  const team = customerContext.team ?? [];
  const technicians = new TechnicianFinder(team);
  const technicianNames = new Map(team.map(({ id, name }) => [id, name]));
  /** Un technicien inconnu revient à chaque ligne : on ne le dit qu'une fois. */
  const unknownTechnicians = new Set<string>();
  const renamed = new Set<string>();
  const drafts = new Map<string, SiteDraft>();
  const guardians: GuardianMention[] = [];
  const units: PlannedUnit[] = [];

  const siteFinder = new SiteFinder(
    existingSites,
    table.rows.map((row) => ({
      key: siteKeyOf(
        cellOf(row, mapping.addressLine),
        readPostalCode(cellOf(row, mapping.postalCode)),
        cellOf(row, mapping.city),
      ),
      originRef: cellOf(row, mapping.siteOriginRef),
    })),
  );
  const unitMatcher = new SiteUnitMatcher(existingUnits);
  const unitRefCounts = new Map<string, number>();
  for (const row of table.rows) {
    const ref = normalizeSearchText(cellOf(row, mapping.unitOriginRef));
    unitRefCounts.set(ref, (unitRefCounts.get(ref) ?? 0) + 1);
  }

  /** Repères pris au fil du fichier (R5.1). */
  const takenUnitKeys = new Set<string>();
  const updatedUnitById = new Map<Id, Unit>();
  const knownUnitIds = new Set<Id>();
  const knownElsewhere: string[] = [];

  for (const row of table.rows) {
    const name = cellOf(row, mapping.siteName);
    const addressLine = cellOf(row, mapping.addressLine);
    const postalCode = readPostalCode(cellOf(row, mapping.postalCode));
    const city = cellOf(row, mapping.city);
    const reference = cellOf(row, mapping.reference);

    let rowIsValid = true;
    for (const [field, value] of [
      ["siteName", name],
      ["addressLine", addressLine],
      ["postalCode", postalCode],
      ["city", city],
      ["reference", reference],
    ] as const) {
      if (value === "") {
        issues.push({
          lineNumber: row.lineNumber,
          message: `Le champ « ${FIELD_LABELS[field]} » est vide`,
        });
        rowIsValid = false;
      }
    }

    const commissionedOn = readDate(cellOf(row, mapping.commissionedOn));
    if (commissionedOn === undefined) {
      issues.push({
        lineNumber: row.lineNumber,
        message: `Date de mise en service invalide : « ${cellOf(row, mapping.commissionedOn)} »`,
      });
      rowIsValid = false;
    }
    const lastStatutoryInspectionOn = readDate(cellOf(row, mapping.lastStatutoryInspectionOn));
    if (lastStatutoryInspectionOn === undefined) {
      issues.push({
        lineNumber: row.lineNumber,
        message: `Date de contrôle technique invalide : « ${cellOf(
          row,
          mapping.lastStatutoryInspectionOn,
        )} »`,
      });
      rowIsValid = false;
    }

    const lastVisitCell = cellOf(row, mapping.lastVisitBeforeTakeoverOn);
    const lastVisitBeforeTakeoverOn = readDate(lastVisitCell);
    if (lastVisitBeforeTakeoverOn === undefined) {
      issues.push({
        lineNumber: row.lineNumber,
        message: `Date de dernière visite invalide : « ${lastVisitCell} »`,
      });
      rowIsValid = false;
    } else if (
      lastVisitBeforeTakeoverOn !== null &&
      isAfter(lastVisitBeforeTakeoverOn, importedOn)
    ) {
      issues.push({
        lineNumber: row.lineNumber,
        message: `La dernière visite ne peut pas être dans le futur : « ${lastVisitCell} »`,
      });
      rowIsValid = false;
    }

    const equipmentType = readEquipmentType(cellOf(row, mapping.equipmentType));
    if (equipmentType === undefined) {
      issues.push({
        lineNumber: row.lineNumber,
        message: `Type d'appareil inconnu : « ${cellOf(
          row,
          mapping.equipmentType,
        )} » (attendu : ascenseur ou portail)`,
      });
      rowIsValid = false;
    }

    if (!rowIsValid || equipmentType === undefined) {
      continue;
    }

    const key = siteKeyOf(addressLine, postalCode, city);
    const siteRef = cellOf(row, mapping.siteOriginRef);
    const existing = siteFinder.find(key, siteRef);
    let draft = drafts.get(key);
    if (draft === undefined) {
      draft = {
        existing,
        // Un immeuble déjà au parc garde ses valeurs jusqu'à la comparaison.
        name: existing?.name ?? name,
        addressLine: existing?.addressLine ?? addressLine,
        postalCode: existing?.postalCode ?? postalCode,
        city: existing?.city ?? city,
        customerKey:
          existing === null || existing.customerId === null
            ? null
            : matcher.use(existing.customerId),
        customerPending: false,
        accessNotes: [],
        technicianIds: [],
        newRefs: [],
        lineNumber: row.lineNumber,
        writtenNames: [],
        writtenAddress: { addressLine, postalCode, city },
      };
      drafts.set(key, draft);
    }
    draft.writtenNames.push(name);

    attachCustomer(draft, {
      originRef: cellOf(row, mapping.customerOriginRef),
      name: cellOf(row, mapping.customerName),
      lineNumber: row.lineNumber,
    });
    collectAccess(draft, cellOf(row, mapping.accessInfo));
    collectTechnician(draft, cellOf(row, mapping.usualTechnician), row.lineNumber);
    if (siteRef !== "" && !refsOf(draft).includes(siteRef)) {
      draft.newRefs.push(siteRef);
    }
    guardians.push({
      siteKey: key,
      draft,
      name: cellOf(row, mapping.guardianName),
      phone: readPhone(cellOf(row, mapping.guardianPhone)),
      lineNumber: row.lineNumber,
    });

    const unitRef = cellOf(row, mapping.unitOriginRef);
    const isOwnRef = unitRefCounts.get(normalizeSearchText(unitRef)) === 1;
    const match = unitMatcher.find(existing?.id ?? null, reference, unitRef, isOwnRef);
    if (match.status === "other-reference") {
      issues.push({
        lineNumber: row.lineNumber,
        message: `L'appareil « ${reference} » existe déjà dans cet immeuble, sous la référence « ${match.unit.originRefs.join(", ")} » et non « ${unitRef} » : renommez l'un des deux s'il s'agit d'un autre appareil`,
      });
      continue;
    }
    const unitKey = unitKeyOf(key, reference);
    if (
      takenUnitKeys.has(unitKey) ||
      (match.status === "known" && knownUnitIds.has(match.unit.id))
    ) {
      issues.push({
        lineNumber: row.lineNumber,
        message: `L'appareil « ${reference} » est en double dans le fichier pour cet immeuble`,
      });
      continue;
    }
    takenUnitKeys.add(unitKey);

    if (match.status === "known") {
      knownUnitIds.add(match.unit.id);
      const updated = comparedUnit(match.unit, draft.name, row.lineNumber, {
        reference,
        equipmentType: cellOf(row, mapping.equipmentType) === "" ? null : equipmentType,
        commissionedOn: commissionedOn ?? null,
        lastStatutoryInspectionOn: lastStatutoryInspectionOn ?? null,
        lastVisitBeforeTakeoverOn: lastVisitBeforeTakeoverOn ?? null,
        originRef: unitRef,
      });
      if (updated !== null) {
        updatedUnitById.set(updated.id, updated);
      }
      continue;
    }
    if (existing === null && isOwnRef && unitMatcher.isKnownRef(unitRef)) {
      knownElsewhere.push(`${unitRef} (${draft.name})`);
    }

    units.push({
      siteKey: key,
      reference,
      equipmentType,
      commissionedOn: commissionedOn ?? null,
      lastStatutoryInspectionOn: lastStatutoryInspectionOn ?? null,
      lastVisitBeforeTakeoverOn: lastVisitBeforeTakeoverOn ?? null,
      originRefs: unitRef === "" ? [] : [unitRef],
      lineNumber: row.lineNumber,
    });
  }

  // Après toutes les lignes : le client d'un immeuble peut n'être écrit qu'à la
  // deuxième.
  for (const guardian of guardians) {
    collectGuardian(guardian);
  }
  if (knownElsewhere.length > 0) {
    notices.unshift({
      lineNumber: null,
      message: `${knownElsewhere.length} appareil(s) portent une référence déjà connue dans un autre immeuble : si seule l'adresse a changé, corrigez-la d'abord, sinon ils seront en double : ${shortList(knownElsewhere)}`,
    });
  }

  const sites = [...drafts].map(([key, draft]) =>
    plannedSiteOf(key, draft, comparison, technicianNames),
  );
  issues.push(...renamingConflicts(existingUnits, updatedUnitById, units, drafts));
  const siteNameById = new Map(existingSites.map((site) => [site.id, site.name]));
  const contactLabelOf = ({ name, siteId }: Contact) =>
    `${name} (${siteNameById.get(siteId ?? "") ?? "immeuble inconnu"})`;
  const updatedContacts = collector.compared(comparison, contactLabelOf);
  const citedSiteIds = new Set([...drafts.values()].map(({ existing }) => existing?.id));
  const isCited = ({ siteId }: Unit) => citedSiteIds.has(siteId);
  comparison.noteMissing(
    "parc",
    // D'abord les immeubles cités : un appareil y manque, et non tout un pan du
    // parc qu'un fichier partiel ne couvre pas.
    [...existingUnits.filter(isCited), ...existingUnits.filter((unit) => !isCited(unit))],
    knownUnitIds,
    (unit) => `${unit.reference} (${siteNameById.get(unit.siteId) ?? "immeuble inconnu"})`,
  );
  if (mapping.guardianName !== null) {
    comparison.noteMissing("parc", customerContext.contacts, collector.knownIds, contactLabelOf);
  }
  issues.push(
    ...openCustomerQuestions(matcher, customerContext.answers.defaultCustomerType),
    ...comparison.openQuestions(),
  );

  return {
    sites,
    units,
    updatedUnits: [...updatedUnitById.values()],
    updatedContacts,
    reusedUnitCount: knownUnitIds.size,
    comparison: comparison.result(),
    issues,
    createdSiteCount: sites.filter((site) => site.existingId === null).length,
    reusedSiteCount: sites.filter((site) => site.existingId !== null).length,
    customers: matcher.customers(customerContext.answers.defaultCustomerType),
    matches: matcher.matches(),
    contacts: collector.contacts(),
    notices,
    untypedCustomerCount: matcher.untypedCount(),
    keptContactCount: collector.knownIds.size,
  };

  /** Rattache l'immeuble à son client (spec 015, R7.1 et R7.2). */
  function attachCustomer(
    draft: SiteDraft,
    mention: { readonly originRef: string; readonly name: string; readonly lineNumber: number },
  ): void {
    if (mention.originRef === "" && mention.name === "") {
      return;
    }
    const resolution = matcher.resolve(mention);
    if (resolution.status === "pending") {
      draft.customerPending = true;
      return;
    }
    if (resolution.status === "unknown") {
      issues.push({
        lineNumber: mention.lineNumber,
        message: `Aucun client ne porte la référence « ${mention.originRef} » : importez d'abord les clients, ou ajoutez leur nom`,
      });
      draft.customerPending = true;
      return;
    }
    noticeOtherName(resolution.nameDiffers, mention, notices, renamed);
    if (draft.customerKey !== null && draft.customerKey !== resolution.key) {
      const current = matcher.nameOf(draft.customerKey);
      const written = matcher.nameOf(resolution.key);
      issues.push({
        lineNumber: mention.lineNumber,
        message:
          draft.existing !== null && draft.existing.customerId !== null
            ? `« ${draft.name} » est déjà rattaché à « ${current} », pas à « ${written} » : changez d'abord son client sur sa fiche`
            : `« ${draft.name} » a deux clients dans le fichier : « ${current} » et « ${written} »`,
      });
      return;
    }
    draft.customerKey = resolution.key;
  }

  /** Appareil déjà au parc : `null` si rien ne change (spec 018). */
  function comparedUnit(
    unit: Unit,
    siteName: string,
    lineNumber: number,
    { originRef, ...written }: WrittenUnit,
  ): Unit | null {
    const resolve = <Field extends keyof Omit<WrittenUnit, "originRef">>(
      field: Field,
    ): Partial<Unit> => {
      const value = written[field];
      return comparison.resolve<Unit>(
        unit,
        value === null ? [] : [{ [field]: value }],
        { subject: `${unit.reference} (${siteName})`, field, lineNumber },
        (shown) => shown[field] ?? null,
      );
    };
    const changes: Partial<Unit> = {
      ...resolve("reference"),
      ...resolve("equipmentType"),
      ...resolve("commissionedOn"),
      ...resolve("lastStatutoryInspectionOn"),
      ...resolve("lastVisitBeforeTakeoverOn"),
      ...(originRef === "" || hasRef(unit, originRef)
        ? {}
        : { originRefs: [...unit.originRefs, originRef] }),
    };
    return Object.keys(changes).length === 0 ? null : { ...unit, ...changes };
  }

  /** Deux accès différents dans le fichier sont gardés tous les deux (spec 015, R7.4). */
  function collectAccess(draft: SiteDraft, access: string): void {
    if (access !== "" && !draft.accessNotes.includes(access)) {
      draft.accessNotes.push(access);
    }
  }

  /** Un technicien non reconnu ne retient pas le parc (spec 020, R7). */
  function collectTechnician(draft: SiteDraft, written: string, lineNumber: number): void {
    if (written === "") {
      return;
    }
    const found = technicians.find(written);
    if (found.id === null) {
      if (!unknownTechnicians.has(found.problem)) {
        unknownTechnicians.add(found.problem);
        notices.push({ lineNumber, message: found.problem });
      }
      return;
    }
    if (draft.technicianIds.includes(found.id)) {
      return;
    }
    draft.technicianIds.push(found.id);
    const [first] = draft.technicianIds;
    if (draft.existing === null && draft.technicianIds.length === 2 && first !== undefined) {
      notices.push({
        lineNumber,
        message: `« ${draft.name} » a plusieurs techniciens dans le fichier : ${technicianNames.get(first)} est retenu`,
      });
    }
  }

  /** Le gardien est un contact de l'immeuble, chez son client (spec 015, R7.3). */
  function collectGuardian({ siteKey, draft, ...guardian }: GuardianMention): void {
    // Client en attente de réponse : inutile d'ajouter une seconde erreur.
    if ((guardian.name === "" && guardian.phone === null) || draft.customerPending) {
      return;
    }
    if (draft.customerKey === null) {
      issues.push({
        lineNumber: guardian.lineNumber,
        message: `Le gardien de « ${draft.name} » ne peut pas être repris : l'immeuble n'a pas de client`,
      });
      return;
    }
    const issue = collector.add(
      {
        customerKey: draft.customerKey,
        customerId: matcher.existingIdOf(draft.customerKey),
        siteKey,
        siteId: draft.existing?.id ?? null,
      },
      {
        name: guardian.name === "" ? GUARDIAN : guardian.name,
        role: GUARDIAN,
        writtenRole: null,
        email: null,
        phone: guardian.phone,
      },
      guardian.lineNumber,
    );
    if (issue !== null) {
      issues.push(issue);
    }
  }
}

function refsOf(draft: SiteDraft): readonly string[] {
  return [...(draft.existing?.originRefs ?? []), ...draft.newRefs];
}

function plannedSiteOf(
  key: string,
  draft: SiteDraft,
  comparison: ImportComparison,
  technicianNames: ReadonlyMap<Id, string>,
): PlannedSite {
  const { existing } = draft;
  const planned: PlannedSite = {
    key,
    existingId: existing?.id ?? null,
    name: draft.name,
    addressLine: draft.addressLine,
    postalCode: draft.postalCode,
    city: draft.city,
    customerKey: draft.customerKey,
    accessInfo: draft.accessNotes.length === 0 ? null : draft.accessNotes.join("\n"),
    usualTechnicianId: draft.technicianIds[0] ?? null,
    originRefs: refsOf(draft),
    changed: false,
  };
  if (existing === null) {
    return planned;
  }
  const changes = comparedSite(existing, draft, comparison, technicianNames);
  return {
    ...planned,
    accessInfo: existing.accessInfo,
    usualTechnicianId: existing.usualTechnicianId,
    ...changes,
    changed:
      Object.keys(changes).length > 0 ||
      draft.newRefs.length > 0 ||
      (existing.customerId === null && draft.customerKey !== null),
  };
}

/** Nom, adresse, accès et technicien d'un immeuble déjà au parc (spec 018). */
function comparedSite(
  existing: Site,
  { lineNumber, writtenNames, writtenAddress, accessNotes, technicianIds }: SiteDraft,
  comparison: ImportComparison,
  technicianNames: ReadonlyMap<Id, string>,
): Partial<
  Pick<Site, "name" | "addressLine" | "postalCode" | "city" | "accessInfo" | "usualTechnicianId">
> {
  const about = { subject: existing.name, lineNumber };
  // Un des accès du fichier est déjà le nôtre : l'autre n'est pas un écart.
  const isKnownAccess = accessNotes.includes(existing.accessInfo ?? "");
  const { name, addressLine, postalCode, city, accessInfo, usualTechnicianId } = {
    ...comparison.resolve<Site>(
      existing,
      writtenNames.map((written) => ({ name: written })),
      { ...about, field: "siteName" },
      (shown) => shown.name ?? null,
    ),
    ...comparison.resolve<Site>(
      existing,
      [writtenAddress],
      { ...about, field: "address" },
      (shown) => `${shown.addressLine}, ${shown.postalCode} ${shown.city}`,
    ),
    ...comparison.resolve<Site>(
      existing,
      accessNotes.length === 0 || isKnownAccess ? [] : [{ accessInfo: accessNotes.join("\n") }],
      { ...about, field: "accessInfo" },
      // Un code d'accès ne s'affiche pas dans un message d'import (R3.5).
      () => null,
    ),
    ...comparison.resolve<Site>(
      existing,
      technicianIds.map((id) => ({ usualTechnicianId: id })),
      { ...about, field: "usualTechnician" },
      (shown) => technicianNames.get(shown.usualTechnicianId ?? "") ?? null,
    ),
  };
  return {
    ...(name === undefined ? {} : { name }),
    ...(addressLine === undefined ? {} : { addressLine }),
    ...(postalCode === undefined ? {} : { postalCode }),
    ...(city === undefined ? {} : { city }),
    ...(accessInfo === undefined ? {} : { accessInfo }),
    ...(usualTechnicianId === undefined ? {} : { usualTechnicianId }),
  };
}

/** Ce que le fichier dit d'un appareil ; `null` = rien. */
interface WrittenUnit {
  readonly reference: string;
  readonly equipmentType: EquipmentType | null;
  readonly commissionedOn: IsoDate | null;
  readonly lastStatutoryInspectionOn: IsoDate | null;
  readonly lastVisitBeforeTakeoverOn: IsoDate | null;
  readonly originRef: string;
}

function hasRef({ originRefs }: { readonly originRefs: readonly string[] }, ref: string): boolean {
  const wanted = normalizeSearchText(ref);
  return originRefs.some((originRef) => normalizeSearchText(originRef) === wanted);
}

/** Retrouve l'immeuble d'une ligne : son adresse, sinon sa référence (spec 018, R1.3). */
class SiteFinder {
  readonly #byKey: ReadonlyMap<string, Site>;
  readonly #byRef = new Map<string, Site>();

  constructor(
    sites: readonly Site[],
    mentions: readonly { readonly key: string; readonly originRef: string }[],
  ) {
    this.#byKey = new Map(
      sites.map((site) => [siteKeyOf(site.addressLine, site.postalCode, site.city), site]),
    );
    const foundByAddress = new Set(mentions.map(({ key }) => this.#byKey.get(key)?.id));
    const keysByRef = new Map<string, Set<string>>();
    for (const { key, originRef } of mentions) {
      const ref = normalizeSearchText(originRef);
      keysByRef.set(ref, (keysByRef.get(ref) ?? new Set()).add(key));
    }
    const sitesByRef = new Map<string, Site[]>();
    for (const site of sites) {
      for (const ref of new Set(site.originRefs.map(normalizeSearchText))) {
        sitesByRef.set(ref, [...(sitesByRef.get(ref) ?? []), site]);
      }
    }
    // Une référence partagée, par les bâtiments d'une résidence par exemple, ne
    // dit pas lequel a changé d'adresse.
    for (const [ref, [site, ...others]] of sitesByRef) {
      if (
        site !== undefined &&
        others.length === 0 &&
        ref !== "" &&
        keysByRef.get(ref)?.size === 1 &&
        !foundByAddress.has(site.id)
      ) {
        this.#byRef.set(ref, site);
      }
    }
  }

  find(key: string, originRef: string): Site | null {
    return this.#byKey.get(key) ?? this.#byRef.get(normalizeSearchText(originRef)) ?? null;
  }
}

type UnitMatch =
  | { readonly status: "known"; readonly unit: Unit }
  /** Même repère, mais une autre référence d'origine. */
  | { readonly status: "other-reference"; readonly unit: Unit }
  | { readonly status: "new" };

/** Retrouve un appareil dans son immeuble (spec 018, R1.4). */
class SiteUnitMatcher {
  readonly #bySite = new Map<Id, Unit[]>();
  readonly #refs = new Set<string>();

  constructor(units: readonly Unit[]) {
    for (const unit of units) {
      const known = this.#bySite.get(unit.siteId);
      if (known === undefined) {
        this.#bySite.set(unit.siteId, [unit]);
      } else {
        known.push(unit);
      }
      for (const ref of unit.originRefs) {
        this.#refs.add(normalizeSearchText(ref));
      }
    }
  }

  isKnownRef(ref: string): boolean {
    return ref !== "" && this.#refs.has(normalizeSearchText(ref));
  }

  /** `isOwnRef` : une seule ligne du fichier porte cette référence. */
  find(siteId: Id | null, reference: string, originRef: string, isOwnRef: boolean): UnitMatch {
    const units = siteId === null ? [] : (this.#bySite.get(siteId) ?? []);
    const mark = normalizeSearchText(reference);
    const sameMark = units.filter((unit) => normalizeSearchText(unit.reference) === mark);
    if (originRef !== "") {
      const sameRef = units.filter((unit) => hasRef(unit, originRef));
      const [only] = sameRef;
      const unit =
        sameRef.find((candidate) => sameMark.includes(candidate)) ??
        (sameRef.length === 1 && isOwnRef ? only : undefined);
      if (unit !== undefined) {
        return { status: "known", unit };
      }
    }
    const [unit] = sameMark;
    if (unit === undefined) {
      return { status: "new" };
    }
    return originRef === "" || unit.originRefs.length === 0
      ? { status: "known", unit }
      : { status: "other-reference", unit };
  }
}

/** Un repère pris dans le fichier ne doit pas doubler celui d'un autre appareil. */
function renamingConflicts(
  existingUnits: readonly Unit[],
  updatedById: ReadonlyMap<Id, Unit>,
  created: readonly PlannedUnit[],
  drafts: ReadonlyMap<string, SiteDraft>,
): readonly ImportIssue[] {
  const marks = new Map<string, number>();
  const count = (siteId: Id, reference: string) => {
    const key = unitKeyOf(siteId, reference);
    marks.set(key, (marks.get(key) ?? 0) + 1);
  };
  const renamed: Unit[] = [];
  for (const unit of existingUnits) {
    const next = updatedById.get(unit.id) ?? unit;
    count(next.siteId, next.reference);
    if (next.reference !== unit.reference) {
      renamed.push(next);
    }
  }
  for (const { siteKey, reference } of created) {
    const existing = drafts.get(siteKey)?.existing ?? null;
    if (existing !== null) {
      count(existing.id, reference);
    }
  }
  return renamed
    .filter((unit) => (marks.get(unitKeyOf(unit.siteId, unit.reference)) ?? 0) > 1)
    .map((unit) => ({
      lineNumber: null,
      message: `Deux appareils du même immeuble s'appelleraient « ${unit.reference} »`,
    }));
}

const MAX_NAMED = 5;

function shortList(names: readonly string[]): string {
  const others = names.length - MAX_NAMED;
  return others > 0
    ? `${names.slice(0, MAX_NAMED).join(", ")} et ${others} autre(s)`
    : names.join(", ");
}
