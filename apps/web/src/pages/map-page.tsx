import type { MapSiteResponse } from "@asc/contracts";
import {
  EQUIPMENT_TYPES,
  type EquipmentType,
  LOCATION_STATUSES,
  type LocationStatus,
  MAP_STATUSES,
  type MapStatus,
  mapPinsOf,
  worstMapStatus,
} from "@asc/domain";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { EquipmentLabel } from "@/components/equipment-label";
import { ParcMap } from "@/components/map/parc-map";
import { LOCATION_REFRESH_MS } from "@/components/map/use-location";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { getMap } from "@/lib/api-client";
import { useSession } from "@/lib/auth";
import { SELECT_CLASS_NAME } from "@/lib/customer-type";
import { formatDate } from "@/lib/dates";
import { EQUIPMENT_TYPE_PLURAL_LABELS } from "@/lib/equipment-labels";
import {
  LOCATION_STATUS_LABELS,
  MAP_STATUS_LABELS,
  MAP_STATUS_PIN_CLASS,
  unitCountLabel,
} from "@/lib/map-labels";

/** Filtres, gardés dans l'adresse : une carte se partage par lien et survit au rechargement. */
export interface MapSearch {
  readonly type?: EquipmentType | undefined;
  readonly echeance?: MapStatus | undefined;
  readonly client?: string | undefined;
  readonly position?: LocationStatus | undefined;
  /** Immeubles choisis, séparés par des virgules. */
  readonly immeuble?: string | undefined;
}

export function readMapSearch(search: Record<string, unknown>): MapSearch {
  const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);
  return {
    type: EQUIPMENT_TYPES.find((type) => type === search.type),
    echeance: MAP_STATUSES.find((status) => status === search.echeance),
    client: text(search.client),
    position: LOCATION_STATUSES.find((status) => status === search.position),
    immeuble: text(search.immeuble),
  };
}

const TO_FIX = ["not_found", "to_check", "pending"] as const satisfies readonly LocationStatus[];

const STATUS_TEXT_CLASS: Readonly<Record<MapStatus, string>> = {
  overdue: "font-medium text-[var(--color-destructive)]",
  due_soon: "font-medium",
  unknown: "text-[var(--color-muted-foreground)] italic",
  ok: "text-[var(--color-muted-foreground)]",
};

