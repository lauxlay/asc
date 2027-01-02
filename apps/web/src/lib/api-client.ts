import {
  type AnalyzeContractImportResponse,
  type AnalyzeCustomerImportResponse,
  type AnalyzeImportResponse,
  type AnalyzeTeamImportResponse,
  type AssignWorkOrderRequest,
  type analyzeContractImportRequestSchema,
  analyzeContractImportResponseSchema,
  type analyzeCustomerImportRequestSchema,
  analyzeCustomerImportResponseSchema,
  type analyzeImportRequestSchema,
  analyzeImportResponseSchema,
  type analyzeTeamImportRequestSchema,
  analyzeTeamImportResponseSchema,
  type CommitContractImportResponse,
  type CommitCustomerImportResponse,
  type CommitImportResponse,
  type CommitTeamImportResponse,
  type ComplianceDeadlineListResponse,
  type ComplianceQuery,
  type ComplianceResponse,
  type ContactListResponse,
  type ContactResponse,
  type ContractListResponse,
  type ContractResponse,
  type CreateContactRequest,
  type CreateContractRequest,
  type CreateCustomerRequest,
  type CreateSectorRequest,
  type CreateSiteRequest,
  type CreateUnitRequest,
  type CreateUserRequest,
  type CreateWorkOrderRequest,
  type CustomerListResponse,
  type CustomerResponse,
  type commitContractImportRequestSchema,
  commitContractImportResponseSchema,
  type commitCustomerImportRequestSchema,
  commitCustomerImportResponseSchema,
  type commitImportRequestSchema,
  commitImportResponseSchema,
  type commitTeamImportRequestSchema,
  commitTeamImportResponseSchema,
  complianceDeadlineListResponseSchema,
  complianceResponseSchema,
  contactListResponseSchema,
  contactResponseSchema,
  contractListResponseSchema,
  contractResponseSchema,
  customerListResponseSchema,
  customerResponseSchema,
  type GenerateVisitsResponse,
  type GeoPointRequest,
  generateVisitsResponseSchema,
  type ImportCancellationResponse,
  type ImportIssue,
  type ImportRunListResponse,
  type ImportRunResponse,
  importCancellationResponseSchema,
  importIssueSchema,
  importRunListResponseSchema,
  importRunResponseSchema,
  type LoginRequest,
  type LoginResponse,
  loginResponseSchema,
  type MapResponse,
  mapResponseSchema,
  type OpenAccountRequest,
  type PlanningResponse,
  planningResponseSchema,
  type SearchResponse,
  type SectorListResponse,
  type SectorResponse,
  type SiteListResponse,
  type SiteLocationResponse,
  type SiteResponse,
  searchResponseSchema,
  sectorListResponseSchema,
  sectorResponseSchema,
  siteListResponseSchema,
  siteLocationResponseSchema,
  siteResponseSchema,
  type UnitListResponse,
  type UnitResponse,
  type UpdateSectorRequest,
  type UpdateSiteRequest,
  type UpdateUnitRequest,
  type UpdateUserRequest,
  type UpdateWorkOrderRequest,
  type UserListResponse,
  type UserResponse,
  unitListResponseSchema,
  unitResponseSchema,
  userListResponseSchema,
  userResponseSchema,
  type WorkOrderChainResponse,
  type WorkOrderListQuery,
  type WorkOrderListResponse,
  type WorkOrderResponse,
  workOrderChainResponseSchema,
  workOrderListResponseSchema,
  workOrderResponseSchema,
} from "@asc/contracts";
import { type ZodType, z } from "zod";

/**
 * Client HTTP du back-office.
 *
 * Même origine, préfixe `/api` : en développement c'est le proxy Vite qui
 * redirige, en production le reverse proxy (ADR-002). Aucune URL absolue dans
 * le code applicatif, donc rien à reconfigurer selon l'environnement.
 *
 * Les réponses sont parsées avec les schémas de `@asc/contracts` : une API qui
 * dérive est détectée ici, pas trois écrans plus loin.
 */

const BASE_URL = "/api";

export class ApiError extends Error {
  readonly status: number;
  /**
   * Erreurs ligne à ligne rendues par l'import (spec 004, R4.2).
   *
   * Vide pour toutes les autres routes : seul l'import a besoin de rapporter
   * des centaines de problèmes localisés plutôt qu'un message unique.
   */
  readonly issues: readonly ImportIssue[];

