import {
  addDays,
  addMonths,
  compareIsoDate,
  type IsoDate,
  isAfter,
  isBefore,
} from "../date/iso-date.js";
import type { Contract, EquipmentType, Id } from "../entities.js";
import { maintenanceRulesOf } from "../equipment/maintenance-rules.js";
import { isActiveOn } from "./contract-rules.js";

/**
 * Calendrier prévisionnel des visites périodiques (spec 009, R1).
 *
 * Fonction pure : elle dit à quelles dates les visites d'un contrat **devraient**
 * tomber, jamais ce qui a réellement été fait. La conformité, elle, se calcule
 * à partir des visites réalisées (`compliance/deadlines.ts`) — les deux ne
 * doivent pas être confondues.
 */

/** Profondeur du calendrier : au-delà, on planifierait un contrat résiliable. */
export const VISIT_SCHEDULE_HORIZON_MONTHS = 12;

/** Une échéance de visite à créer : un appareil, un jour. */
export interface ScheduledVisit {
  readonly unitId: Id;
  readonly dueOn: IsoDate;
}

/**
 * Échéances d'un appareil couvert, du plus proche au plus lointain.
 *
 * La série est **ancrée sur la prise d'effet du contrat** : la n-ième visite
 * tombe à `startsOn + n × cadence`, la cadence étant celle du type
 * d'équipement (spec 011, R3). Deux générations à des dates différentes
 * produisent donc exactement les mêmes jours, ce qui rend l'idempotence
 * possible sans marqueur en base.
 */
function dueDatesFor(contract: Contract, generatedOn: IsoDate, intervalDays: number): IsoDate[] {
  const horizon = addMonths(generatedOn, VISIT_SCHEDULE_HORIZON_MONTHS);
  // La fin de contrat borne le calendrier : on ne planifie pas au-delà de
  // l'engagement (R1.4).
  const last =
    contract.endsOn !== null && compareIsoDate(contract.endsOn, horizon) < 0
      ? contract.endsOn
      : horizon;

  const dates: IsoDate[] = [];
  let due = addDays(contract.startsOn, intervalDays);
  while (!isAfter(due, last)) {
    // Le passé ne se planifie pas (R1.5) : un contrat de trois ans reprend à sa
    // prochain créneau. L'échéance légale manquée, elle, revient par
    // `catchUpVisits`.
    if (!isAfter(generatedOn, due)) {
      dates.push(due);
    }
    due = addDays(due, intervalDays);
  }
  return dates;
}

/**
 * Calendrier complet du contrat : une série par appareil couvert, à la cadence
 * de son type.
 *
 * Trié par date puis par appareil, pour que deux appels rendent exactement la
 * même liste (le tri est stable : l'ordre du contrat départage).
 */
export function scheduleVisits(
  contract: Contract,
  generatedOn: IsoDate,
  equipmentTypeOf: (unitId: Id) => EquipmentType,
): ScheduledVisit[] {
  return contract.unitIds
    .flatMap((unitId) => {
      const { visitScheduleIntervalDays } = maintenanceRulesOf(equipmentTypeOf(unitId));
      return dueDatesFor(contract, generatedOn, visitScheduleIntervalDays).map((dueOn) => ({
        unitId,
        dueOn,
      }));
    })
    .sort((left, right) => compareIsoDate(left.dueOn, right.dueOn));
}

/** Ce que la génération a besoin de savoir d'une visite déjà en base. */
export interface ExistingVisit extends ScheduledVisit {
  readonly done: boolean;
}

/**
 * Visites de **rattrapage** d'un contrat repris en cours de route (spec 009, R8).
 *
 * La grille saute le passé. Si le contrat a démarré avant d'être saisi, le
 * créneau qui couvrait la première échéance légale peut être tombé, et le
 * planning proposerait alors la visite après la date limite. On pose donc **une**
 * visite, au jour exact qu'affiche la conformité, même s'il est déjà dépassé.
 *
 * Rien n'est rattrapé quand l'appareil a déjà une visite sous ce contrat avant
 * son prochain créneau : ce n'est plus une reprise, c'est le cours normal.
 */
export function catchUpVisits(
  contract: Contract,
  generatedOn: IsoDate,
  equipmentTypeOf: (unitId: Id) => EquipmentType,
  existing: readonly ExistingVisit[],
): ScheduledVisit[] {
  if (!isActiveOn(contract, generatedOn)) {
    return [];
  }
  return contract.unitIds.flatMap((unitId) => {
    const rules = maintenanceRulesOf(equipmentTypeOf(unitId));
    const dueOn = rules.nextVisitDueOn(contract.startsOn);
    const [nextSlot] = dueDatesFor(contract, generatedOn, rules.visitScheduleIntervalDays);
    const isBeforeNextSlot = (day: IsoDate) => nextSlot === undefined || isBefore(day, nextSlot);

    if (!isBeforeNextSlot(dueOn) || (contract.endsOn !== null && isAfter(dueOn, contract.endsOn))) {
      return [];
    }
    const alreadyFollowed = existing.some(
      (visit) =>
        visit.unitId === unitId &&
        isAfter(visit.dueOn, contract.startsOn) &&
        (visit.done || isBeforeNextSlot(visit.dueOn)),
    );
    return alreadyFollowed ? [] : [{ unitId, dueOn }];
  });
}

/**
 * Retire du calendrier les échéances déjà couvertes (spec 009, R3).
 *
 * `covered` est l'ensemble des couples (appareil, jour) qui portent déjà une
 * visite, **quel que soit son statut** : une visite annulée ne se recrée pas,
 * une visite planifiée ne se duplique pas.
 */
export function missingVisits(
  planned: readonly ScheduledVisit[],
  covered: ReadonlySet<string>,
): ScheduledVisit[] {
  return planned.filter((visit) => !covered.has(visitKey(visit.unitId, visit.dueOn)));
}

/** Clé naturelle d'une visite : l'appareil et le jour où elle est due. */
export function visitKey(unitId: Id, dueOn: IsoDate): string {
  return `${unitId} ${dueOn}`;
}
