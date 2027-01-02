import { type GeoPoint, groupNearbyPins, type MapPin, type PinGroup } from "@asc/domain";
import type { LngLatBoundsLike, Marker } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { MAP_STATUS_LABELS, MAP_STATUS_PIN_CLASS, unitCountLabel } from "@/lib/map-labels";
import { MapFrame } from "./map-frame";
import { useBaseMap } from "./use-base-map";

/** Deux repères plus proches que cela se recouvriraient. */
const GROUP_RADIUS = 40;

/** À ce zoom on distingue deux portes voisines : zoomer plus n'apprend rien. */
const CLOSEST_ZOOM = 17;

const PIN_CLASS =
  "flex h-9 min-w-9 cursor-pointer items-center justify-center rounded-full border-2 px-2 font-sans text-sm font-bold shadow-md";
const CHOSEN_CLASS = "outline-4 outline-offset-1 outline-[var(--color-brand)]";

/** Carte du parc (spec 019, R5) : un repère par groupe d'immeubles voisins. */
export function ParcMap({
  pins,
  nameOf,
  chosenSiteIds,
  onChoose,
}: {
  /** Même tableau d'un rendu à l'autre tant que le filtre ne change pas : la vue se cadre dessus. */
  pins: readonly MapPin[];
  nameOf: (siteId: string) => string;
  chosenSiteIds: readonly string[];
  onChoose: (siteIds: readonly string[]) => void;
}): React.JSX.Element {
  const container = useRef<HTMLDivElement>(null);
  const { status, base } = useBaseMap(container);
  const [zoom, setZoom] = useState<number | null>(null);
  /** Les repères sont refaits à chaque changement : celui du clavier doit le rester. */
  const chosenOnMap = useRef("");
  const focused = useRef<string | null>(null);

  useEffect(() => {
    if (base === null) {
      return;
    }
    const { map } = base;
    const readZoom = (): void => setZoom(map.getZoom());
    readZoom();
    map.on("zoomend", readZoom);
    return () => {
      map.off("zoomend", readZoom);
    };
  }, [base]);

  useEffect(() => {
    if (base !== null && pins.length > 0) {
      base.map.fitBounds(boundsOf(pins), { padding: 60, maxZoom: 15, animate: false });
    }
  }, [base, pins]);

  // Choisi dans la liste ou par un lien : la carte y va. Choisi sur la carte, il y est déjà.
  useEffect(() => {
    const chosen = pins.filter(({ siteId }) => chosenSiteIds.includes(siteId));
    if (base !== null && chosen.length > 0 && chosenSiteIds.join() !== chosenOnMap.current) {
      base.map.fitBounds(boundsOf(chosen), { padding: 80, maxZoom: 16, animate: false });
    }
  }, [base, pins, chosenSiteIds]);

  const groups = useMemo(
    () => (zoom === null ? [] : groupNearbyPins(pins, zoom, GROUP_RADIUS)),
    [pins, zoom],
  );

  useEffect(() => {
    if (base === null) {
      return;
    }
    const { map, library } = base;

    const open = (group: PinGroup): void => {
      const siteIds = [...new Set(group.pins.map(({ siteId }) => siteId))];
      const first = group.pins[0]?.point;
      const isOnePlace = group.pins.every(
        ({ point }) => point.latitude === first?.latitude && point.longitude === first?.longitude,
      );
      if (siteIds.length === 1 || isOnePlace || map.getZoom() >= CLOSEST_ZOOM) {
        chosenOnMap.current = siteIds.join();
        onChoose(siteIds);
      } else {
        map.fitBounds(boundsOf(group.pins), { padding: 80, maxZoom: CLOSEST_ZOOM });
      }
    };

    const markers = groups.map((group): Marker => {
      const siteIds = new Set(group.pins.map(({ siteId }) => siteId));
      const [onlySiteId] = siteIds;
      const isChosen = chosenSiteIds.some((siteId) => siteIds.has(siteId));
      const element = document.createElement("button");
      element.type = "button";
      element.className = [
        PIN_CLASS,
        group.status === null
          ? "border-[var(--color-border)] bg-white"
          : MAP_STATUS_PIN_CLASS[group.status],
        isChosen ? CHOSEN_CLASS : "",
      ].join(" ");
      element.dataset.pin = group.pins.map(({ siteId }) => siteId).join(" ");
      // Dans un groupe, la question se pose immeuble par immeuble, une fois zoomé.
      const isDoubtful = siteIds.size === 1 && group.pins.some((pin) => pin.isDoubtful);
      element.textContent = `${group.unitCount}${isDoubtful ? " ?" : ""}`;
      const place =
        siteIds.size === 1 ? nameOf(onlySiteId ?? "") : `${siteIds.size} immeubles voisins`;
      const state = group.status === null ? "" : `, ${MAP_STATUS_LABELS[group.status]}`;
      const doubt = isDoubtful ? ", position à vérifier" : "";
      element.setAttribute(
        "aria-label",
        `${place} : ${unitCountLabel(group.unitCount)}${state}${doubt}`,
      );
      element.setAttribute("aria-pressed", String(isChosen));
      element.title = place;
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        open(group);
      });
      const marker = new library.Marker({ element }).setLngLat(lngLatOf(group.center)).addTo(map);
      // Le retard passe devant ses voisins.
      element.style.zIndex = group.status === "overdue" ? "2" : "1";
      if (element.dataset.pin === focused.current) {
        element.focus({ preventScroll: true });
      }
      return marker;
    });
    return () => {
      const active = document.activeElement;
      focused.current = active instanceof HTMLElement ? (active.dataset.pin ?? null) : null;
      for (const marker of markers) {
        marker.remove();
      }
    };
  }, [base, groups, nameOf, chosenSiteIds, onChoose]);

  return <MapFrame container={container} status={status} className="h-[26rem] lg:h-[36rem]" />;
}

export function lngLatOf({ latitude, longitude }: GeoPoint): [number, number] {
  return [longitude, latitude];
}

function boundsOf(pins: readonly MapPin[]): LngLatBoundsLike {
  const latitudes = pins.map(({ point }) => point.latitude);
  const longitudes = pins.map(({ point }) => point.longitude);
  return [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
}