  constructor(status: number, message: string, issues: readonly ImportIssue[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.issues = issues;
  }
}

interface RequestOptions {
  readonly method?: string;
  readonly body?: unknown;
  readonly token?: string | null;
}

async function request<T>(
  path: string,
  schema: ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  const response = await send(path, options);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new ApiError(response.status, "Réponse inattendue du serveur");
  }
  return parsed.data;
}

/** Envoie la demande et rend la réponse si elle est bonne ; son corps reste à lire. */
async function send(
  path: string,
  { method = "GET", body, token }: RequestOptions,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token == null ? {} : { authorization: `Bearer ${token}` }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    // `fetch` ne rejette que sur une panne réseau : pas de code HTTP à donner.
    throw new ApiError(0, "Serveur injoignable");
  }

  if (!response.ok) {
    const { message, issues } = await errorPayload(response);
    throw new ApiError(response.status, message, issues);
  }
  return response;
}

async function errorPayload(
  response: Response,
): Promise<{ message: string; issues: readonly ImportIssue[] }> {
  const fallback = { message: `Erreur ${response.status}`, issues: [] as readonly ImportIssue[] };
  try {
    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null) {
      return fallback;
    }
    const { message, issues } = payload as { message?: unknown; issues?: unknown };
    const parsedIssues = z.array(importIssueSchema).safeParse(issues);

    return {
      message:
        typeof message === "string"
          ? message
          : message === undefined
            ? fallback.message
            : JSON.stringify(message),
      issues: parsedIssues.success ? parsedIssues.data : [],
    };
  } catch {
    // Corps illisible : le code HTTP reste la seule information fiable.
    return fallback;
  }
}

export function login(credentials: LoginRequest): Promise<LoginResponse> {
  return request("/auth/login", loginResponseSchema, { method: "POST", body: credentials });
}

/** `query` vide rend tout le parc (spec 002, R2.4). */
export function listSites(token: string, query = ""): Promise<SiteListResponse> {
  const search = query === "" ? "" : `?q=${encodeURIComponent(query)}`;
  return request(`/sites${search}`, siteListResponseSchema, { token });
}

/** Immeubles rattachés à un client (spec 003). */
export function listSitesOfCustomer(token: string, customerId: string): Promise<SiteListResponse> {
  return request(`/sites?customerId=${encodeURIComponent(customerId)}`, siteListResponseSchema, {
    token,
  });
}

/** Rattache l'immeuble à un client, ou l'en détache avec `null`. */
export function setSiteCustomer(
  token: string,
  siteId: string,
  customerId: string | null,
): Promise<SiteResponse> {
  return updateSite(token, siteId, { customerId });
}

export function listCustomers(token: string): Promise<CustomerListResponse> {
  return request("/customers", customerListResponseSchema, { token });
}

export function getCustomer(token: string, customerId: string): Promise<CustomerResponse> {
  return request(`/customers/${encodeURIComponent(customerId)}`, customerResponseSchema, { token });
}

export function createCustomer(
  token: string,
  customer: CreateCustomerRequest,
): Promise<CustomerResponse> {
  return request("/customers", customerResponseSchema, {
    method: "POST",
    body: customer,
    token,
  });
}

export function listContactsOfCustomer(
  token: string,
  customerId: string,
): Promise<ContactListResponse> {
  return request(
    `/contacts?customerId=${encodeURIComponent(customerId)}`,
    contactListResponseSchema,
    { token },
  );
}

export function createContact(
  token: string,
  contact: CreateContactRequest,
): Promise<ContactResponse> {
  return request("/contacts", contactResponseSchema, { method: "POST", body: contact, token });
}

/**
 * Contacts rattachés à un immeuble — le gardien, typiquement.
 *
 * C'est ce qui pré-remplit le contact sur place d'un OT (spec 007, R1.2) : le
 * modèle contact→immeubles du lot L1.2 sert enfin.
 */
export function listContactsOfSite(token: string, siteId: string): Promise<ContactListResponse> {
  return request(`/contacts?siteId=${encodeURIComponent(siteId)}`, contactListResponseSchema, {
    token,
  });
}

export function getSite(token: string, siteId: string): Promise<SiteResponse> {
  return request(`/sites/${encodeURIComponent(siteId)}`, siteResponseSchema, { token });
}

