import {
  createUnitRequestSchema,
  type UnitResponse,
  updateUnitRequestSchema,
} from "@asc/contracts";
import { EQUIPMENT_TYPES, type EquipmentType, maintenanceRulesOf } from "@asc/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { EquipmentLabel } from "@/components/equipment-label";
import { SiteLocationCard } from "@/components/map/site-location-card";
import { UnitPosition } from "@/components/map/unit-position";
import { OriginRefs } from "@/components/origin-refs";
import { SiteAccess } from "@/components/site-access";
import { SiteTechnician } from "@/components/site-technician";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VisitDateForm } from "@/components/visit-date-form";
import { createUnit, getSite, listCustomers, listUnits, updateUnit } from "@/lib/api-client";
import { useSession } from "@/lib/auth";
import { SELECT_CLASS_NAME } from "@/lib/customer-type";
import { formatDate, todayIso } from "@/lib/dates";
import { EQUIPMENT_EXAMPLES, EQUIPMENT_TYPE_LABELS } from "@/lib/equipment-labels";

/**
 * Fiche d'un immeuble et de ses appareils (spec 002).
 *
 * Les dates du formulaire passent par `createUnitRequestSchema` : la même
 * règle valide ici et sur le serveur, et une saisie douteuse est signalée
 * avant l'aller-retour réseau.
 */
