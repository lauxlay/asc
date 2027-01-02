import type { Contact, Customer, CustomerType, Id } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";
import { cellOf, type ImportIssue, readCustomerType, readPhone } from "./cells.js";
import { ContactCollector, type PlannedContact } from "./contact-collector.js";
import type { CsvTable } from "./csv.js";
import {
  type CustomerColumnMapping,
  duplicatedCustomerColumns,
  missingRequiredCustomerFields,
} from "./customer-mapping.js";
import {
  type CustomerDecisions,
  type CustomerMatch,
  CustomerMatcher,
  type PlannedCustomer,
} from "./customer-matcher.js";
import {
  type ComparisonContext,
  type ComparisonResult,
  ImportComparison,
  NO_COMPARISON,
  NOTHING_COMPARED,
} from "./import-comparison.js";

/**
 * Plan d'import des clients et contacts (spec 015). Fonction pure, comme le
 * plan du parc : l'écran d'analyse et l'exécution partagent la même vérité.
 */

/** Réponses de l'utilisateur, communes aux deux imports. */
export interface CustomerAnswers {
  readonly decisions: CustomerDecisions;
  /** Type des clients que le fichier ne qualifie pas (R5.2). */
  readonly defaultCustomerType: CustomerType | null;
}

export const NO_CUSTOMER_ANSWERS: CustomerAnswers = { decisions: {}, defaultCustomerType: null };

export interface CustomerImportPlan {
  readonly customers: readonly PlannedCustomer[];
  readonly contacts: readonly PlannedContact[];
  /** Contacts déjà enregistrés, avec leurs nouvelles valeurs (spec 018). */
  readonly updatedContacts: readonly Contact[];
  readonly comparison: ComparisonResult;
  readonly matches: readonly CustomerMatch[];
  /** Vide = exécutable. Sinon rien ne doit être écrit. */
  readonly issues: readonly ImportIssue[];
  /** À savoir, sans bloquer. */
  readonly notices: readonly ImportIssue[];
  readonly untypedCustomerCount: number;
  readonly keptContactCount: number;
}

const UNNAMED_CONTACT_ROLE = "Standard";
const DEFAULT_CONTACT_ROLE = "Contact";

