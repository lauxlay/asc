import type { IsoDate } from "../date/iso-date.js";
import { dayOfWeek } from "../date/week.js";
import type { Weekday } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";

/** Jours travaillés (spec 020, R1, R5 et R6.3). */

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const satisfies readonly Weekday[];

const NAMES: readonly (readonly [Weekday, readonly string[]])[] = [
  [1, ["lundi", "lun", "lu", "l"]],
  [2, ["mardi", "mar", "ma"]],
  [3, ["mercredi", "mer", "me"]],
  [4, ["jeudi", "jeu", "je", "j"]],
  [5, ["vendredi", "ven", "ve", "v"]],
  [6, ["samedi", "sam", "sa", "s"]],
  [7, ["dimanche", "dim", "di", "d"]],
];

/** « M » seul est absent : mardi ou mercredi, on ne devine pas. */
const DAY_BY_NAME: ReadonlyMap<string, Weekday> = new Map(
  NAMES.flatMap(([day, names]) =>
    names.flatMap((name) => [[name, day] as const, [`${name}s`, day] as const]),
  ),
);

/** Initiales accolées : « LMMJV » ne se lit que d'une façon. */
const INITIALS = "lmmjvsd";

const RANGE = /^(?:du )?([a-z]+) ?(?:-|–|a|au) ?([a-z]+)$/;

/** Vide = non renseigné ; `undefined` = écriture inconnue. */
export function readWorkingDays(raw: string): readonly Weekday[] | undefined {
  const text = normalizeSearchText(raw).replaceAll(".", "");
  if (text === "") {
    return [];
  }
  if (text === "tous les jours" || text === "7j/7" || text === "7/7") {
    return WEEKDAYS;
  }
  if (text.length >= 5 && INITIALS.startsWith(text)) {
    return WEEKDAYS.slice(0, text.length);
  }

  const days = new Set<Weekday>();
  for (const part of text.split(/\s*(?:[,;/+\n]|\bet\b)\s*/).filter((item) => item !== "")) {
    const found = readRange(part) ?? readList(part);
    if (found === undefined) {
      return undefined;
    }
    for (const day of found) {
      days.add(day);
    }
  }
  return days.size === 0 ? undefined : WEEKDAYS.filter((day) => days.has(day));
}

/** `false` si le jour est travaillé, ou si on n'en sait rien. */
export function isDayOff(workingDays: readonly Weekday[], day: IsoDate): boolean {
  return workingDays.length > 0 && !workingDays.some((worked) => worked === dayOfWeek(day));
}

function readRange(text: string): readonly Weekday[] | undefined {
  const match = RANGE.exec(text);
  const from = DAY_BY_NAME.get(match?.[1] ?? "");
  const to = DAY_BY_NAME.get(match?.[2] ?? "");
  return from === undefined || to === undefined || from > to
    ? undefined
    : WEEKDAYS.filter((day) => day >= from && day <= to);
}

/** « lundi mardi jeudi », sans virgule. */
function readList(text: string): readonly Weekday[] | undefined {
  const days: Weekday[] = [];
  for (const word of text.split(" ")) {
    const day = DAY_BY_NAME.get(word);
    if (day === undefined) {
      return undefined;
    }
    days.push(day);
  }
  return days;
}

const LABELS: Readonly<Record<Weekday, string>> = {
  1: "lundi",
  2: "mardi",
  3: "mercredi",
  4: "jeudi",
  5: "vendredi",
  6: "samedi",
  7: "dimanche",
};

/** « lundi au vendredi », ou « lundi, mardi, jeudi » ; `null` = non renseigné. */
export function workingDaysLabel(days: readonly Weekday[]): string | null {
  const [first] = days;
  const last = days.at(-1);
  if (first === undefined || last === undefined) {
    return null;
  }
  if (days.length === WEEKDAYS.length) {
    return "tous les jours";
  }
  const isRun = days.length > 2 && last - first === days.length - 1;
  return isRun ? `${LABELS[first]} au ${LABELS[last]}` : days.map((day) => LABELS[day]).join(", ");
}
