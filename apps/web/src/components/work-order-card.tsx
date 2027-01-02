import type { PlanningCard } from "@asc/contracts";
import { type IsoDate, isAfter } from "@asc/domain";
import { EquipmentIcon } from "@/components/equipment-label";
import { formatDayOfMonth } from "@/lib/dates";
import { WORK_ORDER_TYPE_LABELS } from "@/lib/work-order-labels";

/**
 * Contenu d'une carte du planning (spec 013, R2).
 *
 * L'immeuble d'abord : c'est ce que le dispatcher cherche. Le pictogramme dit
 * l'équipement par sa forme et la nature de l'OT par son fond, plein pour une
 * panne, vide pour une visite. Le rouge reste aux personnes bloquées et aux
 * échéances dépassées (`07-principes-ux.md`, règle 4).
 */
type Tone = "alert" | "closed" | "solid" | "outline";

const MARK_CLASS: Readonly<Record<Tone, string>> = {
  alert: "border-[var(--color-destructive)] bg-[var(--color-destructive)] text-white",
  solid: "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-brand)]",
  outline: "border-[var(--color-ink)] bg-[var(--color-background)] text-[var(--color-ink)]",
  closed:
    "border-[var(--color-border)] bg-[var(--color-background)] text-[var(--color-muted-foreground)]",
};

export function WorkOrderCardContent({
  card,
  today,
}: {
  card: PlanningCard;
  today: IsoDate;
}): React.JSX.Element {
  const { workOrder } = card;
  const closed = workOrder.status === "done" || workOrder.status === "cancelled";
  const late = !closed && workOrder.dueOn !== null && isAfter(today, workOrder.dueOn);
  const trapped = !closed && workOrder.priority === "entrapment";
  const tone: Tone = closed
    ? "closed"
    : trapped
      ? "alert"
      : workOrder.type === "visit"
        ? "outline"
        : "solid";
  const muted = closed ? "text-[var(--color-muted-foreground)]" : "";

  return (
    <>
      <span className="flex items-center gap-2">
        <span
          className={`grid size-8 shrink-0 place-items-center rounded border-2 ${MARK_CLASS[tone]}`}
        >
          <EquipmentIcon type={card.equipmentType} className="size-4" />
        </span>
        <span className="min-w-0 leading-tight">
          <span
            className={`block font-display text-[1.0625rem] font-bold whitespace-nowrap ${trapped || late ? "text-[var(--color-destructive)]" : muted}`}
          >
            {labelOf(card, late)}
          </span>
          <span className="block text-xs text-[var(--color-muted-foreground)]">
            {workOrder.reference}
          </span>
        </span>
      </span>
      <span className={`mt-1.5 block font-display text-lg leading-tight font-bold ${muted}`}>
        {card.siteName}
      </span>
      <span className={`block leading-snug ${muted}`}>{card.unitReference}</span>
      {workOrder.type !== "visit" && !closed && (
        <span className="line-clamp-2 leading-snug text-[var(--color-muted-foreground)]">
          {workOrder.summary}
        </span>
      )}
      {card.suggestedTechnicianName !== null && (
        <span className="block leading-snug text-[var(--color-muted-foreground)]">
          Proposé : {card.suggestedTechnicianName}
        </span>
      )}
      {/* Échéance réglementaire des visites générées (spec 009, R6.1) : c'est
          elle qui dit au dispatcher dans quel ordre vider le backlog. */}
      {workOrder.dueOn !== null && !closed && (
        <span
          className={`block leading-snug ${
            late ? "text-[var(--color-destructive)]" : "text-[var(--color-muted-foreground)]"
          }`}
        >
          {late ? "due" : "avant"} le {formatDayOfMonth(workOrder.dueOn)}
        </span>
      )}
    </>
  );
}

function labelOf({ workOrder }: PlanningCard, late: boolean): string {
  const type = WORK_ORDER_TYPE_LABELS[workOrder.type];
  if (workOrder.status === "done") {
    return `${type} clôturée`;
  }
  if (workOrder.status === "cancelled") {
    return `${type} annulée`;
  }
  if (workOrder.priority === "entrapment") {
    return "Personne bloquée";
  }
  if (late) {
    return `${type} en retard`;
  }
  if (workOrder.status === "in_progress") {
    return `${type} en cours`;
  }
  return workOrder.priority === "urgent" ? `${type} urgente` : type;
}
