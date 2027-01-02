import { formatCoordinates, type GeoPoint, parseCoordinates } from "@asc/domain";
import type { Marker } from "maplibre-gl";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MapFrame } from "./map-frame";
import { lngLatOf } from "./parc-map";
import { useBaseMap } from "./use-base-map";

/** À ce zoom, on lit les numéros de rue. */
const STREET_ZOOM = 17;
const TOWN_ZOOM = 13;

/**
 * Placer un immeuble ou un portail (spec 019, R3) : cliquer, déplacer le
 * repère, ou taper les coordonnées — ce dernier moyen suffit au clavier et sans
 * fond de carte.
 */
export function PositionEditor({
  initial,
  near,
  pending,
  onSave,
  onCancel,
}: {
  initial: GeoPoint | null;
  /** Où ouvrir la carte quand il n'y a pas encore de position. */
  near: GeoPoint | null;
  pending: boolean;
  onSave: (point: GeoPoint) => void;
  onCancel: () => void;
}): React.JSX.Element {
  const inputId = useId();
  const container = useRef<HTMLDivElement>(null);
  const { status, base } = useBaseMap(container);
  const marker = useRef<Marker | null>(null);
  const opening = useRef({ initial, near });
  const [text, setText] = useState(initial === null ? "" : formatCoordinates(initial));
  const point = parseCoordinates(text);
  const isUnreadable = text.trim() !== "" && point === null;

  useEffect(() => {
    if (base === null) {
      return;
    }
    const { map } = base;
    const { initial: start, near: town } = opening.current;
    const center = start ?? town;
    if (center !== null) {
      map.jumpTo({ center: lngLatOf(center), zoom: start === null ? TOWN_ZOOM : STREET_ZOOM });
    }
    map.getCanvas().style.cursor = "crosshair";
    map.on("click", ({ lngLat }) => {
      setText(formatCoordinates({ latitude: lngLat.lat, longitude: lngLat.lng }));
    });
  }, [base]);

  useEffect(() => {
    const typed = parseCoordinates(text);
    if (base === null) {
      return;
    }
    if (typed === null) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (marker.current === null) {
      const created = new base.library.Marker({ draggable: true, color: "#ff9505" });
      created.on("dragend", () => {
        const { lat, lng } = created.getLngLat();
        setText(formatCoordinates({ latitude: lat, longitude: lng }));
      });
      marker.current = created.setLngLat(lngLatOf(typed)).addTo(base.map);
    } else {
      marker.current.setLngLat(lngLatOf(typed));
    }
    if (!base.map.getBounds().contains(lngLatOf(typed))) {
      base.map.jumpTo({ center: lngLatOf(typed), zoom: STREET_ZOOM });
    }
  }, [base, text]);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (point !== null) {
      onSave(point);
    }
  }

  return (
    <form className="space-y-3" onSubmit={handleSubmit}>
      <p className="text-sm">Cliquez sur la carte à l'entrée, ou déplacez le repère.</p>
      <MapFrame container={container} status={status} className="h-80" />
      <div className="space-y-2">
        <Label htmlFor={inputId}>Latitude, longitude</Label>
        <Input
          id={inputId}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="45.76781, 4.83600"
          autoComplete="off"
          aria-invalid={isUnreadable}
          aria-describedby={`${inputId}-help`}
          className="max-w-xs"
        />
        <p
          id={`${inputId}-help`}
          className="text-sm text-[var(--color-muted-foreground)]"
          aria-live="polite"
        >
          {isUnreadable
            ? "Écrivez deux nombres, comme 45.76781, 4.83600."
            : "Vous pouvez y coller des coordonnées copiées d'une autre carte."}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={point === null || pending}>
          {pending ? "Enregistrement…" : "Enregistrer la position"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
