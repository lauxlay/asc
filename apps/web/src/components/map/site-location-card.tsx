import type { SiteResponse } from "@asc/contracts";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getMap } from "@/lib/api-client";
import { LOCATION_STATUS_LABELS } from "@/lib/map-labels";
import { PositionEditor } from "./position-editor";
import { useChangeLocation, useSiteLocation } from "./use-location";

/** Où est l'immeuble, et si l'on peut s'y fier (spec 019, R1 et R3). */
export function SiteLocationCard({
  site,
  token,
}: {
  site: SiteResponse;
  token: string;
}): React.JSX.Element | null {
  const [editing, setEditing] = useState(false);
  const location = useSiteLocation(token, site.id);
  const change = useChangeLocation(token, site.id, { kind: "sites", id: site.id }, () =>
    setEditing(false),
  );
  // Sans position, la carte s'ouvre sur un immeuble déjà placé de la même commune.
  const parc = useQuery({
    queryKey: ["map"],
    queryFn: () => getMap(token),
    enabled: editing && location.data?.location.point === null,
  });

  if (location.data === undefined) {
    return location.error === null ? null : (
      <p role="alert" className="text-sm text-[var(--color-destructive)]">
        {location.error.message}
      </p>
    );
  }

  const { status, point, source, matchedAddress } = location.data.location;
  const neighbour = parc.data?.sites.find(
    (other) => other.postalCode === site.postalCode && other.location.point !== null,
  );
  const needsPlaceOnMap = point === null && parc.isLoading;

  return (
    <Card data-testid="site-location">
      <CardHeader className="flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle className="text-xl">
          Position : <span data-testid="location-status">{LOCATION_STATUS_LABELS[status]}</span>
        </CardTitle>
        {point !== null && !editing && (
          <Link
            to="/carte"
            search={{ immeuble: site.id }}
            className="text-sm underline underline-offset-4"
          >
            Voir sur la carte
          </Link>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {status === "pending" && (
          <p>
            {location.data.isAddressServiceAvailable
              ? "Recherche de l'adresse en cours…"
              : "Le service d'adresses ne répond pas. La recherche reprendra plus tard, ou placez l'immeuble vous-même."}
          </p>
        )}
        {status === "not_found" && (
          <p>Cette adresse n'a pas été trouvée. Corrigez-la, ou placez l'immeuble vous-même.</p>
        )}
        {status === "to_check" &&
          (source === "manual" ? (
            <p>L'adresse a changé depuis que l'immeuble a été placé à la main.</p>
          ) : (
            <p>
              Adresse comprise : <strong>{matchedAddress}</strong>. Vérifiez que c'est bien là.
            </p>
          ))}
        {status === "placed" && (
          <p>{source === "manual" ? "Placé à la main." : "Trouvé d'après l'adresse."}</p>
        )}

        {editing && !needsPlaceOnMap ? (
          <PositionEditor
            initial={point}
            near={neighbour?.location.point ?? null}
            pending={change.isPending}
            onSave={(next) => change.mutate(next)}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            {status === "to_check" && point !== null && (
              <Button
                type="button"
                size="sm"
                disabled={change.isPending}
                onClick={() => change.mutate(point)}
              >
                C'est le bon endroit
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                change.reset();
                setEditing(true);
              }}
            >
              {point === null ? "Placer à la main" : "Déplacer"}
            </Button>
            {source === "manual" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={change.isPending}
                onClick={() => change.mutate(null)}
              >
                Replacer d'après l'adresse
              </Button>
            )}
          </div>
        )}
        {change.error !== null && (
          <p role="alert" className="text-[var(--color-destructive)]">
            {change.error.message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