export function updateSite(
  token: string,
  siteId: string,
  changes: UpdateSiteRequest,
): Promise<SiteResponse> {
  return request(`/sites/${encodeURIComponent(siteId)}`, siteResponseSchema, {
    method: "PATCH",
    body: changes,
    token,
  });
}

export function createSite(token: string, site: CreateSiteRequest): Promise<SiteResponse> {
  return request("/sites", siteResponseSchema, { method: "POST", body: site, token });
}

/** Tout le parc avec ses positions (spec 019). */
export function getMap(token: string): Promise<MapResponse> {
  return request("/map", mapResponseSchema, { token });
}

export function getSiteLocation(token: string, siteId: string): Promise<SiteLocationResponse> {
  return request(`/sites/${encodeURIComponent(siteId)}/location`, siteLocationResponseSchema, {
    token,
  });
}

/** Ce qui porte une position : un immeuble, ou un portail placé à part. */
export interface Placeable {
  readonly kind: "sites" | "units";
  readonly id: string;
}

export function setLocation(
  token: string,
  { kind, id }: Placeable,
  point: GeoPointRequest,
): Promise<SiteLocationResponse> {
  return request(`/${kind}/${encodeURIComponent(id)}/location`, siteLocationResponseSchema, {
    method: "PUT",
    body: point,
    token,
  });
}

/** L'immeuble est cherché de nouveau ; le portail revient à la position de l'immeuble. */
export function resetLocation(
  token: string,
  { kind, id }: Placeable,
): Promise<SiteLocationResponse> {
  return request(`/${kind}/${encodeURIComponent(id)}/location`, siteLocationResponseSchema, {
    method: "DELETE",
    token,
  });
}

/** `siteId` restreint la liste aux appareils d'un immeuble. */
export function listUnits(token: string, siteId?: string): Promise<UnitListResponse> {
  const search = siteId === undefined ? "" : `?siteId=${encodeURIComponent(siteId)}`;
  return request(`/units${search}`, unitListResponseSchema, { token });
}

export function createUnit(token: string, unit: CreateUnitRequest): Promise<UnitResponse> {
  return request("/units", unitResponseSchema, { method: "POST", body: unit, token });
}

export function updateUnit(
  token: string,
  id: string,
  changes: UpdateUnitRequest,
): Promise<UnitResponse> {
  return request(`/units/${encodeURIComponent(id)}`, unitResponseSchema, {
    method: "PATCH",
    body: changes,
    token,
  });
}

export function listContracts(token: string): Promise<ContractListResponse> {
  return request("/contracts", contractListResponseSchema, { token });
}

export function getContract(token: string, contractId: string): Promise<ContractResponse> {
  return request(`/contracts/${encodeURIComponent(contractId)}`, contractResponseSchema, { token });
}

export function createContract(
  token: string,
  contract: CreateContractRequest,
): Promise<ContractResponse> {
  return request("/contracts", contractResponseSchema, {
    method: "POST",
    body: contract,
    token,
  });
}

/** Remplace la liste des appareils couverts par le contrat. */
export function setContractUnits(
  token: string,
  contractId: string,
  unitIds: readonly string[],
): Promise<ContractResponse> {
  return request(`/contracts/${encodeURIComponent(contractId)}`, contractResponseSchema, {
    method: "PATCH",
    body: { unitIds },
    token,
  });
}

/** Échéances calculées à la demande par le moteur du lot L0.2 (spec 005, R4). */
export function listContractDeadlines(
  token: string,
  contractId: string,
): Promise<ComplianceDeadlineListResponse> {
  return request(
    `/contracts/${encodeURIComponent(contractId)}/deadlines`,
    complianceDeadlineListResponseSchema,
    { token },
  );
}

/**
 * OT du tenant, du plus récent au plus ancien.
 *
 * `open: "true"` rend les OT encore à traiter : c'est ce dont l'écran de saisie
 * a besoin pour détecter un doublon avant de proposer un formulaire (spec 007,
 * R2.1).
 */
export function listWorkOrders(
  token: string,
  query: WorkOrderListQuery = {},
): Promise<WorkOrderListResponse> {
  const search = new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== undefined) as [string, string][],
  ).toString();
  return request(`/work-orders${search === "" ? "" : `?${search}`}`, workOrderListResponseSchema, {
    token,
  });
}