export function SiteDetailPage(): React.JSX.Element {
  const session = useSession();
  const token = session?.accessToken ?? "";
  const { siteId } = useParams({ from: "/authenticated/sites/$siteId" });
  const queryClient = useQueryClient();

  const [adding, setAdding] = useState(false);
  const [newType, setNewType] = useState<EquipmentType>("elevator");
  const [formError, setFormError] = useState<string | null>(null);

  const site = useQuery({
    queryKey: ["sites", siteId],
    queryFn: () => getSite(token, siteId),
    enabled: token !== "",
  });

  const units = useQuery({
    queryKey: ["units", siteId],
    queryFn: () => listUnits(token, siteId),
    enabled: token !== "",
  });

  /** Sert à afficher le nom du client plutôt que son identifiant (spec 003). */
  const customers = useQuery({
    queryKey: ["customers"],
    queryFn: () => listCustomers(token),
    enabled: token !== "",
  });

  const customerId = site.data?.customerId ?? null;
  const customer =
    customerId === null
      ? undefined
      : customers.data?.items.find((candidate) => candidate.id === customerId);

  const addMutation = useMutation({
    mutationFn: (form: FormData) => {
      const commissionedOn = String(form.get("commissionedOn") ?? "");
      const lastVisitOn = String(form.get("lastVisitBeforeTakeoverOn") ?? "");
      return createUnit(
        token,
        createUnitRequestSchema.parse({
          siteId,
          equipmentType: form.get("equipmentType"),
          reference: form.get("reference"),
          commissionedOn: commissionedOn === "" ? null : commissionedOn,
          lastVisitBeforeTakeoverOn: lastVisitOn === "" ? null : lastVisitOn,
        }),
      );
    },
    onSuccess: async () => {
      setAdding(false);
      await queryClient.invalidateQueries({ queryKey: ["units", siteId] });
    },
    onError: (cause: unknown) => {
      setFormError(cause instanceof Error ? cause.message : "Ajout impossible");
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    addMutation.mutate(new FormData(event.currentTarget));
  }

  if (site.error !== null) {
    return (
      <section className="space-y-4">
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {site.error.message}
        </p>
        <Link to="/parc" className="text-sm underline">
          Retour au parc
        </Link>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <Link to="/parc" className="text-sm text-[var(--color-muted-foreground)] hover:underline">
          ← Parc
        </Link>
        <h1 data-testid="site-name">{site.data?.name ?? "Chargement…"}</h1>
        {site.data !== undefined && (
          <p data-testid="site-address" className="text-sm text-[var(--color-muted-foreground)]">
            {site.data.addressLine} — {site.data.postalCode} {site.data.city}
          </p>
        )}
        {site.data !== undefined && (
          <p data-testid="site-customer" className="text-sm text-[var(--color-muted-foreground)]">
            {customer === undefined ? (
              "Aucun client rattaché"
            ) : (
              <>
                Client :{" "}
                <Link
                  to="/clients/$customerId"
                  params={{ customerId: customer.id }}
                  className="hover:underline"
                >
                  {customer.name}
                </Link>
              </>
            )}
          </p>
        )}
        {site.data !== undefined && <OriginRefs refs={site.data.originRefs} />}
      </div>

      {site.data !== undefined && <SiteAccess site={site.data} token={token} />}
      {site.data !== undefined && <SiteTechnician site={site.data} token={token} />}
      {site.data !== undefined && <SiteLocationCard site={site.data} token={token} />}

      <div className="flex items-center justify-between gap-4">
        <h2>Appareils</h2>
        <Button
          type="button"
          variant={adding ? "outline" : "default"}
          onClick={() => {
            setFormError(null);
            setNewType("elevator");
            setAdding((open) => !open);
          }}
        >
          {adding ? "Annuler" : "Ajouter un appareil"}
        </Button>
      </div>

      {adding && (
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Nouvel appareil</CardTitle>
            <CardDescription>Le repère distingue les appareils d'un immeuble.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="equipmentType">Type</Label>
                <select
                  id="equipmentType"
                  name="equipmentType"
                  className={SELECT_CLASS_NAME}
                  value={newType}
                  onChange={(event) =>
                    setNewType(
                      EQUIPMENT_TYPES.find((type) => type === event.target.value) ?? "elevator",
                    )
                  }
                >
                  {EQUIPMENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {EQUIPMENT_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="reference">Repère</Label>
                <Input
                  id="reference"
                  name="reference"
                  placeholder={EQUIPMENT_EXAMPLES[newType].reference}
                  required
                  autoFocus
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="commissionedOn">Mise en service</Label>
                <Input id="commissionedOn" name="commissionedOn" type="date" />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="lastVisitBeforeTakeoverOn">Dernière visite avant reprise</Label>
                <Input
                  id="lastVisitBeforeTakeoverOn"
                  name="lastVisitBeforeTakeoverOn"
                  type="date"
                  max={todayIso()}
                  aria-describedby="last-visit-help"
                />
                <p id="last-visit-help" className="text-sm text-[var(--color-muted-foreground)]">
                  À laisser vide si l'appareil est neuf ou si la date est inconnue.
                </p>
              </div>
              {formError !== null && (
                <p role="alert" className="text-sm text-[var(--color-destructive)] sm:col-span-2">
                  {formError}
                </p>
              )}
              <div className="sm:col-span-2">
                <Button type="submit" disabled={addMutation.isPending}>
                  {addMutation.isPending ? "Ajout…" : "Ajouter l'appareil"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {units.isPending && (
        <p className="text-sm text-[var(--color-muted-foreground)]">Chargement…</p>
      )}

      {units.error !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {units.error.message}
        </p>
      )}

      {units.data !== undefined &&
        (units.data.items.length === 0 ? (
          <p data-testid="units-empty" className="text-sm text-[var(--color-muted-foreground)]">
            Aucun appareil dans cet immeuble.
          </p>
        ) : (
          <ul data-testid="units-list" className="grid gap-3 sm:grid-cols-2">
            {units.data.items.map((unit) => (
              <li key={unit.id}>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-xl">{unit.reference}</CardTitle>
                    <CardDescription>
                      <EquipmentLabel type={unit.equipmentType} />
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="text-sm text-[var(--color-muted-foreground)]">
                    <p>
                      Mise en service :{" "}
                      {unit.commissionedOn === null ? "inconnue" : formatDate(unit.commissionedOn)}
                    </p>
                    {maintenanceRulesOf(unit.equipmentType).inspection !== null && (
                      <p>
                        Dernier quinquennal :{" "}
                        {unit.lastStatutoryInspectionOn === null
                          ? "inconnu"
                          : formatDate(unit.lastStatutoryInspectionOn)}
                      </p>
                    )}
                    <TakeoverVisit unit={unit} token={token} />
                    {maintenanceRulesOf(unit.equipmentType).canHaveOwnPosition && (
                      <UnitPosition unit={unit} token={token} />
                    )}
                    <OriginRefs refs={unit.originRefs} />
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}

/** Dernière visite faite avant l'arrivée dans le logiciel (spec 014, R2). */
function TakeoverVisit({ unit, token }: { unit: UnitResponse; token: string }): React.JSX.Element {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const known = unit.lastVisitBeforeTakeoverOn;

  const mutation = useMutation({
    mutationFn: (day: string) =>
      updateUnit(
        token,
        unit.id,
        updateUnitRequestSchema.parse({ lastVisitBeforeTakeoverOn: day === "" ? null : day }),
      ),
    onSuccess: async () => {
      setEditing(false);
      // L'échéance et les visites à venir repartent de cette date.
      await Promise.all(
        ["units", "work-orders", "compliance", "planning", "contracts"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });

  return (
    <div>
      <p>
        Dernière visite avant reprise : {known === null ? "inconnue" : formatDate(known)}{" "}
        {!editing && (
          <button
            type="button"
            className="underline"
            aria-label={`${known === null ? "Renseigner" : "Modifier"} la dernière visite de ${unit.reference}`}
            onClick={() => {
              mutation.reset();
              setEditing(true);
            }}
          >
            {known === null ? "Renseigner" : "Modifier"}
          </button>
        )}
      </p>
      {editing && (
        <div className="mt-3">
          <VisitDateForm
            label="Date de la dernière visite"
            defaultValue={known ?? ""}
            submitLabel="Enregistrer"
            required={false}
            pending={mutation.isPending}
            onSubmit={(day) => mutation.mutate(day)}
            onCancel={() => setEditing(false)}
          />
        </div>
      )}
      {mutation.error !== null && (
        <p role="alert" className="mt-2 text-[var(--color-destructive)]">
          {mutation.error.message}
        </p>
      )}
    </div>
  );
}
