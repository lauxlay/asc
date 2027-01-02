import type { UnitResponse } from "@asc/contracts";
import { useState } from "react";
import { PositionEditor } from "./position-editor";
import { useChangeLocation, useSiteLocation } from "./use-location";

/** Position propre d'un portail, dont l'entrée est parfois dans une autre rue (spec 019, R4). */
export function UnitPosition({
  unit,
  token,
}: {
  unit: UnitResponse;
  token: string;
}): React.JSX.Element | null {
  const [editing, setEditing] = useState(false);
  const location = useSiteLocation(token, unit.siteId);
  const change = useChangeLocation(token, unit.siteId, { kind: "units", id: unit.id }, () =>
    setEditing(false),
  );
  if (location.data === undefined) {
    return null;
  }
  const own = location.data.ownUnitPoints.find(({ unitId }) => unitId === unit.id)?.point ?? null;

  return (
    <div>
      <p>
        Position : {own === null ? "celle de l'immeuble" : "la sienne"}{" "}
        {!editing && (
          <>
            <button
              type="button"
              className="underline"
              aria-label={`Placer ${unit.reference} sur la carte`}
              onClick={() => {
                change.reset();
                setEditing(true);
              }}
            >
              {own === null ? "Placer à part" : "Déplacer"}
            </button>
            {own !== null && (
              <>
                {" · "}
                <button
                  type="button"
                  className="underline"
                  aria-label={`Ramener ${unit.reference} à la position de l'immeuble`}
                  disabled={change.isPending}
                  onClick={() => change.mutate(null)}
                >
                  Ramener à l'immeuble
                </button>
              </>
            )}
          </>
        )}
      </p>
      {editing && (
        <div className="mt-3 text-[var(--color-foreground)]">
          <PositionEditor
            initial={own ?? location.data.location.point}
            near={null}
            pending={change.isPending}
            onSave={(point) => change.mutate(point)}
            onCancel={() => setEditing(false)}
          />
        </div>
      )}
      {change.error !== null && (
        <p role="alert" className="mt-2 text-[var(--color-destructive)]">
          {change.error.message}
        </p>
      )}
    </div>
  );
}