export function getWorkOrder(token: string, id: string): Promise<WorkOrderResponse> {
  return request(`/work-orders/${encodeURIComponent(id)}`, workOrderResponseSchema, { token });
}

export function getWorkOrderChain(token: string, id: string): Promise<WorkOrderChainResponse> {
  return request(`/work-orders/${encodeURIComponent(id)}/chain`, workOrderChainResponseSchema, {
    token,
  });
}

export function createWorkOrder(
  token: string,
  workOrder: CreateWorkOrderRequest,
): Promise<WorkOrderResponse> {
  return request("/work-orders", workOrderResponseSchema, {
    method: "POST",
    body: workOrder,
    token,
  });
}

export function updateWorkOrder(
  token: string,
  id: string,
  changes: UpdateWorkOrderRequest,
): Promise<WorkOrderResponse> {
  return request(`/work-orders/${encodeURIComponent(id)}`, workOrderResponseSchema, {
    method: "PATCH",
    body: changes,
    token,
  });
}

/** Rattache un signalement de plus — sans créer d'OT (spec 007, R2.3). */
export function attachWorkOrderReport(token: string, id: string): Promise<WorkOrderResponse> {
  return request(`/work-orders/${encodeURIComponent(id)}/reports`, workOrderResponseSchema, {
    method: "POST",
    token,
  });
}

/**
 * Génère les visites périodiques du contrat sur douze mois (spec 009).
 *
 * Additive et idempotente : répétée, elle ne crée rien de plus et ne défait
 * rien. Les compteurs rendus disent ce qui a été fait.
 */
export function generateContractVisits(
  token: string,
  contractId: string,
): Promise<GenerateVisitsResponse> {
  return request(
    `/contracts/${encodeURIComponent(contractId)}/visits`,
    generateVisitsResponseSchema,
    { method: "POST", token },
  );
}

/**
 * Affecte l'OT ou le renvoie au backlog (spec 008, R2).
 *
 * Les deux champs voyagent **ensemble** : c'est le geste du glisser-déposer,
 * et le serveur refuse une combinaison mixte.
 */
export function assignWorkOrder(
  token: string,
  id: string,
  assignment: AssignWorkOrderRequest,
): Promise<WorkOrderResponse> {
  return request(`/work-orders/${encodeURIComponent(id)}/assignment`, workOrderResponseSchema, {
    method: "PATCH",
    body: assignment,
    token,
  });
}

/** Semaine de planning. `week` absent = la semaine en cours, résolue par le serveur. */
export function getPlanning(token: string, week?: string): Promise<PlanningResponse> {
  const search = week === undefined ? "" : `?week=${encodeURIComponent(week)}`;
  return request(`/planning${search}`, planningResponseSchema, { token });
}

export function listUsers(token: string): Promise<UserListResponse> {
  return request("/users", userListResponseSchema, { token });
}

export function createUser(token: string, user: CreateUserRequest): Promise<UserResponse> {
  return request("/users", userResponseSchema, { method: "POST", body: user, token });
}

/** Désactive, réactive, tient la fiche d'équipe (specs 008 et 020). */
export function updateUser(
  token: string,
  id: string,
  changes: UpdateUserRequest,
): Promise<UserResponse> {
  return request(`/users/${encodeURIComponent(id)}`, userResponseSchema, {
    method: "PATCH",
    body: changes,
    token,
  });
}

/** Ouvre le compte d'une personne reprise d'un fichier (spec 020, R2.2). */
export function openAccount(
  token: string,
  id: string,
  account: OpenAccountRequest,
): Promise<UserResponse> {
  return request(`/users/${encodeURIComponent(id)}/account`, userResponseSchema, {
    method: "POST",
    body: account,
    token,
  });
}

/** Secteurs (spec 020, R3). */
export function listSectors(token: string): Promise<SectorListResponse> {
  return request("/sectors", sectorListResponseSchema, { token });
}

export function createSector(token: string, sector: CreateSectorRequest): Promise<SectorResponse> {
  return request("/sectors", sectorResponseSchema, { method: "POST", body: sector, token });
}