export function buildCustomerImportPlan(
  table: CsvTable,
  mapping: CustomerColumnMapping,
  existingCustomers: readonly Customer[],
  existingContacts: readonly Contact[],
  answers: CustomerAnswers,
  comparisonContext: ComparisonContext = NO_COMPARISON,
): CustomerImportPlan {
  const issues: ImportIssue[] = [];
  const notices: ImportIssue[] = [];

  if (missingRequiredCustomerFields(mapping).length > 0) {
    issues.push({
      lineNumber: null,
      message: "Colonne obligatoire non affectée : nom du client",
    });
  }
  for (const column of duplicatedCustomerColumns(mapping)) {
    issues.push({
      lineNumber: null,
      message: `La colonne « ${table.headers[column] ?? column} » est affectée à plusieurs champs`,
    });
  }
  if (table.rows.length === 0) {
    issues.push({ lineNumber: null, message: "Le fichier ne contient aucune ligne de données" });
  }
  if (issues.length > 0) {
    return {
      customers: [],
      contacts: [],
      updatedContacts: [],
      comparison: NOTHING_COMPARED,
      matches: [],
      issues,
      notices,
      untypedCustomerCount: 0,
      keptContactCount: 0,
    };
  }

  const mentions = table.rows.map((row) => ({
    row,
    originRef: cellOf(row, mapping.customerOriginRef),
    name: cellOf(row, mapping.customerName),
    lineNumber: row.lineNumber,
  }));
  const matcher = new CustomerMatcher(existingCustomers, answers.decisions, mentions);
  const collector = new ContactCollector(existingContacts);
  const comparison = new ImportComparison(comparisonContext);
  const customerById = new Map(existingCustomers.map((customer) => [customer.id, customer]));
  /** Ce que les lignes disent des clients déjà enregistrés. */
  const writtenById = new Map<Id, WrittenCustomer>();

  for (const mention of mentions) {
    const { row, lineNumber } = mention;
    if (mention.name === "") {
      issues.push({ lineNumber, message: "Le champ « nom du client » est vide" });
      continue;
    }

    const rawType = cellOf(row, mapping.customerType);
    const type = readCustomerType(rawType);
    if (type === undefined) {
      issues.push({
        lineNumber,
        message: `Type de client inconnu : « ${rawType} » (attendu : syndic, copropriété, professionnel ou particulier)`,
      });
      continue;
    }

    const resolution = matcher.resolve(mention);
    if (resolution.status !== "resolved") {
      continue;
    }
    const { key } = resolution;
    const existingId = matcher.existingIdOf(key);
    if (existingId !== null) {
      const written = writtenById.get(existingId) ?? { lineNumber, names: [], types: [] };
      writtenById.set(existingId, written);
      const sameName =
        normalizeSearchText(mention.name) === normalizeSearchText(matcher.nameOf(key));
      if (sameName || resolution.nameDiffers !== null) {
        written.names.push({ name: mention.name });
      } else {
        // Rapproché par l'utilisateur : il sait déjà que les noms diffèrent.
        comparison.keep(existingId, { name: mention.name });
      }
      if (type !== null) {
        written.types.push({ type });
      }
    }

    if (type !== null && !matcher.setType(key, type)) {
      issues.push({
        lineNumber,
        message: `« ${mention.name} » a deux types différents dans le fichier`,
      });
      continue;
    }

    const contactName = cellOf(row, mapping.contactName);
    const email = cellOf(row, mapping.contactEmail);
    const phone = readPhone(cellOf(row, mapping.contactPhone));
    if (contactName === "" && email === "" && phone === null) {
      continue;
    }
    const role = cellOf(row, mapping.contactRole);
    const issue = collector.add(
      { customerKey: key, customerId: matcher.existingIdOf(key), siteKey: null, siteId: null },
      {
        // Des coordonnées sans personne sont celles du client lui-même (R6.4).
        name: contactName === "" ? matcher.nameOf(key) : contactName,
        writtenRole: role === "" ? null : role,
        role: role !== "" ? role : contactName === "" ? UNNAMED_CONTACT_ROLE : DEFAULT_CONTACT_ROLE,
        email: email === "" ? null : email,
        phone,
      },
      lineNumber,
    );
    if (issue !== null) {
      issues.push(issue);
    }
  }

  const customers = matcher.customers(answers.defaultCustomerType).map((planned) => {
    const known = planned.existingId === null ? undefined : customerById.get(planned.existingId);
    const written = known === undefined ? undefined : writtenById.get(known.id);
    if (known === undefined || written === undefined) {
      return planned;
    }
    const about = { subject: known.name, lineNumber: written.lineNumber };
    const changes = {
      ...comparison.resolve(
        known,
        written.names,
        { ...about, field: "customerName" },
        ({ name }) => name ?? null,
      ),
      ...comparison.resolve(
        known,
        written.types,
        { ...about, field: "customerType" },
        ({ type }) => type ?? null,
      ),
    };
    return Object.keys(changes).length === 0 ? planned : { ...planned, ...changes, changed: true };
  });
  const customerNameOf = (contact: Contact) =>
    customerById.get(contact.customerId)?.name ?? "client inconnu";
  const contactLabelOf = (contact: Contact) => `${contact.name} (${customerNameOf(contact)})`;
  const updatedContacts = collector.compared(comparison, contactLabelOf);
  comparison.noteMissing(
    "customers",
    existingCustomers,
    new Set(customers.flatMap(({ existingId }) => existingId ?? [])),
    ({ name }) => name,
  );
  if (mapping.contactName !== null) {
    comparison.noteMissing("customers", existingContacts, collector.knownIds, contactLabelOf);
  }
  issues.push(
    ...openCustomerQuestions(matcher, answers.defaultCustomerType),
    ...comparison.openQuestions(),
  );

  return {
    customers,
    contacts: collector.contacts(),
    updatedContacts,
    comparison: comparison.result(),
    matches: matcher.matches(),
    issues,
    notices,
    untypedCustomerCount: matcher.untypedCount(),
    keptContactCount: collector.knownIds.size,
  };
}

interface WrittenCustomer {
  readonly lineNumber: number;
  readonly names: { readonly name: string }[];
  readonly types: { readonly type: CustomerType }[];
}

/** Questions sans réponse : elles bloquent comme des erreurs (R3.3, R5.2). */
export function openCustomerQuestions(
  matcher: CustomerMatcher,
  defaultType: CustomerType | null,
): readonly ImportIssue[] {
  const questions: ImportIssue[] = matcher
    .matches()
    .filter((match) => match.decision === null)
    .map((match) => ({
      lineNumber: match.lineNumber,
      message: `« ${match.name} » ressemble à « ${match.candidates[0]?.name ?? ""} » : dites si c'est le même client`,
    }));
  const untyped = matcher.untypedCount();
  if (untyped > 0 && defaultType === null) {
    questions.push({
      lineNumber: null,
      message: `${untyped} client(s) sans type : choisissez-le ci-dessus`,
    });
  }
  return questions;
}

/** Même référence, autre nom : signalé une fois par référence (R3.1). */
export function noticeOtherName(
  knownName: string | null,
  mention: { readonly originRef: string; readonly name: string; readonly lineNumber: number },
  notices: ImportIssue[],
  alreadyTold: Set<string>,
): void {
  const ref = normalizeSearchText(mention.originRef);
  if (knownName === null || alreadyTold.has(ref)) {
    return;
  }
  alreadyTold.add(ref);
  notices.push({
    lineNumber: mention.lineNumber,
    message: `La référence « ${mention.originRef} » est déjà celle de « ${knownName} » : ce nom est gardé, pas « ${mention.name} »`,
  });
}
