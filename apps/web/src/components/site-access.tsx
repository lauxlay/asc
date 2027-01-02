import { type SiteResponse, updateSiteRequestSchema } from "@asc/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { listContactsOfSite, updateSite } from "@/lib/api-client";

/** Comment entrer dans l'immeuble, et qui appeler sur place (spec 015, R7). */
export function SiteAccess({
  site,
  token,
}: {
  site: SiteResponse;
  token: string;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);

  const contacts = useQuery({
    queryKey: ["contacts", "site", site.id],
    queryFn: () => listContactsOfSite(token, site.id),
    enabled: token !== "",
  });

  const mutation = useMutation({
    mutationFn: (accessInfo: string) =>
      updateSite(token, site.id, updateSiteRequestSchema.parse({ accessInfo })),
    onSuccess: async () => {
      setEditing(false);
      await queryClient.invalidateQueries({ queryKey: ["sites"] });
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    mutation.mutate(String(new FormData(event.currentTarget).get("accessInfo") ?? ""));
  }

  return (
    <Card data-testid="site-access">
      <CardHeader className="flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle className="text-xl">Accès</CardTitle>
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
            {site.accessInfo === null ? "Renseigner l'accès" : "Modifier l'accès"}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {editing ? (
          <form className="space-y-3" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <Label htmlFor="access-info">Codes, clés, consignes d'arrivée</Label>
              <textarea
                id="access-info"
                name="accessInfo"
                rows={3}
                defaultValue={site.accessInfo ?? ""}
                className="w-full rounded-md border border-[var(--color-input)] bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--color-ring)]"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Enregistrement…" : "Enregistrer"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                Annuler
              </Button>
            </div>
          </form>
        ) : (
          <p className="whitespace-pre-line">{site.accessInfo ?? "Aucun code ni consigne."}</p>
        )}
        {mutation.error !== null && (
          <p role="alert" className="text-[var(--color-destructive)]">
            {mutation.error.message}
          </p>
        )}
        {contacts.data !== undefined && contacts.data.items.length > 0 && (
          <ul className="space-y-1 border-t border-[var(--color-border)] pt-3">
            {contacts.data.items.map((contact) => (
              <li key={contact.id}>
                {contact.role} : {contact.name}
                {contact.phone !== null && (
                  <>
                    {" · "}
                    <a className="underline" href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>
                      {contact.phone}
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