export function updateSector(
  token: string,
  id: string,
  changes: UpdateSectorRequest,
): Promise<SectorResponse> {
  return request(`/sectors/${encodeURIComponent(id)}`, sectorResponseSchema, {
    method: "PATCH",
    body: changes,
    token,
  });
}

export async function deleteSector(token: string, id: string): Promise<void> {
  await send(`/sectors/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

/**
 * Recherche globale (spec 010).
 *
 * En dessous de deux caractères, le serveur rend une liste vide : le client
 * n'a pas à connaître ce seuil, il envoie ce qui est tapé.
 */
export function search(token: string, query: string): Promise<SearchResponse> {
  return request(`/search?q=${encodeURIComponent(query)}`, searchResponseSchema, { token });
}

/** Conformité du parc, calculée à chaque appel (spec 006, R7). */
export function getCompliance(token: string, query: ComplianceQuery): Promise<ComplianceResponse> {
  const params = new URLSearchParams();
  if (query.status !== undefined) {
    params.set("status", query.status);
  }
  if (query.equipmentType !== undefined) {
    params.set("equipmentType", query.equipmentType);
  }
  const search = params.size === 0 ? "" : `?${params}`;
  return request(`/compliance${search}`, complianceResponseSchema, { token });
}

/** Analyse un CSV sans rien écrire. `mapping` à `null` = laisser deviner. */
export function analyzeImport(
  token: string,
  body: z.input<typeof analyzeImportRequestSchema>,
): Promise<AnalyzeImportResponse> {
  return request("/parc-import/analyze", analyzeImportResponseSchema, {
    method: "POST",
    body,
    token,
  });
}

export function commitImport(
  token: string,
  body: z.input<typeof commitImportRequestSchema>,
): Promise<CommitImportResponse> {
  return request("/parc-import", commitImportResponseSchema, { method: "POST", body, token });
}

/** Import des clients et contacts (spec 015). */
export function analyzeCustomerImport(
  token: string,
  body: z.input<typeof analyzeCustomerImportRequestSchema>,
): Promise<AnalyzeCustomerImportResponse> {
  return request("/customer-import/analyze", analyzeCustomerImportResponseSchema, {
    method: "POST",
    body,
    token,
  });
}

export function commitCustomerImport(
  token: string,
  body: z.input<typeof commitCustomerImportRequestSchema>,
): Promise<CommitCustomerImportResponse> {
  return request("/customer-import", commitCustomerImportResponseSchema, {
    method: "POST",
    body,
    token,
  });
}

/** Import des contrats (spec 016). */
export function analyzeContractImport(
  token: string,
  body: z.input<typeof analyzeContractImportRequestSchema>,
): Promise<AnalyzeContractImportResponse> {
  return request("/contract-import/analyze", analyzeContractImportResponseSchema, {
    method: "POST",
    body,
    token,
  });
}

export function commitContractImport(
  token: string,
  body: z.input<typeof commitContractImportRequestSchema>,
): Promise<CommitContractImportResponse> {
  return request("/contract-import", commitContractImportResponseSchema, {
    method: "POST",
    body,
    token,
  });
}

/** Import de l'équipe (spec 020). */
export function analyzeTeamImport(
  token: string,
  body: z.input<typeof analyzeTeamImportRequestSchema>,
): Promise<AnalyzeTeamImportResponse> {
  return request("/team-import/analyze", analyzeTeamImportResponseSchema, {
    method: "POST",
    body,
    token,
  });
}

export function commitTeamImport(
  token: string,
  body: z.input<typeof commitTeamImportRequestSchema>,
): Promise<CommitTeamImportResponse> {
  return request("/team-import", commitTeamImportResponseSchema, { method: "POST", body, token });
}

/** Journal des imports, du plus récent au plus ancien (spec 017). */
export function fetchImportRuns(token: string): Promise<ImportRunListResponse> {
  return request("/import-runs", importRunListResponseSchema, { token });
}

/** Ce que l'annulation ferait, ou ce qui l'empêche ; rien n'est écrit. */
export function fetchImportCancellation(
  token: string,
  id: string,
): Promise<ImportCancellationResponse> {
  return request(`/import-runs/${id}/cancellation`, importCancellationResponseSchema, { token });
}

export function cancelImport(token: string, id: string): Promise<ImportRunResponse> {
  return request(`/import-runs/${id}/cancel`, importRunResponseSchema, { method: "POST", token });
}
