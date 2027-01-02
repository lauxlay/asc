import type { MapLibreMap } from "maplibre-gl";
import { type RefObject, useEffect, useState } from "react";

/** Fond de carte de l'IGN (ADR-004). Le gris laisse les repères ressortir. */
const STYLE_URL = "https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/gris.json";
const ATTRIBUTION = '<a href="https://www.ign.fr/" target="_blank" rel="noopener">© IGN</a>';

/** La France entière, tant qu'on n'a rien à montrer. */
const FRANCE = { center: [2.5, 46.6], zoom: 4.8 } as const;

export type MapLibrary = typeof import("maplibre-gl");

export interface BaseMap {
  readonly map: MapLibreMap;
  readonly library: MapLibrary;
}

export type BaseMapState =
  | { readonly status: "loading" | "unavailable"; readonly base: null }
  | { readonly status: "ready" | "without_background"; readonly base: BaseMap };

/**
 * Charge la bibliothèque de carte à la demande et l'attache à `container`.
 *
 * Les repères ne dépendent pas du fond : si l'IGN ne répond pas, ils restent
 * affichés sur une page blanche, et l'écran le dit.
 */
export function useBaseMap(container: RefObject<HTMLDivElement | null>): BaseMapState {
  const [state, setState] = useState<BaseMapState>({ status: "loading", base: null });

  useEffect(() => {
    let map: MapLibreMap | undefined;
    let isGone = false;

    async function start(element: HTMLDivElement): Promise<void> {
      const { library } = await import("./maplibre");
      if (isGone) {
        return;
      }
      const created = new library.Map({
        container: element,
        center: [...FRANCE.center],
        zoom: FRANCE.zoom,
        style: { version: 8, sources: {}, layers: [] },
        attributionControl: false,
        // Une carte de tournée se lit le nord en haut, à plat.
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        locale: {
          "NavigationControl.ZoomIn": "Zoomer",
          "NavigationControl.ZoomOut": "Dézoomer",
          "Map.Title": "Carte",
          "AttributionControl.ToggleAttribution": "Afficher la source de la carte",
        },
      });
      map = created;
      created.touchZoomRotate.disableRotation();
      created.addControl(new library.NavigationControl({ showCompass: false }), "top-right");
      created.addControl(new library.AttributionControl({ customAttribution: ATTRIBUTION }));
      const base: BaseMap = { map: created, library };
      setState({ status: "ready", base });

      const response = await fetch(STYLE_URL).catch(() => null);
      if (isGone) {
        return;
      }
      if (response?.ok !== true) {
        setState({ status: "without_background", base });
        return;
      }
      created.setStyle(await response.json());
    }

    if (container.current !== null) {
      // Bibliothèque absente (hors ligne) ou affichage 3D refusé par le poste.
      start(container.current).catch(() => {
        if (!isGone) {
          setState({ status: "unavailable", base: null });
        }
      });
    }
    return () => {
      isGone = true;
      map?.remove();
    };
  }, [container]);

  return state;
}
