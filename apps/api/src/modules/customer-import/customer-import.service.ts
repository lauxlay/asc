import type {
  AnalyzeCustomerImportRequest,
  AnalyzeCustomerImportResponse,
  CommitCustomerImportRequest,
  CommitCustomerImportResponse,
} from "@asc/contracts";
import {
  buildCustomerImportPlan,
  type Contact,
  type Customer,
  type CustomerAnswers,
  type CustomerColumnMapping,
  type CustomerImportPlan,
  type DifferenceChoices,
  DomainError,
  type Id,
  parseCsv,
  suggestCustomerColumnMapping,
} from "@asc/domain";
import { Inject, Injectable } from "@nestjs/common";
import { CONTACT_REPOSITORY, CUSTOMER_REPOSITORY } from "../../common/tokens.js";
import type { ContactRepository } from "../contacts/contact.repository.js";
import type { CustomerRepository } from "../customers/customer.repository.js";
import { ImportJournalService } from "../import-runs/import-journal.service.js";
import {
  assertExecutable,
  assertRowCount,
  comparisonResponseOf,
  contactRecordsOf,
  customerRecordsOf,
} from "./planned-records.js";

const PREVIEW_SIZE = 5;

/**
 * Import des clients et contacts (spec 015).
 *
 * Même forme que l'import du parc : analyser sans rien écrire, puis confirmer
 * en renvoyant le fichier et les réponses. Le serveur ne garde aucun état.
 */
@Injectable()
export class CustomerImportService {
  constructor(
    @Inject(CUSTOMER_REPOSITORY) private readonly customers: CustomerRepository,
    @Inject(CONTACT_REPOSITORY) private readonly contacts: ContactRepository,
    @Inject(ImportJournalService) private readonly journal: ImportJournalService,
  ) {}

  async analyze(
    tenantId: Id,
    request: AnalyzeCustomerImportRequest,
  ): Promise<AnalyzeCustomerImportResponse> {
    const table = parseCsv(request.csv);
    assertRowCount(table.rows.length);

    const mapping = request.mapping ?? suggestCustomerColumnMapping(table.headers);
    const { plan } = await this.#plan(tenantId, table, mapping, request);
    const contactNamesByCustomer = new Map<string, string[]>();
    for (const contact of plan.contacts) {
      const names = contactNamesByCustomer.get(contact.customerKey);
      if (names === undefined) {
        contactNamesByCustomer.set(contact.customerKey, [contact.name]);
      } else {
        names.push(contact.name);
      }
    }

    return {
      headers: [...table.headers],
      mapping,
      rowCount: table.rows.length,
      ...countsOf(plan),
      keptContactCount: plan.keptContactCount,
      untypedCustomerCount: plan.untypedCustomerCount,
      customerMatches: plan.matches.map((match) => ({
        ...match,
        candidates: [...match.candidates],
      })),
      comparison: comparisonResponseOf(plan.comparison),
      issues: [...plan.issues],
      notices: [...plan.notices],
      preview: plan.customers.slice(0, PREVIEW_SIZE).map((customer) => ({
        key: customer.key,
        name: customer.name,
        originRefs: [...customer.originRefs],
        type: customer.type,
        isNew: customer.existingId === null,
        contactNames: contactNamesByCustomer.get(customer.key) ?? [],
      })),
    };
  }

  /** Tout ou rien : la validation est finie avant la première écriture. */
  async commit(
    tenantId: Id,
    userId: Id,
    request: CommitCustomerImportRequest,
  ): Promise<CommitCustomerImportResponse> {
    const table = parseCsv(request.csv);
    assertRowCount(table.rows.length);

    const { plan, before } = await this.#plan(tenantId, table, request.mapping, request);
    assertExecutable(plan.issues);

    const records = customerRecordsOf(tenantId, plan.customers, before.customers);
    const contacts = [
      ...contactRecordsOf(tenantId, plan.contacts, records.idOf, (key) => {
        throw new DomainError(`Contact d'immeuble inattendu : ${key}`);
      }),
      ...plan.updatedContacts,
    ];
    await this.journal.record(
      { tenantId, userId, kind: "customers", fileName: request.fileName },
      { customers: records.toSave, contacts },
      before,
      plan.comparison.kept,
    );
    await this.customers.saveMany(records.toSave);
    await this.contacts.saveMany(contacts);
    return {
      ...countsOf(plan),
      updatedRecordCount:
        plan.customers.filter(({ existingId, changed }) => existingId !== null && changed).length +
        plan.updatedContacts.length,
    };
  }

  /** Le plan se construit sur les seules fiches du tenant appelant (R10). */
  async #plan(
    tenantId: Id,
    table: ReturnType<typeof parseCsv>,
    mapping: CustomerColumnMapping,
    answers: CustomerAnswers & { readonly differenceChoices: DifferenceChoices },
  ): Promise<{
    readonly plan: CustomerImportPlan;
    readonly before: {
      readonly customers: readonly Customer[];
      readonly contacts: readonly Contact[];
    };
  }> {
    const [customers, contacts, comparison] = await Promise.all([
      this.customers.findAll(tenantId),
      this.contacts.findAll(tenantId),
      this.journal.comparisonContext(tenantId, answers.differenceChoices),
    ]);
    return {
      plan: buildCustomerImportPlan(table, mapping, customers, contacts, answers, comparison),
      before: { customers, contacts },
    };
  }
}

function countsOf(
  plan: CustomerImportPlan,
): Omit<CommitCustomerImportResponse, "updatedRecordCount"> {
  const created = plan.customers.filter((customer) => customer.existingId === null).length;
  return {
    createdCustomerCount: created,
    reusedCustomerCount: plan.customers.length - created,
    createdContactCount: plan.contacts.length,
  };
}
