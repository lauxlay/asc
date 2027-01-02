import { addDays, type IsoDate, isAfter } from "../date/iso-date.js";
import type { Qualification } from "../entities.js";

/** Échéance d'une habilitation (spec 020, R1.2). */

/** De quoi trouver une place en formation avant la date. */
export const QUALIFICATION_ALERT_DAYS = 60;

export type QualificationStatus = "expired" | "to_renew" | "valid" | "undated";

export function qualificationStatusOf(
  { expiresOn }: Qualification,
  today: IsoDate,
): QualificationStatus {
  if (expiresOn === null) {
    return "undated";
  }
  if (isAfter(today, expiresOn)) {
    return "expired";
  }
  return isAfter(expiresOn, addDays(today, QUALIFICATION_ALERT_DAYS)) ? "valid" : "to_renew";
}
