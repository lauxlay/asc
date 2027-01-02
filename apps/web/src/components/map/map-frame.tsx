import type { RefObject } from "react";
import type { BaseMapState } from "./use-base-map";

const MESSAGES: Readonly<Partial<Record<BaseMapState["status"], string>>> = {
  loading: "Chargement de la carte…",
  unavailable: "Carte indisponible sur ce poste ou sans réseau.",
  without_background: "Le fond de carte ne répond pas. Les repères restent justes.",
};

/** Cadre de la carte, et ce qu'on y dit quand elle manque. */
export function MapFrame({
  container,
  status,
  className,
}: {
  container: RefObject<HTMLDivElement | null>;
  status: BaseMapState["status"];
  className: string;
}): React.JSX.Element {
  const message = MESSAGES[status];
  return (
    <div
      className={`relative isolate overflow-hidden rounded-md border border-[var(--color-border)] bg-[var(--color-muted)] ${className}`}
    >
      {/* Pas `absolute` : la feuille de style de la bibliothèque impose `relative`. */}
      <div ref={container} className="h-full w-full" />
      {message !== undefined && (
        <p
          role="status"
          className="absolute top-3 left-3 rounded-md border border-[var(--color-border)] bg-white px-3 py-1.5 text-sm"
        >
          {message}
        </p>
      )}
    </div>
  );
}
