import type { ImportCancellationResponse, ImportRunResponse } from "@asc/contracts";
import type { ImportCounts, ImportKind } from "@asc/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cancelImport, fetchImportCancellation, fetchImportRuns } from "@/lib/api-client";
import { formatDateTime } from "@/lib/dates";

const KIND_LABELS: Readonly<Record<ImportKind, string>> = {
  customers: "Clients et contacts",
  parc: "Immeubles et appareils",
  contracts: "Contrats",
  team: "Équipe",
};

const CREATED_LABELS: readonly (readonly [
  Exclude<keyof ImportCounts, "kept" | "updated">,
  string,
])[] = [
  ["customers", "client(s)"],
  ["contacts", "contact(s)"],
  ["sites", "immeuble(s)"],
  ["units", "appareil(s)"],
  ["contracts", "contrat(s)"],
  ["visits", "visite(s)"],
  ["members", "personne(s)"],
  ["sectors", "secteur(s)"],
];

/** Journal des imports, et leur annulation (spec 017). */
export function ImportHistoryPanel({ token }: { token: string }): React.JSX.Element {
  const [openId, setOpenId] = useState<string | null>(null);
  const runs = useQuery({ queryKey: ["import-runs"], queryFn: () => fetchImportRuns(token) });

  if (runs.isPending) {
    return <p className="text-sm text-[var(--color-muted-foreground)]">Chargement…</p>;
  }
  if (runs.isError) {
    return (
      <p role="alert" className="text-sm text-[var(--color-destructive)]">
        {runs.error.message}
      </p>
    );
  }
  if (runs.data.items.length === 0) {
    return (
      <p className="text-sm text-[var(--color-muted-foreground)]">
        Aucun import pour l'instant. Les prochains apparaîtront ici.
      </p>
    );
  }
  return (
    <ul data-testid="import-runs" className="space-y-4">
      {runs.data.items.map((run) => (
        <li key={run.id}>
          <Card>
            <CardHeader>
              <CardTitle className="text-xl break-words">{titleOf(run)}</CardTitle>
              <CardDescription>
                {run.fileName !== null && `${KIND_LABELS[run.kind]} · `}
                {formatDateTime(run.importedAt)} · {run.importedByName}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm">{importedText(run.counts)}</p>
              {run.cancelledAt !== null ? (
                <p className="text-sm font-medium">
                  Annulé le {formatDateTime(run.cancelledAt)} par {run.cancelledByName}
                </p>
              ) : openId === run.id ? (
                <CancellationDetail token={token} run={run} onClose={() => setOpenId(null)} />
              ) : (
                <Button type="button" variant="outline" onClick={() => setOpenId(run.id)}>
                  Annuler cet import
                </Button>
              )}
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

/** Ce qui partirait, ou ce qui bloque ; rien ne se fait sans confirmation. */
function CancellationDetail({
  token,
  run,
  onClose,
}: {
  token: string;
  run: ImportRunResponse;
  onClose: () => void;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const preview = useQuery({
    queryKey: ["import-cancellation", run.id],
    queryFn: () => fetchImportCancellation(token, run.id),
    // Une réponse gardée en mémoire annoncerait un parc qui a pu changer.
    gcTime: 0,
    staleTime: 0,
  });
  const cancellation = useMutation({
    mutationFn: () => cancelImport(token, run.id),
    // Aucune liste en cache n'est encore juste. En cas de refus non plus : ce
    // qui bloque est apparu depuis l'aperçu.
    onSettled: () => queryClient.invalidateQueries(),
  });
  const error = cancellation.error ?? preview.error;

  return (
    <div
      data-testid="import-cancellation"
      className="space-y-4 border-t border-[var(--color-border)] pt-4"
    >
      {preview.isPending && (
        <p className="text-sm text-[var(--color-muted-foreground)]">Vérification…</p>
      )}
      {preview.data !== undefined && <CancellationSummary preview={preview.data} />}
      {error !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {preview.data?.canCancel === true && (
          <Button
            type="button"
            disabled={preview.isFetching || cancellation.isPending}
            onClick={() => cancellation.mutate()}
          >
            {cancellation.isPending ? "Annulation…" : "Confirmer l'annulation"}
          </Button>
        )}
        <Button type="button" variant="outline" disabled={cancellation.isPending} onClick={onClose}>
          {preview.data?.canCancel === true ? "Garder l'import" : "Fermer"}
        </Button>
      </div>
    </div>
  );
}

function CancellationSummary({
  preview: { canCancel, blockingRuns, blockers, blockerCount, counts },
}: {
  preview: ImportCancellationResponse;
}): React.JSX.Element {
  if (canCancel) {
    const removed = createdText(counts);
    return (
      <div className="space-y-1 text-sm">
        <p>
          {removed === ""
            ? "Aucune fiche à supprimer."
            : `Seront supprimés définitivement : ${removed}.`}
        </p>
        {counts.updated > 0 && (
          <p>
            {counts.updated} fiche(s) mise(s) à jour par l'import reprendront leur valeur d'avant.
          </p>
        )}
        {counts.kept > 0 && (
          <p>Vos choix sur {counts.kept} fiche(s) seront oubliés : ils vous seront redemandés.</p>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">Cet import ne peut pas être annulé : il a servi depuis.</p>
      <ul className="list-disc space-y-1 pl-5">
        {blockingRuns.map((run) => (
          <li key={run.id}>
            Annulez d'abord l'import « {titleOf(run)} » du {formatDateTime(run.importedAt)}
          </li>
        ))}
        {blockers.map((blocker) => (
          <li key={blocker}>{blocker}</li>
        ))}
      </ul>
      {blockerCount > blockers.length && (
        <p className="text-[var(--color-muted-foreground)]">
          … et {blockerCount - blockers.length} autre(s).
        </p>
      )}
    </div>
  );
}

const titleOf = (run: ImportRunResponse) => run.fileName ?? KIND_LABELS[run.kind];

/** « 5 immeuble(s), 7 appareil(s) », sans les natures absentes. */
function createdText(counts: ImportCounts): string {
  return CREATED_LABELS.filter(([key]) => counts[key] > 0)
    .map(([key, label]) => `${counts[key]} ${label}`)
    .join(", ");
}

function importedText(counts: ImportCounts): string {
  const created = createdText(counts);
  return [
    ...(created === "" ? [] : [`Créés : ${created}`]),
    ...(counts.updated === 0 ? [] : [`${counts.updated} fiche(s) mise(s) à jour`]),
    ...(counts.kept === 0 ? [] : [`votre valeur gardée sur ${counts.kept} fiche(s)`]),
  ].join(" · ");
}
