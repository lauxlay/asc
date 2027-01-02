import type { DeadlineStatus } from "../compliance/deadlines.js";
import type { Id } from "../entities.js";
import type { GeoPoint, SiteLocation } from "./placement.js";

/** Repères de la carte et regroupement des voisins (spec 019, R5). */

export type MapStatus = DeadlineStatus | "unknown";

/** Du plus urgent au plus calme. Ne pas savoir n'est pas être en règle. */
export const MAP_STATUSES = [
  "overdue",
  "due_soon",
  "unknown",
  "ok",
] as const satisfies readonly MapStatus[];

export interface MapUnit {
  readonly id: Id;
  readonly status: MapStatus;
  /** Position propre (R4), `null` = celle de l'immeuble. */
  readonly point: GeoPoint | null;
}

export interface MapSite {
  readonly id: Id;
  readonly location: Pick<SiteLocation, "point" | "status">;
  readonly units: readonly MapUnit[];
}

export interface MapPin {
  readonly siteId: Id;
  readonly unitIds: readonly Id[];
  readonly point: GeoPoint;
  /** `null` = aucun appareil ici. */
  readonly status: MapStatus | null;
  /** Position à vérifier avant d'y envoyer quelqu'un (R1.3). */
  readonly isDoubtful: boolean;
}

export interface PinGroup {
  readonly pins: readonly MapPin[];
  readonly center: GeoPoint;
  readonly unitCount: number;
  readonly status: MapStatus | null;
}

export function worstMapStatus(statuses: readonly (MapStatus | null)[]): MapStatus | null {
  return MAP_STATUSES.find((status) => statuses.includes(status)) ?? null;
}

/** Un repère par immeuble placé, plus un par appareil placé à part. */
export function mapPinsOf(sites: readonly MapSite[]): readonly MapPin[] {
  return sites.flatMap((site) => {
    const pins: MapPin[] = [];
    const inside = site.units.filter((unit) => unit.point === null);
    if (site.location.point !== null && (inside.length > 0 || site.units.length === 0)) {
      pins.push({
        siteId: site.id,
        unitIds: inside.map((unit) => unit.id),
        point: site.location.point,
        status: worstMapStatus(inside.map((unit) => unit.status)),
        isDoubtful: site.location.status === "to_check",
      });
    }
    for (const unit of site.units) {
      if (unit.point !== null) {
        pins.push({
          siteId: site.id,
          unitIds: [unit.id],
          point: unit.point,
          status: unit.status,
          isDoubtful: false,
        });
      }
    }
    return pins;
  });
}

/** Largeur du monde au zoom 0, en pixels : la convention des tuiles vectorielles. */
const WORLD_SIZE = 512;

/** Projection Web Mercator, celle du fond de carte. */
function project({ latitude, longitude }: GeoPoint, zoom: number): readonly [number, number] {
  const size = WORLD_SIZE * 2 ** zoom;
  const sine = Math.sin((latitude * Math.PI) / 180);
  return [
    (longitude / 360 + 0.5) * size,
    (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * size,
  ];
}

/** Regroupe les repères à moins de `radius` pixels l'un de l'autre à ce zoom. */
export function groupNearbyPins(
  pins: readonly MapPin[],
  zoom: number,
  radius: number,
): readonly PinGroup[] {
  const groups: { readonly x: number; readonly y: number; readonly pins: MapPin[] }[] = [];
  for (const pin of pins) {
    const [x, y] = project(pin.point, zoom);
    const near = groups.find((group) => Math.hypot(group.x - x, group.y - y) < radius);
    if (near === undefined) {
      groups.push({ x, y, pins: [pin] });
    } else {
      near.pins.push(pin);
    }
  }
  return groups.map(({ pins: grouped }) => ({
    pins: grouped,
    center: {
      latitude: mean(grouped.map(({ point }) => point.latitude)),
      longitude: mean(grouped.map(({ point }) => point.longitude)),
    },
    unitCount: grouped.reduce((count, { unitIds }) => count + unitIds.length, 0),
    status: worstMapStatus(grouped.map(({ status }) => status)),
  }));
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