/** Carte du parc (spec 019, R5), et la même chose en liste. */
export function MapPage({ search }: { search: MapSearch }): React.JSX.Element {
  const session = useSession();
  const token = session?.accessToken ?? "";
  const navigate = useNavigate({ from: "/carte" });
  const { type, echeance, client, position, immeuble } = search;

  const { data, isPending, error } = useQuery({
    queryKey: ["map"],
    queryFn: () => getMap(token),
    enabled: token !== "",
    // Un immeuble créé ou une visite close ailleurs doivent y être.
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.isAddressServiceAvailable === true &&
      state.data.sites.some(({ location }) => location.status === "pending")
        ? LOCATION_REFRESH_MS
        : false,
  });

  /** Un filtre de plus ou de moins n'ajoute pas une page à l'historique. */
  const change = useCallback(
    (next: Partial<MapSearch>) => {
      void navigate({
        search: (current) => ({ ...current, ...next }),
        replace: true,
        resetScroll: false,
      });
    },
    [navigate],
  );

  const sites = useMemo(
    () => filterSites(data?.sites ?? [], { type, echeance, client, position }),
    [data, type, echeance, client, position],
  );
  const pins = useMemo(() => mapPinsOf(sites), [sites]);
  const siteById = useMemo(() => new Map(data?.sites.map((site) => [site.id, site]) ?? []), [data]);
  const nameOf = useCallback(
    (siteId: string) => siteById.get(siteId)?.name ?? "Immeuble inconnu",
    [siteById],
  );
  const chosenIds = useMemo(() => immeuble?.split(",") ?? [], [immeuble]);
  const choose = useCallback(
    (siteIds: readonly string[]) => change({ immeuble: siteIds.join(",") }),
    [change],
  );
  const chosen = sites.filter((site) => chosenIds.includes(site.id));

  const customers = useMemo(() => customersOf(data?.sites ?? []), [data]);
  const locationCounts = useMemo(
    () =>
      TO_FIX.map((status) => ({
        status,
        count: (data?.sites ?? []).filter(({ location }) => location.status === status).length,
      })).filter(({ count }) => count > 0),
    [data],
  );
  const shownUnits = sites.reduce((count, site) => count + site.units.length, 0);

  return (
    <section className="space-y-6">
      <div>
        <h1>Carte</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]" data-testid="map-summary">
          {data === undefined
            ? "Où sont vos appareils, et lesquels sont en retard."
            : `${unitCountLabel(shownUnits)} dans ${sites.length} immeuble${sites.length > 1 ? "s" : ""}, situation au ${formatDate(data.evaluatedOn)}.`}
        </p>
      </div>

      {error !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error.message}
        </p>
      )}

      <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <FilterGroup
          legend="Équipement"
          options={EQUIPMENT_TYPES.map((value) => [value, EQUIPMENT_TYPE_PLURAL_LABELS[value]])}
          value={type}
          onChange={(next) => change({ type: next })}
        />
        <FilterGroup
          legend="Échéance"
          options={MAP_STATUSES.map((value) => [value, MAP_STATUS_LABELS[value]])}
          value={echeance}
          onChange={(next) => change({ echeance: next })}
        />
        {customers.length > 0 && (
          <div className="w-full space-y-1.5 sm:w-64">
            <Label htmlFor="map-customer" className="block leading-normal">
              Client
            </Label>
            <select
              id="map-customer"
              className={SELECT_CLASS_NAME}
              value={client ?? ""}
              onChange={(event) =>
                change({ client: event.target.value === "" ? undefined : event.target.value })
              }
            >
              <option value="">Tous les clients</option>
              {customers.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {(locationCounts.length > 0 || position !== undefined) && (
        <Card data-testid="locations-to-fix">
          <CardContent className="flex flex-wrap items-center gap-2 pt-6 text-sm">
            <span className="mr-2">Positions à régler :</span>
            {locationCounts.map(({ status, count }) => (
              <Button
                key={status}
                type="button"
                size="sm"
                variant={position === status ? "selected" : "outline"}
                aria-pressed={position === status}
                onClick={() => change({ position: position === status ? undefined : status })}
              >
                {LOCATION_STATUS_LABELS[status]} ({count})
              </Button>
            ))}
            {position !== undefined && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => change({ position: undefined })}
              >
                Tout montrer
              </Button>
            )}
            {data?.isAddressServiceAvailable === false && (
              <span className="w-full">
                Le service d'adresses ne répond pas. Les immeubles en attente seront cherchés plus
                tard.
              </span>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-2">
          <ParcMap pins={pins} nameOf={nameOf} chosenSiteIds={chosenIds} onChoose={choose} />
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Légende">
            {MAP_STATUSES.map((status) => (
              <li key={status} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`size-4 rounded-full border-2 ${MAP_STATUS_PIN_CLASS[status]}`}
                />
                {MAP_STATUS_LABELS[status]}
              </li>
            ))}
            <li className="text-[var(--color-muted-foreground)]">
              Le nombre est celui des appareils. « ? » : position à vérifier.
            </li>
          </ul>
        </div>
        <div data-testid="map-selection" aria-live="polite" className="space-y-3">
          {chosen.length === 0 ? (
            <p className="text-sm text-[var(--color-muted-foreground)]">
              Choisissez un repère pour voir ses appareils.
            </p>
          ) : (
            chosen.map((site) => <ChosenSite key={site.id} site={site} />)
          )}
        </div>
      </div>

      <h2>Les mêmes immeubles en liste</h2>
      {isPending && <p className="text-sm text-[var(--color-muted-foreground)]">Chargement…</p>}
      {data !== undefined &&
        (sites.length === 0 ? (
          <p data-testid="map-empty" className="text-sm text-[var(--color-muted-foreground)]">
            {data.sites.length === 0
              ? "Aucun immeuble dans le parc."
              : "Aucun immeuble avec ces filtres."}
          </p>
        ) : (
          <SiteTable sites={sites} onShow={(siteId) => choose([siteId])} />
        ))}
    </section>
  );
}

function FilterGroup<Value extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: readonly (readonly [Value, string])[];
  value: Value | undefined;
  onChange: (value: Value | undefined) => void;
}): React.JSX.Element {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {[[undefined, "Tout"] as const, ...options].map(([key, label]) => (
          <Button
            key={key ?? "all"}
            type="button"
            size="sm"
            variant={value === key ? "selected" : "outline"}
            aria-pressed={value === key}
            onClick={() => onChange(key)}
          >
            {label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

function ChosenSite({ site }: { site: MapSiteResponse }): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">
          <Link
            to="/sites/$siteId"
            params={{ siteId: site.id }}
            className="underline underline-offset-4"
          >
            {site.name}
          </Link>
        </CardTitle>
        <p className="text-sm text-[var(--color-muted-foreground)]">
          {site.addressLine}, {site.postalCode} {site.city}
          {site.customerName !== null && (
            <>
              <br />
              {site.customerName}
            </>
          )}
        </p>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {site.location.status === "to_check" && (
          <p>Position à vérifier : ouvrez la fiche pour la confirmer.</p>
        )}
        {site.units.length === 0 ? (
          <p>Aucun appareil.</p>
        ) : (
          <ul className="divide-y divide-[var(--color-border)]">
            {site.units.map((unit) => (
              <li key={unit.id} className="py-2 first:pt-0 last:pb-0">
                <span className="font-medium">{unit.reference}</span>{" "}
                <span className="text-[var(--color-muted-foreground)]">
                  <EquipmentLabel type={unit.equipmentType} />
                </span>
                <br />
                <span className={STATUS_TEXT_CLASS[unit.status]}>
                  {MAP_STATUS_LABELS[unit.status]}
                </span>
                {unit.visitDueOn !== null &&
                  `, visite à faire avant le ${formatDate(unit.visitDueOn)}`}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function SiteTable({
  sites,
  onShow,
}: {
  sites: readonly MapSiteResponse[];
  onShow: (siteId: string) => void;
}): React.JSX.Element {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[56rem] text-sm">
        <thead className="text-left text-[var(--color-muted-foreground)]">
          <tr>
            <th className="py-2.5 pr-4 font-medium">Immeuble</th>
            <th className="py-2.5 pr-4 font-medium">Adresse</th>
            <th className="py-2.5 pr-4 font-medium">Client</th>
            <th className="py-2.5 pr-4 font-medium">Appareils</th>
            <th className="py-2.5 pr-4 font-medium">Échéance</th>
            <th className="py-2.5 font-medium">Position</th>
          </tr>
        </thead>
        <tbody data-testid="map-rows">
          {sites.map((site) => {
            const status = worstMapStatus(site.units.map((unit) => unit.status));
            return (
              <tr key={site.id} className="border-t border-[var(--color-border)]">
                <td className="py-2.5 pr-4">
                  <Link
                    to="/sites/$siteId"
                    params={{ siteId: site.id }}
                    className="hover:underline"
                  >
                    {site.name}
                  </Link>
                </td>
                <td className="py-2.5 pr-4 text-[var(--color-muted-foreground)]">
                  {site.addressLine}, {site.postalCode} {site.city}
                </td>
                <td className="py-2.5 pr-4">{site.customerName ?? "Aucun"}</td>
                <td className="py-2.5 pr-4">{site.units.length}</td>
                <td className={`py-2.5 pr-4 ${status === null ? "" : STATUS_TEXT_CLASS[status]}`}>
                  {status === null ? "Sans objet" : MAP_STATUS_LABELS[status]}
                </td>
                <td className="py-2.5">
                  {LOCATION_STATUS_LABELS[site.location.status]}
                  {site.location.point !== null && (
                    <>
                      {" · "}
                      <button
                        type="button"
                        className="underline"
                        aria-label={`Montrer ${site.name} sur la carte`}
                        onClick={() => {
                          onShow(site.id);
                          window.scrollTo({ top: 0 });
                        }}
                      >
                        Montrer
                      </button>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Un filtre d'appareil ne garde que les appareils concernés : le repère et les
 * nombres parlent alors d'eux seuls. Le plus urgent vient en premier.
 */
function filterSites(
  sites: readonly MapSiteResponse[],
  { type, echeance, client, position }: MapSearch,
): readonly MapSiteResponse[] {
  const isUnitFiltered = type !== undefined || echeance !== undefined;
  const rankOf = ({ units }: MapSiteResponse) => {
    const status = worstMapStatus(units.map((unit) => unit.status));
    return status === null ? MAP_STATUSES.length : MAP_STATUSES.indexOf(status);
  };
  return sites
    .filter(
      (site) =>
        (client === undefined || site.customerId === client) &&
        (position === undefined || site.location.status === position),
    )
    .map((site) => ({
      ...site,
      units: site.units.filter(
        (unit) =>
          (type === undefined || unit.equipmentType === type) &&
          (echeance === undefined || unit.status === echeance),
      ),
    }))
    .filter((site) => !isUnitFiltered || site.units.length > 0)
    .sort((a, b) => rankOf(a) - rankOf(b) || a.name.localeCompare(b.name, "fr"));
}

function customersOf(sites: readonly MapSiteResponse[]): readonly (readonly [string, string])[] {
  const names = new Map<string, string>();
  for (const { customerId, customerName } of sites) {
    if (customerId !== null && customerName !== null) {
      names.set(customerId, customerName);
    }
  }
  return [...names].sort(([, a], [, b]) => a.localeCompare(b, "fr"));
}
