import { type IsoDate, isAfter, isIsoDate, isoDate } from "../date/iso-date.js";
import type { Contact, Customer, EquipmentType, Id, Site, Unit } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";
import { cellOf, type ImportIssue, readPhone } from "./cells.js";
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
  readonly originRefs: readonly string[];
  /** `true` si un immeuble déjà au parc gagne un client, un accès ou une référence. */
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
}

const NO_CUSTOMERS: ParcCustomerContext = {
  customers: [],
  contacts: [],
  answers: NO_CUSTOMER_ANSWERS,
};

const GUARDIAN = "Gardien";

export interface ImportPlan {
  readonly sites: readonly PlannedSite[];
  readonly units: readonly PlannedUnit[];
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
  readonly newRefs: string[];
}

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
};

const FRENCH_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/**
 * Clé de regroupement d'un immeuble : son adresse, normalisée (R3.1).
 *
 * Le nom n'en fait pas partie (R3.4) : deux bâtiments à la même adresse sous
 * deux appellations sont le même immeuble.
 */
export function siteKeyOf(addressLine: string, postalCode: string, city: string): string {
  return [addressLine, postalCode, city].map((part) => normalizeSearchText(part)).join(" | ");
}

/** Clé de doublon d'un appareil : son repère dans son immeuble (R5). */
function unitKeyOf(siteKey: string, reference: string): string {
  return `${siteKey} :: ${normalizeSearchText(reference)}`;
}

/**
 * Lit une date de cellule (R6).
 *
 * `undefined` signale une valeur invalide, à distinguer de `null` qui est une
 * date légitimement inconnue.
 */
function readDate(raw: string): IsoDate | null | undefined {
  if (raw === "") {
    return null;
  }
  const french = FRENCH_DATE.exec(raw);
  const candidate = french === null ? raw : `${french[3]}-${french[2]}-${french[1]}`;
  return isIsoDate(candidate) ? isoDate(candidate) : undefined;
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
  const renamed = new Set<string>();
  const drafts = new Map<string, SiteDraft>();
  const guardians: GuardianMention[] = [];
  const units: PlannedUnit[] = [];

  const existingSiteByKey = new Map(
    existingSites.map((site) => [siteKeyOf(site.addressLine, site.postalCode, site.city), site]),
  );
  const existingSiteById = new Map(existingSites.map((site) => [site.id, site]));

  /** Repères déjà pris, dans le parc puis au fil du fichier (R5.1 et R5.2). */
  const takenUnitKeys = new Set<string>();
  for (const unit of existingUnits) {
    const site = existingSiteById.get(unit.siteId);
    if (site === undefined) {
      continue;
    }
    const key = siteKeyOf(site.addressLine, site.postalCode, site.city);
    takenUnitKeys.add(unitKeyOf(key, unit.reference));
  }
  const alreadyInPark = new Set(takenUnitKeys);

  for (const row of table.rows) {
    const name = cellOf(row, mapping.siteName);
    const addressLine = cellOf(row, mapping.addressLine);
    const postalCode = cellOf(row, mapping.postalCode);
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
    const existing = existingSiteByKey.get(key) ?? null;
    let draft = drafts.get(key);
    if (draft === undefined) {
      draft = {
        existing,
        // Un immeuble déjà au parc garde son nom : l'import ajoute des
        // appareils, il ne renomme pas ce que l'utilisateur a saisi.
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
        newRefs: [],
      };
      drafts.set(key, draft);
    }

    attachCustomer(draft, {
      originRef: cellOf(row, mapping.customerOriginRef),
      name: cellOf(row, mapping.customerName),
      lineNumber: row.lineNumber,
    });
    collectAccess(draft, cellOf(row, mapping.accessInfo), row.lineNumber);
    const siteRef = cellOf(row, mapping.siteOriginRef);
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

    const unitKey = unitKeyOf(key, reference);
    if (takenUnitKeys.has(unitKey)) {
      issues.push({
        lineNumber: row.lineNumber,
        message: alreadyInPark.has(unitKey)
          ? `L'appareil « ${reference} » existe déjà dans cet immeuble`
          : `L'appareil « ${reference} » est en double dans le fichier pour cet immeuble`,
      });
      continue;
    }
    takenUnitKeys.add(unitKey);

    const unitRef = cellOf(row, mapping.unitOriginRef);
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
  issues.push(...openCustomerQuestions(matcher, customerContext.answers.defaultCustomerType));

  const sites = [...drafts].map(([key, draft]) => plannedSiteOf(key, draft));
  return {
    sites,
    units,
    issues,
    createdSiteCount: sites.filter((site) => site.existingId === null).length,
    reusedSiteCount: sites.filter((site) => site.existingId !== null).length,
    customers: matcher.customers(customerContext.answers.defaultCustomerType),
    matches: matcher.matches(),
    contacts: collector.contacts(),
    notices,
    untypedCustomerCount: matcher.untypedCount(),
    keptContactCount: collector.keptCount,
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
            ? `« ${draft.name} » est déjà rattaché à « ${current} », pas à « ${written} »`
            : `« ${draft.name} » a deux clients dans le fichier : « ${current} » et « ${written} »`,
      });
      return;
    }
    draft.customerKey = resolution.key;
  }

  /** L'accès déjà saisi n'est jamais écrasé (spec 015, R7.4). */
  function collectAccess(draft: SiteDraft, access: string, lineNumber: number): void {
    if (access === "" || draft.accessNotes.includes(access)) {
      return;
    }
    draft.accessNotes.push(access);
    const known = draft.existing?.accessInfo ?? null;
    if (known !== null && known !== access) {
      notices.push({
        lineNumber,
        message: `« ${draft.name} » a déjà un accès enregistré, différent du fichier : il est gardé`,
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
    const { issue, notice } = collector.add(
      {
        customerKey: draft.customerKey,
        customerId: matcher.existingIdOf(draft.customerKey),
        siteKey,
        siteId: draft.existing?.id ?? null,
      },
      {
        name: guardian.name === "" ? GUARDIAN : guardian.name,
        role: GUARDIAN,
        email: null,
        phone: guardian.phone,
      },
      guardian.lineNumber,
    );
    if (issue !== undefined) {
      issues.push(issue);
    }
    if (notice !== undefined) {
      notices.push(notice);
    }
  }
}

function refsOf(draft: SiteDraft): readonly string[] {
  return [...(draft.existing?.originRefs ?? []), ...draft.newRefs];
}

function plannedSiteOf(key: string, draft: SiteDraft): PlannedSite {
  const { existing } = draft;
  const knownAccess = existing?.accessInfo ?? null;
  const accessInfo =
    knownAccess ?? (draft.accessNotes.length === 0 ? null : draft.accessNotes.join("\n"));
  return {
    key,
    existingId: existing?.id ?? null,
    name: draft.name,
    addressLine: draft.addressLine,
    postalCode: draft.postalCode,
    city: draft.city,
    customerKey: draft.customerKey,
    accessInfo,
    originRefs: refsOf(draft),
    changed:
      existing !== null &&
      (draft.newRefs.length > 0 ||
        accessInfo !== knownAccess ||
        (existing.customerId === null && draft.customerKey !== null)),
  };
}
