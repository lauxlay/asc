import { addMonths, addWeeks, type IsoDate } from "../date/iso-date.js";
import type { EquipmentType, WorkOrderPriority } from "../entities.js";
import { WORK_ORDER_PRIORITIES } from "../entities.js";

/**
 * Règles de maintenance par type d'équipement (spec 011, R1).
 *
 * **Seul endroit** où le type d'un appareil décide de quelque chose : ajouter un
 * équipement, c'est ajouter une ligne à `MAINTENANCE_RULES`, jamais un `if`
 * ailleurs. Sources : `docs/02-produit/05-conformite-reglementaire.md`.
 */

/** Ascenseur — au moins une visite toutes les 6 semaines (loi SAE 2003). */
export const VISIT_INTERVAL_WEEKS = 6;

/** Ascenseur — contrôle technique tous les 5 ans par un organisme agréé. */
export const INSPECTION_INTERVAL_YEARS = 5;

/** Ascenseur — fenêtre d'alerte des visites : l'horizon d'une tournée. */
export const VISIT_ALERT_DAYS = 7;

/** Ascenseur — fenêtre d'alerte du quinquennal. */
export const INSPECTION_ALERT_MONTHS = 6;

/**
 * Ascenseur — intervalle de génération, en jours.
 *
 * Générer pile à 42 jours ne laisserait aucune marge : une visite reportée d'un
 * jour mettrait l'appareil en infraction. Cinq semaines laissent une semaine de
 * rattrapage — arbitrage produit B7 du registre des décisions métier.
 */
export const VISIT_SCHEDULE_INTERVAL_DAYS = 35;

/** Portail — deux visites par an (arrêté du 12 novembre 1990, habitation). */
export const GATE_VISIT_INTERVAL_MONTHS = 6;

/** Portail — un mois d'avance : deux visites par an se regroupent par secteur. */
export const GATE_VISIT_ALERT_DAYS = 30;

/** Portail — 23 semaines : la même logique de marge que pour l'ascenseur (B8). */
export const GATE_VISIT_SCHEDULE_INTERVAL_DAYS = 161;

export type VisitDeadlineKind = "visit_6m" | "visit_6w";

export interface MaintenanceRules {
  /** Nature de l'échéance de visite produite par le moteur. */
  readonly visitKind: VisitDeadlineKind;
  /** Date limite légale de la visite qui suit `from`. */
  readonly nextVisitDueOn: (from: IsoDate) => IsoDate;
  readonly visitAlertDays: number;
  /** Cadence de génération, plus courte que la limite légale. */
  readonly visitScheduleIntervalDays: number;
  /** Contrôle par un organisme agréé, `null` si la loi n'en impose pas. */
  readonly inspection: { readonly intervalYears: number; readonly alertMonths: number } | null;
  /** Une personne peut-elle y être enfermée ? Commande la criticité P0. */
  readonly canTrapPeople: boolean;
  /** Peut-il donner sur une autre rue que son immeuble ? (spec 019, R4) */
  readonly canHaveOwnPosition: boolean;
}

const MAINTENANCE_RULES: Readonly<Record<EquipmentType, MaintenanceRules>> = {
  elevator: {
    visitKind: "visit_6w",
    nextVisitDueOn: (from) => addWeeks(from, VISIT_INTERVAL_WEEKS),
    visitAlertDays: VISIT_ALERT_DAYS,
    visitScheduleIntervalDays: VISIT_SCHEDULE_INTERVAL_DAYS,
    inspection: { intervalYears: INSPECTION_INTERVAL_YEARS, alertMonths: INSPECTION_ALERT_MONTHS },
    canTrapPeople: true,
    canHaveOwnPosition: false,
  },
  gate: {
    visitKind: "visit_6m",
    nextVisitDueOn: (from) => addMonths(from, GATE_VISIT_INTERVAL_MONTHS),
    visitAlertDays: GATE_VISIT_ALERT_DAYS,
    visitScheduleIntervalDays: GATE_VISIT_SCHEDULE_INTERVAL_DAYS,
    inspection: null,
    canTrapPeople: false,
    canHaveOwnPosition: true,
  },
};

export function maintenanceRulesOf(equipmentType: EquipmentType): MaintenanceRules {
  return MAINTENANCE_RULES[equipmentType];
}

/** Criticités qui ont un sens pour ce type, de la plus grave à la plus anodine (R4). */
export function allowedPrioritiesFor(equipmentType: EquipmentType): readonly WorkOrderPriority[] {
  return maintenanceRulesOf(equipmentType).canTrapPeople
    ? WORK_ORDER_PRIORITIES
    : WORK_ORDER_PRIORITIES.filter((priority) => priority !== "entrapment");
}
