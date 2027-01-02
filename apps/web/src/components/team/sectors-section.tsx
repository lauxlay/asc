import type { SectorResponse, UserResponse } from "@asc/contracts";
import { createSectorRequestSchema } from "@asc/contracts";
import { postalCodesWithoutSector } from "@asc/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createSector, deleteSector, listSites, updateSector } from "@/lib/api-client";

const MUTED = "text-sm text-[var(--color-muted-foreground)]";

/** Codes postaux proposés d'un coup : au-delà, les saisir va plus vite. */
const MAX_PROPOSED = 12;

/** `new` : secteur en cours d'ajout. */
type Editing = { readonly id: string | "new" } | null;

/** Secteurs : un nom et des codes postaux (spec 020, R3). */
export function SectorsSection({
  token,
  sectors,
  team,
}: {
  token: string;
  sectors: readonly SectorResponse[];
  team: readonly UserResponse[];
}): React.JSX.Element {
  const [editing, setEditing] = useState<Editing>(null);
  const sites = useQuery({
    queryKey: ["sites", ""],
    queryFn: () => listSites(token),
    enabled: token !== "",
  });
  const withoutSector = postalCodesWithoutSector(sites.data?.items ?? [], sectors);
  const siteCount = withoutSector.reduce((total, entry) => total + entry.siteCount, 0);
  const close = () => setEditing(null);

  return (
    <section data-testid="sectors" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2>Secteurs</h2>
          <p className={MUTED}>
            Un immeuble est dans le secteur de son code postal. Seul sur un secteur, un technicien
            est proposé pour ses immeubles.
          </p>
        </div>
        {editing?.id !== "new" && (
          <Button variant="outline" onClick={() => setEditing({ id: "new" })}>
            Ajouter un secteur
          </Button>
        )}
      </div>

      {withoutSector.length > 0 && (
        <p data-testid="postal-codes-without-sector" className="text-sm">
          {siteCount} immeuble{siteCount > 1 ? "s" : ""} sans secteur :{" "}
          {withoutSector
            .slice(0, MAX_PROPOSED)
            .map(({ postalCode, city }) => `${postalCode} ${city}`)
            .join(", ")}
          {withoutSector.length > MAX_PROPOSED &&
            `… et ${withoutSector.length - MAX_PROPOSED} codes`}
        </p>
      )}
      {editing?.id === "new" && (
        <SectorForm token={token} sector={null} proposed={withoutSector} onClose={close} />
      )}
      {sectors.length === 0 && editing === null && <p className={MUTED}>Aucun secteur.</p>}
      <ul className="divide-y divide-[var(--color-border)] border-y border-[var(--color-border)] empty:hidden">
        {sectors.map((sector) => (
          <li key={sector.id} className="py-3">
            {editing?.id === sector.id ? (
              <SectorForm token={token} sector={sector} proposed={withoutSector} onClose={close} />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-medium">{sector.name}</h3>
                  <p className="text-sm">
                    {sector.postalCodes.join(", ") || "Aucun code postal : rien n'est proposé."}
                  </p>
                  <p className={MUTED}>{namesIn(sector, team) || "Personne sur ce secteur"}</p>
                </div>
                <Button
                  variant="outline"
                  aria-label={`Modifier le secteur ${sector.name}`}
                  onClick={() => setEditing({ id: sector.id })}
                >
                  Modifier
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const namesIn = ({ id }: SectorResponse, team: readonly UserResponse[]) =>
  team
    .filter(({ sectorIds }) => sectorIds.includes(id))
    .map(({ name }) => name)
    .join(", ");

function SectorForm({
  token,
  sector,
  proposed,
  onClose,
}: {
  token: string;
  sector: SectorResponse | null;
  proposed: ReturnType<typeof postalCodesWithoutSector>;
  onClose: () => void;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const [name, setName] = useState(sector?.name ?? "");
  const [postalCodes, setPostalCodes] = useState(sector?.postalCodes.join(", ") ?? "");
  const written = postalCodes.split(/[\s,;]+/).filter((code) => code !== "");

  const done = async () => {
    await Promise.all(
      ["sectors", "planning"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );
    onClose();
  };
  const save = useMutation({
    mutationFn: () => {
      const read = createSectorRequestSchema.safeParse({ name, postalCodes: written });
      if (!read.success) {
        throw new Error(read.error.issues[0]?.message ?? "Secteur invalide");
      }
      return sector === null
        ? createSector(token, read.data)
        : updateSector(token, sector.id, read.data);
    },
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteSector(token, id),
    onSuccess: done,
  });
  const error = save.error ?? remove.error;
  const pending = save.isPending || remove.isPending;
  const addable = proposed.filter(({ postalCode }) => !written.includes(postalCode));

  return (
    <form
      className="space-y-4"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        remove.reset();
        save.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="sector-name">Nom du secteur</Label>
          <Input
            id="sector-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            autoFocus
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sector-postal-codes">Codes postaux</Label>
          <Input
            id="sector-postal-codes"
            value={postalCodes}
            onChange={(event) => setPostalCodes(event.target.value)}
            placeholder="69003, 69006"
          />
        </div>
      </div>
      {addable.length > 0 && (
        <div className="space-y-2">
          <p className={MUTED}>Codes de votre parc encore sans secteur :</p>
          <div className="flex flex-wrap gap-2">
            {addable.slice(0, MAX_PROPOSED).map(({ postalCode, city }) => (
              <Button
                key={postalCode}
                type="button"
                variant="outline"
                onClick={() => setPostalCodes([...written, postalCode].join(", "))}
              >
                Ajouter {postalCode} {city}
              </Button>
            ))}
          </div>
        </div>
      )}
      {error !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          Enregistrer le secteur
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          Annuler
        </Button>
        {sector !== null && (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              save.reset();
              remove.mutate(sector.id);
            }}
          >
            Supprimer le secteur
          </Button>
        )}
      </div>
    </form>
  );
}
