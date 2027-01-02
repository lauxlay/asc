import type { SiteResponse } from "@asc/contracts";
import { canBeAssigned, sectorOf, technicianSuggester } from "@asc/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { listSectors, listUsers, updateSite } from "@/lib/api-client";
import { SELECT_CLASS_NAME } from "@/lib/customer-type";

/** Qui va d'habitude dans cet immeuble, ou qui le logiciel propose (spec 020, R4). */
export function SiteTechnician({
  site,
  token,
}: {
  site: SiteResponse;
  token: string;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const users = useQuery({
    queryKey: ["users"],
    queryFn: () => listUsers(token),
    enabled: token !== "",
  });
  const sectors = useQuery({
    queryKey: ["sectors"],
    queryFn: () => listSectors(token),
    enabled: token !== "",
  });

  const mutation = useMutation({
    mutationFn: (usualTechnicianId: string | null) =>
      updateSite(token, site.id, { usualTechnicianId }),
    onSuccess: async () => {
      setEditing(false);
      await Promise.all(
        ["sites", "planning"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
  const error = mutation.error ?? users.error ?? sectors.error;

  const team = users.data?.items ?? [];
  const usual = team.find(({ id }) => id === site.usualTechnicianId);
  const available = team.filter(canBeAssigned);
  const sector = sectorOf(site, sectors.data?.items ?? []);
  const suggestion = technicianSuggester(team, sectors.data?.items ?? [])(site);
  const suggestedName =
    suggestion?.reason === "sector"
      ? team.find(({ id }) => id === suggestion.technicianId)?.name
      : undefined;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const chosen = String(new FormData(event.currentTarget).get("technician") ?? "");
    mutation.mutate(chosen === "" ? null : chosen);
  }

  return (
    <Card data-testid="site-technician">
      <CardHeader className="flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle className="text-xl">Technicien habituel</CardTitle>
        {!editing && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              mutation.reset();
              setEditing(true);
            }}
          >
            {usual === undefined ? "Choisir un technicien" : "Changer de technicien"}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {users.isPending || sectors.isPending ? (
          <p className="text-[var(--color-muted-foreground)]">Chargement…</p>
        ) : editing ? (
          <form className="space-y-3" onSubmit={handleSubmit}>
            <div className="max-w-md space-y-2">
              <Label htmlFor="usual-technician">Technicien</Label>
              <select
                id="usual-technician"
                name="technician"
                className={SELECT_CLASS_NAME}
                defaultValue={
                  usual !== undefined && canBeAssigned(usual)
                    ? usual.id
                    : (suggestion?.technicianId ?? "")
                }
              >
                <option value="">Aucun</option>
                {available.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Enregistrement…" : "Enregistrer le technicien"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                Annuler
              </Button>
            </div>
          </form>
        ) : (
          <>
            {usual !== undefined && (
              <p>
                <span className="font-medium">{usual.name}</span>
                {!canBeAssigned(usual) &&
                  (usual.active
                    ? " n'intervient plus sur le terrain : choisissez quelqu'un d'autre."
                    : " est désactivé : choisissez quelqu'un d'autre.")}
              </p>
            )}
            {usual === undefined && suggestedName === undefined && <p>Non renseigné.</p>}
            {suggestedName !== undefined && (
              <p>
                Proposé : <span className="font-medium">{suggestedName}</span>, seul technicien du
                secteur {sector?.name}.
              </p>
            )}
            <p className="text-[var(--color-muted-foreground)]">
              {sector === null ? (
                <>
                  Le code postal {site.postalCode} n'a pas de secteur.{" "}
                  <Link to="/equipe" className="underline">
                    Gérer les secteurs
                  </Link>
                </>
              ) : (
                `Secteur : ${sector.name}`
              )}
            </p>
          </>
        )}
        {error !== null && (
          <p role="alert" className="text-[var(--color-destructive)]">
            {error.message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
