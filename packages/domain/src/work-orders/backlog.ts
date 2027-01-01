import { addDays, type IsoDate, isAfter } from "../date/iso-date.js";

/**
 * Six semaines : tout ce qui peut devenir exigible avant la prochaine visite
 * d'un ascenseur. Au-delà, une visite générée n'aide pas à décider aujourd'hui.
 */
export const BACKLOG_HORIZON_DAYS = 42;

/**
 * Un OT en attente mérite-t-il l'attention maintenant (spec 013, R3) ?
 *
 * Sans échéance, toujours : une panne est due tout de suite.
 */
export function isBacklogDueSoon(dueOn: IsoDate | null, referenceOn: IsoDate): boolean {
  return dueOn === null || !isAfter(dueOn, addDays(referenceOn, BACKLOG_HORIZON_DAYS));
}
