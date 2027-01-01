import {
  addDays,
  addMonths,
  compareIsoDate,
  differenceInDays,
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

/** Dernière visite connue d'un appareil, `null` s'il n'y en a aucune. */
export type LastVisitOf = (unitId: Id) => IsoDate | null;

const NO_KNOWN_VISIT: LastVisitOf = () => null;

/**
 * Point de départ de la série d'un appareil : sa dernière visite connue, et la
 * prise d'effet du contrat à défaut (spec 014, R4.1). Le même que celui du
 * moteur d'échéances, pour que le planning et la conformité s'accordent.
 */
function anchorOf(contract: Contract, lastVisitOn: IsoDate | null): IsoDate {
  return lastVisitOn ?? contract.startsOn;
}

/**
 * Premier créneau à venir de la série, sans borne de fin.
 *
 * Le passé ne se planifie pas (spec 009, R1.5), ni les jours qui précèdent le
 * contrat : la dernière visite a pu être faite sous un autre.
 */
function firstSlotFrom(
  contract: Contract,
  anchor: IsoDate,
  on: IsoDate,
  intervalDays: number,
): IsoDate {
  const from = isBefore(on, contract.startsOn) ? contract.startsOn : on;
  let slot = addDays(anchor, intervalDays);
  while (isBefore(slot, from)) {
    slot = addDays(slot, intervalDays);
  }
  return slot;
}

/**
 * Échéances d'un appareil couvert, du plus proche au plus lointain.
 *
 * La n-ième visite tombe à `départ + n × cadence`, la cadence étant celle du
 * type d'équipement (spec 011, R3). Tant qu'aucune visite n'est faite, deux
 * générations à des dates différentes produisent donc les mêmes jours.
 */
function dueDatesFor(
  contract: Contract,
  anchor: IsoDate,
  generatedOn: IsoDate,
  intervalDays: number,
): IsoDate[] {
  const horizon = addMonths(generatedOn, VISIT_SCHEDULE_HORIZON_MONTHS);
  // La fin de contrat borne le calendrier : on ne planifie pas au-delà de
  // l'engagement (R1.4).
  const last =
    contract.endsOn !== null && isBefore(contract.endsOn, horizon) ? contract.endsOn : horizon;

  const dates: IsoDate[] = [];
  let due = firstSlotFrom(contract, anchor, generatedOn, intervalDays);
  while (!isAfter(due, last)) {
    dates.push(due);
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
  lastVisitOf: LastVisitOf = NO_KNOWN_VISIT,
): ScheduledVisit[] {
  return contract.unitIds
    .flatMap((unitId) => {
      const { visitScheduleIntervalDays } = maintenanceRulesOf(equipmentTypeOf(unitId));
      const anchor = anchorOf(contract, lastVisitOf(unitId));
      return dueDatesFor(contract, anchor, generatedOn, visitScheduleIntervalDays).map((dueOn) => ({
        unitId,
        dueOn,
      }));
    })
    .sort((left, right) => compareIsoDate(left.dueOn, right.dueOn));
}

/**
 * Ce que la génération a besoin de savoir d'une visite déjà en base.
 *
 * Les visites clôturées **et datées** n'en font pas partie : elles sont le
 * point de départ de la série (`LastVisitOf`), pas un créneau couvert.
 */
export interface ExistingVisit extends ScheduledVisit {
  /** Clôturée sans date connue, avant la spec 014. */
  readonly done: boolean;
}

/**
 * Visites de **rattrapage** (spec 009, R8).
 *
 * La grille saute le passé. Le créneau qui couvrait la prochaine échéance légale
 * peut donc être tombé, et le planning proposerait alors la visite après la date
 * limite. On pose **une** visite, au jour exact qu'affiche la conformité, même
 * s'il est déjà dépassé.
 *
 * Rien n'est rattrapé quand l'appareil a déjà une visite prévue avant son
 * prochain créneau : c'est le cours normal.
 */
export function catchUpVisits(
  contract: Contract,
  generatedOn: IsoDate,
  equipmentTypeOf: (unitId: Id) => EquipmentType,
  existing: readonly ExistingVisit[],
  lastVisitOf: LastVisitOf = NO_KNOWN_VISIT,
): ScheduledVisit[] {
  if (!isActiveOn(contract, generatedOn)) {
    return [];
  }
  return contract.unitIds.flatMap((unitId) => {
    const dueOn = catchUpDateFor(
      contract,
      equipmentTypeOf(unitId),
      lastVisitOf(unitId),
      generatedOn,
      existing.filter((visit) => visit.unitId === unitId),
    );
    return dueOn === null ? [] : [{ unitId, dueOn }];
  });
}

function catchUpDateFor(
  contract: Contract,
  equipmentType: EquipmentType,
  lastVisitOn: IsoDate | null,
  on: IsoDate,
  existing: readonly Omit<ExistingVisit, "unitId">[],
): IsoDate | null {
  const rules = maintenanceRulesOf(equipmentType);
  const anchor = anchorOf(contract, lastVisitOn);
  const dueOn = rules.nextVisitDueOn(anchor);
  const nextSlot = firstSlotFrom(contract, anchor, on, rules.visitScheduleIntervalDays);
  // Un créneau au-delà de la fin du contrat n'existe pas : rien ne borne alors.
  const isBeforeNextSlot = (day: IsoDate) =>
    isAfterEnd(contract, nextSlot) || isBefore(day, nextSlot);

  if (!isBeforeNextSlot(dueOn) || isAfterEnd(contract, dueOn)) {
    return null;
  }
  const alreadyFollowed = existing.some(
    (visit) => isAfter(visit.dueOn, anchor) && (visit.done || isBeforeNextSlot(visit.dueOn)),
  );
  return alreadyFollowed ? null : dueOn;
}

function isAfterEnd(contract: Contract, day: IsoDate): boolean {
  return contract.endsOn !== null && isAfter(day, contract.endsOn);
}

/**
 * `true` si une visite existante tient lieu de ce créneau (spec 014, R4.6).
 *
 * Une visite planifiée garde sa date quand la série se recale : elle tombe à
 * côté du nouveau créneau, sans qu'il faille en créer une seconde. Au-delà d'un
 * demi-intervalle, c'est le créneau voisin qu'elle couvre.
 */
function covers(visitDueOn: IsoDate, slot: IsoDate, intervalDays: number): boolean {
  return Math.abs(differenceInDays(visitDueOn, slot)) < intervalDays / 2;
}

/**
 * Retire du calendrier les créneaux déjà couverts (spec 009, R3).
 *
 * Toutes les visites existantes comptent, **quel que soit leur statut** : une
 * visite annulée ne se recrée pas, une visite planifiée ne se duplique pas.
 */
export function missingVisits(
  planned: readonly ScheduledVisit[],
  existing: readonly ScheduledVisit[],
  equipmentTypeOf: (unitId: Id) => EquipmentType,
): ScheduledVisit[] {
  const datesByUnit = new Map<Id, IsoDate[]>();
  for (const { unitId, dueOn } of existing) {
    datesByUnit.set(unitId, [...(datesByUnit.get(unitId) ?? []), dueOn]);
  }
  return planned.filter(({ unitId, dueOn }) => {
    const { visitScheduleIntervalDays } = maintenanceRulesOf(equipmentTypeOf(unitId));
    return !(datesByUnit.get(unitId) ?? []).some((day) =>
      covers(day, dueOn, visitScheduleIntervalDays),
    );
  });
}

/** Visite non datée d'un appareil, vue par le recalage. */
export interface PendingVisit {
  readonly id: Id;
  readonly dueOn: IsoDate;
  readonly done: boolean;
  /** `false` = planifiée, en cours, annulée ou clôturée : elle garde sa date. */
  readonly movable: boolean;
}

export interface RealignedVisit {
  readonly id: Id;
  readonly dueOn: IsoDate;
}

/**
 * Recale les visites à venir d'un appareil sur sa dernière visite connue
 * (spec 014, R4).
 *
 * Ne crée ni ne supprime rien : les visites que personne n'a touchées prennent,
 * dans l'ordre, les dates que la génération donnerait aujourd'hui. Celles qui ne
 * trouvent plus de place avant la fin du contrat gardent leur date.
 *
 * @returns seulement les visites dont la date change
 */
export function realignVisits(
  contract: Contract,
  equipmentType: EquipmentType,
  lastVisitOn: IsoDate | null,
  on: IsoDate,
  visits: readonly PendingVisit[],
): RealignedVisit[] {
  if (!isActiveOn(contract, on)) {
    return [];
  }
  // Après la fin du contrat, les visites relèvent du suivant.
  const ofContract = visits.filter((visit) => !isAfterEnd(contract, visit.dueOn));
  const fixed = ofContract.filter((visit) => !visit.movable);
  const movable = ofContract
    .filter((visit) => visit.movable)
    .sort((left, right) => compareIsoDate(left.dueOn, right.dueOn));

  const { visitScheduleIntervalDays: interval } = maintenanceRulesOf(equipmentType);
  const catchUp = catchUpDateFor(contract, equipmentType, lastVisitOn, on, fixed);
  let slot = firstSlotFrom(contract, anchorOf(contract, lastVisitOn), on, interval);
  const nextFreeSlot = (): IsoDate => {
    while (fixed.some((visit) => covers(visit.dueOn, slot, interval))) {
      slot = addDays(slot, interval);
    }
    const free = slot;
    slot = addDays(slot, interval);
    return free;
  };

  const realigned: RealignedVisit[] = [];
  for (const [index, visit] of movable.entries()) {
    const dueOn = index === 0 && catchUp !== null ? catchUp : nextFreeSlot();
    if (isAfterEnd(contract, dueOn)) {
      break;
    }
    if (dueOn !== visit.dueOn) {
      realigned.push({ id: visit.id, dueOn });
    }
  }
  return realigned;
}
