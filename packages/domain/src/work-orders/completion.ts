import { type IsoDate, isAfter } from "../date/iso-date.js";
import type { WorkOrder } from "../entities.js";

/**
 * Date réelle d'une visite (spec 014, R1).
 *
 * Fonctions pures : « aujourd'hui » est un paramètre, et le refus est un motif
 * que la frontière traduit en phrase.
 */

export type CompletionRefusal = "future" | "not_a_visit" | "not_done";

type Completable = Pick<WorkOrder, "completedOn" | "status" | "type">;

/**
 * Motif de refus d'une date demandée, ou `null` si elle est recevable.
 *
 * `next` est l'OT **après** le changement de statut demandé : clôturer et dater
 * se font d'un seul geste.
 */
export function completionRefusal(
  next: Completable,
  requested: IsoDate,
  today: IsoDate,
): CompletionRefusal | null {
  if (next.type !== "visit") {
    return "not_a_visit";
  }
  if (next.status !== "done") {
    return "not_done";
  }
  return isAfter(requested, today) ? "future" : null;
}

/**
 * Date à enregistrer : celle demandée, sinon celle déjà connue, sinon
 * aujourd'hui pour une visite **qu'on est en train** de clôturer.
 *
 * Une visite clôturée sans date avant ce champ reste sans date : modifier sa
 * description ne doit pas la dater d'aujourd'hui.
 */
export function completionDateOf(
  current: Completable,
  next: Completable,
  requested: IsoDate | undefined,
  today: IsoDate,
): IsoDate | null {
  if (requested !== undefined) {
    return requested;
  }
  const isClosing = current.status !== "done" && next.status === "done";
  return isClosing && next.type === "visit" ? today : current.completedOn;
}
