/**
 * @asc/domain — entités, types et règles métier PURES.
 *
 * Zéro dépendance framework, zéro I/O, aucune lecture d'horloge
 * (`docs/03-application/07-phase0-fondations.md`).
 */
export {
  type ComplianceDeadline,
  computeDeadlines,
  type DeadlineKind,
  type DeadlineStatus,
  lastCompletedVisitOn,
} from "./compliance/deadlines.js";
export { activeContractFor, worstDeadlineStatus } from "./compliance/parc-compliance.js";
export { completedVisitsOf, isDatedVisit } from "./compliance/visit-history.js";
export {
  type CoveragePeriod,
  conflictingUnitIds,
  duplicatedUnitIds,
  hasLegalDuration,
  isActiveOn,
  MINIMUM_CONTRACT_YEARS,
  periodsOverlap,
} from "./contracts/contract-rules.js";
export {
  catchUpVisits,
  type ExistingVisit,
  type LastVisitOf,
  missingVisits,
  type PendingVisit,
  type RealignedVisit,
  realignVisits,
  type ScheduledVisit,
  scheduleVisits,
  VISIT_SCHEDULE_HORIZON_MONTHS,
} from "./contracts/visit-schedule.js";
export {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  compareIsoDate,
  daysInMonth,
  differenceInDays,
  type IsoDate,
  isAfter,
  isBefore,
  isIsoDate,
  isLeapYear,
  isoDate,
} from "./date/iso-date.js";
export {
  DAYS_PER_WEEK,
  dayOfWeek,
  isSameWeek,
  startOfWeek,
  weekDays,
} from "./date/week.js";
export {
  CONTRACT_TYPES,
  type Contact,
  type Contract,
  type ContractType,
  CUSTOMER_TYPES,
  type Customer,
  type CustomerType,
  type EntrapmentDetails,
  EQUIPMENT_TYPES,
  type EquipmentType,
  type Id,
  type MaintenanceVisit,
  type Qualification,
  type Sector,
  type Site,
  type TeamMember,
  type Unit,
  USER_ROLES,
  type User,
  type UserRole,
  type Weekday,
  WORK_ORDER_PRIORITIES,
  WORK_ORDER_STATUSES,
  WORK_ORDER_TYPES,
  type WorkOrder,
  type WorkOrderPriority,
  type WorkOrderStatus,
  type WorkOrderType,
} from "./entities.js";
export {
  allowedPrioritiesFor,
  GATE_VISIT_ALERT_DAYS,
  GATE_VISIT_INTERVAL_MONTHS,
  GATE_VISIT_SCHEDULE_INTERVAL_DAYS,
  INSPECTION_ALERT_MONTHS,
  INSPECTION_INTERVAL_YEARS,
  type MaintenanceRules,
  maintenanceRulesOf,
  VISIT_ALERT_DAYS,
  VISIT_INTERVAL_WEEKS,
  VISIT_SCHEDULE_INTERVAL_DAYS,
  type VisitDeadlineKind,
} from "./equipment/maintenance-rules.js";
export { DomainError } from "./errors.js";
export type { ImportIssue } from "./import/cells.js";
export {
  type ColumnMapping,
  duplicatedColumns,
  IMPORT_FIELDS,
  type ImportField,
  missingRequiredFields,
  REQUIRED_IMPORT_FIELDS,
  suggestColumnMapping,
} from "./import/column-mapping.js";
export type { PlannedContact } from "./import/contact-collector.js";
export {
  buildContractImportPlan,
  type ContractAnswers,
  type ContractImportContext,
  type ContractImportPlan,
  NO_CONTRACT_ANSWERS,
  PAST_END_MEANINGS,
  type PastEndMeaning,
  type PlannedContract,
} from "./import/contract-import-plan.js";
export {
  CONTRACT_IMPORT_FIELDS,
  type ContractColumnMapping,
  type ContractImportField,
  REQUIRED_CONTRACT_IMPORT_FIELDS,
  suggestContractColumnMapping,
} from "./import/contract-mapping.js";
export { type CsvRow, type CsvSeparator, type CsvTable, parseCsv, toCsv } from "./import/csv.js";
export {
  buildCustomerImportPlan,
  type CustomerAnswers,
  type CustomerImportPlan,
  NO_CUSTOMER_ANSWERS,
} from "./import/customer-import-plan.js";
export {
  CUSTOMER_IMPORT_FIELDS,
  type CustomerColumnMapping,
  type CustomerImportField,
  REQUIRED_CUSTOMER_IMPORT_FIELDS,
  suggestCustomerColumnMapping,
} from "./import/customer-mapping.js";
export type {
  CustomerCandidate,
  CustomerDecision,
  CustomerDecisions,
  CustomerMatch,
  PlannedCustomer,
} from "./import/customer-matcher.js";
export {
  type ImportCancellation,
  type ParkRecords,
  planImportCancellation,
} from "./import/import-cancellation.js";
export {
  COMPARED_FIELDS,
  type ComparedField,
  type ComparisonContext,
  type ComparisonResult,
  DIFFERENCE_CHOICES,
  type DifferenceChoice,
  type DifferenceChoices,
  type ImportBaseline,
  type ImportDifference,
  importBaselineOf,
  NO_COMPARISON,
} from "./import/import-comparison.js";
export {
  buildImportPlan,
  type ImportPlan,
  type ParcCustomerContext,
  type PlannedSite,
  type PlannedUnit,
  siteKeyOf,
} from "./import/import-plan.js";
export {
  changesNothing,
  type FingerprintOf,
  forgetRecord,
  IMPORT_KINDS,
  type ImportChanges,
  type ImportCounts,
  type ImportKind,
  type ImportRun,
  type Imprint,
  type ImprintedRecord,
  importChangesOf,
  importCountsOf,
  isUntouchedVisit,
  type MovedVisit,
  NO_IMPORT_CHANGES,
  PERIODIC_VISIT_SUMMARY,
  type Previous,
  type SavedRecords,
  type UpdatedRecord,
} from "./import/import-run.js";
export {
  buildTeamImportPlan,
  type PlannedMember,
  type PlannedSector,
  type TeamImportPlan,
} from "./import/team-import-plan.js";
export {
  REQUIRED_TEAM_IMPORT_FIELDS,
  suggestTeamColumnMapping,
  TEAM_IMPORT_FIELDS,
  type TeamColumnMapping,
  type TeamImportField,
} from "./import/team-mapping.js";
export { formatCoordinates, parseCoordinates } from "./map/coordinates.js";
export {
  groupNearbyPins,
  MAP_STATUSES,
  type MapPin,
  type MapSite,
  type MapStatus,
  type MapUnit,
  mapPinsOf,
  type PinGroup,
  worstMapStatus,
} from "./map/map-pins.js";
export {
  type AddressMatch,
  addressOf,
  type GeoPoint,
  LOCATION_STATUSES,
  type LocationStatus,
  locationOf,
  manualPlacement,
  needsLocating,
  type Placement,
  placementFromMatch,
  type SiteLocation,
} from "./map/placement.js";
export {
  compareSearchResults,
  MATCH_QUALITIES,
  MAX_SEARCH_RESULTS,
  type MatchQuality,
  MIN_SEARCH_LENGTH,
  matchQualityOf,
  type RankedResult,
  rankSearchResults,
  SEARCH_KINDS,
  type SearchKind,
} from "./search/global-search.js";
export { normalizeSearchText, siteMatchesQuery } from "./sites/site-search.js";
export {
  QUALIFICATION_ALERT_DAYS,
  type QualificationStatus,
  qualificationStatusOf,
} from "./team/qualifications.js";
export {
  type Assignable,
  canBeAssigned,
  postalCodesWithoutSector,
  sectorOf,
  type TechnicianSuggestion,
  technicianSuggester,
} from "./team/technicians.js";
export { isDayOff, WEEKDAYS, workingDaysLabel } from "./team/working-days.js";
export {
  type AssignmentRefusal,
  assignmentRefusal,
  isCoherentAssignment,
  isConsistentAssignment,
  isPlanned,
  isUnplanned,
  statusAfterAssignment,
  type WorkOrderAssignment,
} from "./work-orders/assignment.js";
export { BACKLOG_HORIZON_DAYS, isBacklogDueSoon } from "./work-orders/backlog.js";
export {
  type CompletionRefusal,
  completionDateOf,
  completionRefusal,
} from "./work-orders/completion.js";
export {
  compareByUrgency,
  type DispatchOrdered,
  sortByUrgency,
} from "./work-orders/dispatch-order.js";
export {
  followedUpBy,
  followUpChainOf,
  wouldCreateFollowUpCycle,
} from "./work-orders/follow-up.js";
export {
  allowedTransitionsFrom,
  canTransition,
  formatWorkOrderReference,
  isTerminalStatus,
} from "./work-orders/status-transitions.js";
