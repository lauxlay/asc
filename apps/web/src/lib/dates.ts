/**
 * Dates lisibles. L'API parle en jours ISO (`2027-01-05`), l'écran en français :
 * la conversion se fait ici, à l'affichage seulement.
 */

const formatter = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("fr-FR", { ...options, timeZone: "UTC" });

const DATE = formatter({ day: "numeric", month: "short", year: "numeric" });
const DAY = formatter({ weekday: "short", day: "numeric", month: "short" });
const DAY_OF_MONTH = formatter({ day: "numeric", month: "short" });
const WEEKDAY = formatter({ weekday: "short" });
const LONG = formatter({ day: "numeric", month: "long" });

/** Aujourd'hui en ISO, au même sens que l'API (jour UTC) : valeur d'un champ date. */
export const todayIso = () => new Date().toISOString().slice(0, 10);

const utc = (day: string) => new Date(`${day}T00:00:00Z`);

/** Le premier du mois s'écrit « 1er », ce que `Intl` ne fait pas. */
const ordinal = (text: string) => text.replace(/(^|\s)1 /, "$11er ");

/** « 5 janv. 2027 » */
export const formatDate = (day: string) => ordinal(DATE.format(utc(day)));

/** « mar. 5 janv. » */
export const formatDay = (day: string) => ordinal(DAY.format(utc(day)));

/** « 5 janv. » */
export const formatDayOfMonth = (day: string) => ordinal(DAY_OF_MONTH.format(utc(day)));

/** « mar. » */
export const formatWeekday = (day: string) => WEEKDAY.format(utc(day));

/** « 5 janvier », avec l'année si ce n'est pas celle de `today`. */
export function formatLongDate(day: string, today: string): string {
  const label = ordinal(LONG.format(utc(day)));
  const year = day.slice(0, 4);
  return year === today.slice(0, 4) ? label : `${label} ${year}`;
}

/** Un instant se lit à l'heure de l'utilisateur, au contraire d'un jour. */
const DATE_TIME = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** « 5 janv. 2027, 14:05 » */
export const formatDateTime = (instant: string) => ordinal(DATE_TIME.format(new Date(instant)));
