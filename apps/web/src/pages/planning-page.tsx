import type {
  PlanningCard as PlanningCardData,
  PlanningResponse,
  PlanningRow,
} from "@asc/contracts";
import {
  addDays,
  dayOfWeek,
  type IsoDate,
  isAfter,
  isBacklogDueSoon,
  isDayOff,
  isIsoDate,
  isoDate,
  startOfWeek,
} from "@asc/domain";
import {
  type CollisionDetection,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { WorkOrderCardContent } from "@/components/work-order-card";
import { assignWorkOrder, getCompliance, getPlanning } from "@/lib/api-client";
import { useSession } from "@/lib/auth";
import { formatDay, formatLongDate, formatWeekday } from "@/lib/dates";
import { planningKeyboardCoordinates } from "@/lib/planning-keyboard";

/**
 * Planning de la semaine (spec 008).
 *
 * C'est la page d'accueil du dispatcher, pas un module : « tout se fait depuis
 * le planning » (`07-principes-ux.md`, règle 1). Une ligne par technicien, sept
 * colonnes, et à gauche le backlog des OT qui attendent d'être placés.
 *
 * Le déplacement existe à la souris **et au clavier** (règle 5).
 */

const BACKLOG_ID = "backlog";

/**
 * Zone survolée : **celle où se trouve le centre de la carte**, sinon ce qu'elle
 * recouvre, et seulement à défaut la plus proche.
 *
 * Le centre d'abord : une carte haute recouvre en entier plusieurs lignes
 * courtes, à égalité, et la mauvaise pouvait être désignée.
 *
 * `closestCenter` seul compare des centres, et le backlog est une colonne qui
 * s'allonge à chaque visite générée. Une carte prise en haut d'un backlog de
 * dix cartes se retrouve alors plus près du centre d'une case de la grille que
 * de celui de son propre backlog : dnd-kit annonce une case avant le moindre
 * mouvement, et un dépôt sans déplacement affecterait l'OT à un technicien
 * qu'on n'a pas choisi.
 */
const centerFirst: CollisionDetection = (args) => {
  const { left, top, width, height } = args.collisionRect;
  const center = { x: left + width / 2, y: top + height / 2 };
  const underCenter = pointerWithin({ ...args, pointerCoordinates: center });
  if (underCenter.length > 0) {
    return underCenter;
  }
  const overlapping = rectIntersection(args);
  return overlapping.length > 0 ? overlapping : closestCenter(args);
};

/** `cell:<utilisateur>:<jour>` — l'identifiant porte l'affectation entière. */
function cellId(userId: string, day: string): string {
  return `cell:${userId}:${day}`;
}

interface Assignment {
  readonly assignee: string | null;
  readonly scheduledOn: string | null;
}

/** Lit l'affectation que désigne une zone de dépôt. `null` si elle est inconnue. */
function assignmentOf(droppableId: string): Assignment | null {
  if (droppableId === BACKLOG_ID) {
    return { assignee: null, scheduledOn: null };
  }
  const [prefix, userId, day] = droppableId.split(":");
  if (prefix !== "cell" || userId === undefined || day === undefined) {
    return null;
  }
  return { assignee: userId, scheduledOn: day };
}

/** Jour calendaire UTC courant, le même que celui du serveur. */
function currentDay(): IsoDate {
  return isoDate(new Date().toISOString().slice(0, 10));
}

/** Lundi de la semaine demandée, ou de la semaine en cours. */
function resolveWeek(requested: string | undefined): IsoDate {
  const day = requested !== undefined && isIsoDate(requested) ? isoDate(requested) : currentDay();
  return startOfWeek(day);
}

export function PlanningPage({ week }: { week: string | undefined }): React.JSX.Element {
  const session = useSession();
  const token = session?.accessToken ?? "";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const today = currentDay();
  const monday = resolveWeek(week);
  const queryKey = ["planning", monday] as const;

  const { data, isPending } = useQuery({
    queryKey,
    queryFn: () => getPlanning(token, monday),
    enabled: token !== "",
    placeholderData: keepPreviousData,
  });

  // Même clé que l'écran Conformité : le chiffre annoncé ici est le sien.
  const compliance = useQuery({
    queryKey: ["compliance", "all", "all"],
    queryFn: () => getCompliance(token, { status: undefined, equipmentType: undefined }),
    staleTime: 0,
    enabled: token !== "",
  });
  const overdue = compliance.data?.summary.overdue ?? 0;

  const assign = useMutation({
    mutationFn: ({ id, assignment }: { id: string; assignment: Assignment }) =>
      assignWorkOrder(token, id, {
        assignee: assignment.assignee,
        scheduledOn: assignment.scheduledOn === null ? null : isoDate(assignment.scheduledOn),
      }),
    // Déplacement optimiste : la carte est dans sa nouvelle case tout de suite.
    // Un planning qui clignote à chaque geste est inutilisable (R7.4).
    onMutate: ({ id, assignment }) => {
      const previous = queryClient.getQueryData<PlanningResponse>(queryKey);
      if (previous !== undefined) {
        queryClient.setQueryData(queryKey, moveCard(previous, id, assignment));
      }
      setError(null);
      return { previous };
    },
    onError: (mutationError, _variables, context) => {
      // Retour à la place d'origine, avec la raison : le serveur refuse par
      // exemple de renvoyer au backlog un OT déjà commencé (R4.4).
      if (context?.previous !== undefined) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      setError(mutationError.message);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: planningKeyboardCoordinates }),
  );

  function handleDragEnd({ active, over }: DragEndEvent): void {
    if (over === null) {
      return;
    }
    const assignment = assignmentOf(String(over.id));
    if (assignment === null) {
      return;
    }
    const card = findCard(data, String(active.id));
    if (card === undefined || isSameAssignment(card, assignment)) {
      return;
    }
    assign.mutate({ id: String(active.id), assignment });
  }

  function goToWeek(target: string): void {
    void navigate({ to: "/", search: { semaine: target } });
  }

  const days = data?.days ?? [];
  const rows = data?.rows ?? [];

  // Sur un petit écran la grille défile : elle s'ouvre sur aujourd'hui, pas sur
  // lundi.
  const gridRef = useRef<HTMLDivElement>(null);
  const loaded = data !== undefined;
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const current = grid?.querySelector<HTMLElement>('th[aria-current="date"]');
    if (loaded && grid && current && grid.scrollWidth > grid.clientWidth) {
      // La colonne des techniciens reste collée à gauche.
      const names = current.parentElement?.firstElementChild;
      grid.scrollLeft = current.offsetLeft - (names?.clientWidth ?? 0);
    }
  }, [loaded]);

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <h1>
            <span className="sr-only">Planning, </span>
            {`Semaine du ${formatLongDate(monday, today)}`}
          </h1>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              aria-label="Semaine précédente"
              onClick={() => goToWeek(addDays(monday, -7))}
            >
              <ChevronLeft aria-hidden="true" className="size-5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Semaine suivante"
              onClick={() => goToWeek(addDays(monday, 7))}
            >
              <ChevronRight aria-hidden="true" className="size-5" />
            </Button>
            {monday !== startOfWeek(today) && (
              <Button variant="ghost" onClick={() => goToWeek(startOfWeek(today))}>
                Cette semaine
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {overdue > 0 && (
            <Link
              to="/conformite"
              className="py-2.5 font-semibold text-[var(--color-destructive)] underline underline-offset-4"
            >
              {overdue === 1 ? "1 appareil en retard" : `${overdue} appareils en retard`}
            </Link>
          )}
          <Button asChild>
            <Link to="/ot/nouveau">Saisir une panne</Link>
          </Button>
        </div>
      </header>

      {error !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}

      {isPending && data === undefined ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">Chargement…</p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={centerFirst}
          onDragEnd={handleDragEnd}
          accessibility={{
            screenReaderInstructions: {
              draggable:
                "Appuyez sur Espace pour prendre cet OT, les flèches pour le déplacer de case en case, Espace pour le déposer, Échap pour annuler.",
            },
            announcements: {
              onDragStart: ({ active }) => `OT ${active.id} pris.`,
              onDragOver: ({ over }) =>
                over === null
                  ? "Hors de toute case."
                  : `Sur ${describeDroppable(String(over.id), data)}.`,
              onDragEnd: ({ over }) =>
                over === null
                  ? "Déplacement annulé, l'OT reste en place."
                  : `Déposé sur ${describeDroppable(String(over.id), data)}.`,
              onDragCancel: () => "Déplacement annulé, l'OT reste en place.",
            },
          }}
        >
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <Backlog
              cards={data?.backlog ?? []}
              today={today}
              // Préparer mars depuis janvier : les visites proches sont celles
              // de la semaine affichée, pas celles du jour.
              referenceOn={isAfter(monday, today) ? monday : today}
            />

            <div ref={gridRef} className="relative w-full min-w-0 flex-1 overflow-x-auto">
              <table className="w-full min-w-[68rem] table-fixed border-separate border-spacing-0 text-sm">
                <colgroup>
                  <col className="w-32" />
                  {days.map((day) => (
                    <col
                      key={day}
                      className={day !== today && isQuietWeekend(day, rows) ? "w-14" : undefined}
                    />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th className="sticky left-0 z-[1] bg-[var(--color-background)] p-2 pl-0 text-left align-bottom font-normal text-[var(--color-muted-foreground)]">
                      Technicien
                    </th>
                    {days.map((day) => (
                      <th
                        key={day}
                        aria-label={formatDay(day)}
                        aria-current={day === today ? "date" : undefined}
                        className={`px-3 py-2 text-left font-normal ${
                          day === today
                            ? "rounded-t-md bg-[var(--color-ink)] text-white shadow-[inset_0_4px_0_var(--color-brand)]"
                            : "text-[var(--color-muted-foreground)]"
                        }`}
                      >
                        <span className="block leading-tight">
                          {day === today ? "aujourd’hui" : formatWeekday(day)}
                        </span>
                        <span className="block font-display text-3xl leading-none font-extrabold">
                          {Number(day.slice(8))}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.user.id} className="align-top">
                      <th
                        scope="row"
                        className="sticky left-0 z-[1] border-t-2 border-[var(--color-ink)] bg-[var(--color-background)] py-3 pr-3 text-left font-normal"
                      >
                        <span className="block font-display text-xl leading-tight font-bold">
                          {row.user.name}
                        </span>
                        {(!row.user.active || !row.isFieldWorker) && (
                          <span className="text-xs text-[var(--color-muted-foreground)]">
                            {row.user.active ? "N’intervient plus sur le terrain" : "Désactivé"}
                          </span>
                        )}
                      </th>
                      {days.map((day) => (
                        <PlanningCell
                          key={day}
                          id={cellId(row.user.id, day)}
                          label={cellLabel(row, day)}
                          dayKind={dayKindOf(row, day)}
                          cards={row.cards.filter((card) => card.workOrder.scheduledOn === day)}
                          day={day}
                          today={today}
                        />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>

              {rows.length === 0 && (
                <p className="p-4 text-sm text-[var(--color-muted-foreground)]">
                  Personne n'intervient sur le terrain.{" "}
                  <Link to="/equipe" className="underline">
                    Créez un technicien
                  </Link>{" "}
                  pour commencer à planifier.
                </p>
              )}
            </div>
          </div>
        </DndContext>
      )}
    </section>
  );
}

/**
 * Réserve de travail : les OT ouverts que personne ne porte encore (R6).
 *
 * Un contrat pose un an de visites d'un coup. Les plus lointaines sont repliées
 * (spec 013, R3) : elles restent à un clic, sans noyer ce qui presse.
 */
function Backlog({
  cards,
  today,
  referenceOn,
}: {
  cards: readonly PlanningCardData[];
  today: IsoDate;
  referenceOn: IsoDate;
}): React.JSX.Element {
  const { setNodeRef, isOver } = useDroppable({ id: BACKLOG_ID });
  const [expanded, setExpanded] = useState(false);

  const soon = cards.filter((card) => isBacklogDueSoon(card.workOrder.dueOn, referenceOn));
  const later = cards.length - soon.length;
  const visible = expanded ? cards : soon;

  return (
    <div className="w-full lg:w-64 lg:shrink-0">
      <h2 className="mb-2">À placer</h2>
      <div
        ref={setNodeRef}
        data-testid="planning-backlog"
        className={`min-h-24 border-t-2 border-[var(--color-ink)] py-1 ${
          isOver ? "bg-[var(--color-accent)]" : ""
        }`}
      >
        {visible.length === 0 && (
          <p className="py-3 text-sm text-[var(--color-muted-foreground)]">
            {later > 0
              ? "Rien à placer dans les six semaines."
              : "Rien en attente. Les OT créés arrivent ici."}
          </p>
        )}
        <div className="-mx-2">
          {visible.map((card) => (
            <WorkOrderCard key={card.workOrder.id} card={card} today={today} />
          ))}
        </div>
      </div>
      {later > 0 && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="min-h-11 w-full border-t border-[var(--color-border)] py-2.5 text-left text-sm underline underline-offset-4"
        >
          {expanded
            ? "Masquer les visites lointaines"
            : `${later} ${later === 1 ? "visite" : "visites"} dans plus de six semaines`}
        </button>
      )}
    </div>
  );
}

/** Une case de la grille : un technicien, un jour. */
function PlanningCell({
  id,
  label,
  dayKind,
  cards,
  day,
  today,
}: {
  id: string;
  label: string;
  dayKind: DayKind;
  cards: readonly PlanningCardData[];
  day: IsoDate;
  today: IsoDate;
}): React.JSX.Element {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <td
      ref={setNodeRef}
      data-testid={id}
      aria-label={label}
      className={`border-t-2 border-[var(--color-ink)] p-1 ${cellBackground(dayKind, day === today, isOver)}`}
    >
      {dayKind === "off" && cards.length > 0 && (
        <p className="px-2 pt-1 text-xs text-[var(--color-muted-foreground)]">Jour non travaillé</p>
      )}
      {cards.map((card) => (
        <WorkOrderCard key={card.workOrder.id} card={card} today={today} />
      ))}
    </td>
  );
}

/** `off` : la fiche dit que la personne ne travaille pas ce jour-là (spec 020, R5.3). */
type DayKind = "worked" | "off" | "weekend";

function dayKindOf({ workingDays }: Pick<PlanningRow, "workingDays">, day: IsoDate): DayKind {
  if (isDayOff(workingDays, day)) {
    return "off";
  }
  // Jours non renseignés : le week-end reste gris, sans rien affirmer.
  return workingDays.length === 0 && dayOfWeek(day) >= 6 ? "weekend" : "worked";
}

const cellLabel = (row: PlanningRow, day: IsoDate) =>
  `${row.user.name}, ${formatDay(day)}${dayKindOf(row, day) === "off" ? ", jour non travaillé" : ""}`;

/** Un week-end sans OT, et où personne ne travaille, ne prend que la place de sa date. */
const isQuietWeekend = (day: IsoDate, rows: readonly PlanningRow[]) =>
  dayOfWeek(day) >= 6 &&
  rows.every(
    (row) =>
      dayKindOf(row, day) !== "worked" &&
      row.cards.every((card) => card.workOrder.scheduledOn !== day),
  );

function cellBackground(dayKind: DayKind, isToday: boolean, isOver: boolean): string {
  if (isOver) {
    return "bg-[var(--color-accent)]";
  }
  // Une absence passe avant le repère du jour, que l'en-tête donne déjà.
  if (dayKind === "off") {
    return "bg-[var(--color-muted)]";
  }
  if (isToday) {
    return "bg-[var(--color-tint)]";
  }
  return dayKind === "weekend" ? "bg-[var(--color-muted)]" : "";
}

/** Carte déplaçable — souris et clavier (R7.1). */
function WorkOrderCard({
  card,
  today,
}: {
  card: PlanningCardData;
  today: IsoDate;
}): React.JSX.Element {
  const { workOrder } = card;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: workOrder.id,
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      data-testid="planning-card"
      data-reference={workOrder.reference}
      style={
        transform === null
          ? undefined
          : { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
      }
      className={`cursor-grab rounded-md p-2 text-left text-sm hover:bg-[var(--color-accent)] ${
        isDragging ? "relative z-10 bg-[var(--color-background)] shadow-lg" : ""
      }`}
    >
      <WorkOrderCardContent card={card} today={today} />
    </div>
  );
}

/** Libellé parlé d'une zone de dépôt, pour les annonces aux lecteurs d'écran. */
function describeDroppable(droppableId: string, planning: PlanningResponse | undefined): string {
  if (droppableId === BACKLOG_ID) {
    return "la liste à planifier";
  }
  const assignment = assignmentOf(droppableId);
  if (assignment === null || assignment.assignee === null || assignment.scheduledOn === null) {
    return "une case inconnue";
  }
  const row = planning?.rows.find(({ user }) => user.id === assignment.assignee);
  const day = isoDate(assignment.scheduledOn);
  return row === undefined ? `un technicien, ${formatDay(day)}` : cellLabel(row, day);
}

function findCard(
  planning: PlanningResponse | undefined,
  workOrderId: string,
): PlanningCardData | undefined {
  if (planning === undefined) {
    return undefined;
  }
  const inRows = planning.rows.flatMap((row) => row.cards);
  return [...planning.backlog, ...inRows].find((card) => card.workOrder.id === workOrderId);
}

function isSameAssignment(card: PlanningCardData, assignment: Assignment): boolean {
  return (
    card.workOrder.assignee === assignment.assignee &&
    card.workOrder.scheduledOn === assignment.scheduledOn
  );
}

/**
 * Déplace la carte dans la copie locale du planning.
 *
 * Le statut suit la même règle que le serveur (spec 008, R4.2) : sans cela
 * l'affichage optimiste montrerait « À traiter » sur un OT qu'on vient de
 * planifier, puis se corrigerait — exactement le clignotement qu'on évite.
 */
function moveCard(
  planning: PlanningResponse,
  workOrderId: string,
  assignment: Assignment,
): PlanningResponse {
  const card = findCard(planning, workOrderId);
  if (card === undefined) {
    return planning;
  }

  const moved: PlanningCardData = {
    ...card,
    // La proposition ne vaut que pour une carte à placer ; le serveur la rend.
    suggestedTechnicianName: null,
    workOrder: {
      ...card.workOrder,
      assignee: assignment.assignee,
      scheduledOn: assignment.scheduledOn === null ? null : isoDate(assignment.scheduledOn),
      status:
        card.workOrder.status === "new" || card.workOrder.status === "assigned"
          ? assignment.assignee === null
            ? "new"
            : "assigned"
          : card.workOrder.status,
    },
  };
  const without = (cards: readonly PlanningCardData[]): PlanningCardData[] =>
    cards.filter((candidate) => candidate.workOrder.id !== workOrderId);

  const inWeek =
    assignment.scheduledOn !== null && planning.days.some((day) => day === assignment.scheduledOn);

  return {
    ...planning,
    backlog:
      assignment.assignee === null
        ? [moved, ...without(planning.backlog)]
        : without(planning.backlog),
    rows: planning.rows.map((row) => ({
      ...row,
      cards:
        row.user.id === assignment.assignee && inWeek
          ? [...without(row.cards), moved]
          : without(row.cards),
    })),
  };
}
