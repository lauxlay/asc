import { MIN_PASSWORD_LENGTH, type SectorResponse, type UserResponse } from "@asc/contracts";
import { isoDate, qualificationStatusOf, USER_ROLES, workingDaysLabel } from "@asc/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { SectorsSection } from "@/components/team/sectors-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createUser, listSectors, listUsers, updateUser } from "@/lib/api-client";
import { useSession } from "@/lib/auth";
import { SELECT_CLASS_NAME } from "@/lib/customer-type";
import { todayIso } from "@/lib/dates";
import { memberStateLabel, qualificationText, ROLE_LABELS, roleOf } from "@/lib/team-labels";

/**
 * L'équipe et ses secteurs (specs 008, R1, et 020).
 *
 * Pas de suppression : une personne est référencée par des OT passés. On
 * désactive, et l'historique reste lisible.
 */
export function TeamPage(): React.JSX.Element {
  const session = useSession();
  const token = session?.accessToken ?? "";
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);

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

  const setActive = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      updateUser(token, id, { active }),
    onSuccess: () =>
      // Le planning gagne ou perd une ligne : sa copie en cache est périmée.
      Promise.all(
        ["users", "planning"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      ),
  });
  const error = setActive.error ?? users.error ?? sectors.error;
  const team = users.data?.items ?? [];

  return (
    <div className="space-y-10">
      <section className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1>Équipe</h1>
            <p className="text-sm text-[var(--color-muted-foreground)]">
              Qui intervient sur le terrain a sa ligne au planning.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/import">Importer l'équipe</Link>
            </Button>
            <Button variant={adding ? "outline" : "default"} onClick={() => setAdding(!adding)}>
              {adding ? "Annuler" : "Ajouter une personne"}
            </Button>
          </div>
        </header>

        {adding && <NewMemberForm token={token} onCreated={() => setAdding(false)} />}
        {error !== null && (
          <p role="alert" className="text-sm text-[var(--color-destructive)]">
            {error.message}
          </p>
        )}
        <QualificationAlerts team={team} />
        {users.isPending ? (
          <p className="text-sm text-[var(--color-muted-foreground)]">Chargement…</p>
        ) : (
          <TeamTable
            team={team}
            sectors={sectors.data?.items ?? []}
            ownId={session?.user.id ?? null}
            onToggle={({ id, active }) => setActive.mutate({ id, active: !active })}
          />
        )}
      </section>
      <SectorsSection token={token} sectors={sectors.data?.items ?? []} team={team} />
    </div>
  );
}

/** Le mot de passe initial se transmet hors de l'outil (spec 008, R1.4). */
function NewMemberForm({
  token,
  onCreated,
}: {
  token: string;
  onCreated: () => void;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (form: FormData) =>
      createUser(token, {
        name: String(form.get("name")),
        email: String(form.get("email")),
        role: roleOf(String(form.get("role"))),
        password: String(form.get("password")),
      }),
    onSuccess: async () => {
      await Promise.all(
        ["users", "planning"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
      onCreated();
    },
  });

  return (
    <form
      className="grid gap-4 border-t-2 border-[var(--color-ink)] pt-4 sm:grid-cols-2"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        create.mutate(new FormData(event.currentTarget));
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="user-name">Nom</Label>
        <Input id="user-name" name="name" required autoFocus />
      </div>
      <div className="space-y-2">
        <Label htmlFor="user-email">Email</Label>
        <Input id="user-email" name="email" type="email" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="user-role">Rôle</Label>
        <select
          id="user-role"
          name="role"
          defaultValue="technician"
          className={SELECT_CLASS_NAME}
          aria-describedby="user-role-help"
        >
          {USER_ROLES.map((value) => (
            <option key={value} value={value}>
              {ROLE_LABELS[value]}
            </option>
          ))}
        </select>
        <p id="user-role-help" className="text-xs text-[var(--color-muted-foreground)]">
          Un technicien a sa ligne au planning. Pour les autres, cela se règle sur leur fiche.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="user-password">Mot de passe initial</Label>
        <Input
          id="user-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          required
        />
        <p className="text-xs text-[var(--color-muted-foreground)]">
          {MIN_PASSWORD_LENGTH} caractères minimum, à transmettre à la personne de vive voix.
        </p>
      </div>
      {create.error !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)] sm:col-span-2">
          {create.error.message}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={create.isPending}>
          Créer la personne
        </Button>
      </div>
    </form>
  );
}

/** Habilitations périmées ou à renouveler, avant la liste (spec 020, R1.2). */
function QualificationAlerts({
  team,
}: {
  team: readonly UserResponse[];
}): React.JSX.Element | null {
  const today = isoDate(todayIso());
  const alerts = team
    .filter(({ active }) => active)
    .flatMap((member) =>
      member.qualifications.map((qualification) => ({
        member,
        qualification,
        status: qualificationStatusOf(qualification, today),
      })),
    )
    .filter(({ status }) => status === "expired" || status === "to_renew")
    .sort((left, right) =>
      (left.qualification.expiresOn ?? "").localeCompare(right.qualification.expiresOn ?? ""),
    );
  if (alerts.length === 0) {
    return null;
  }
  return (
    <div data-testid="qualification-alerts" className="space-y-1 text-sm">
      <h2>Habilitations à renouveler</h2>
      <ul className="space-y-1">
        {alerts.map(({ member, qualification, status }) => (
          <li
            key={`${member.id}-${qualification.name}`}
            className={status === "expired" ? "text-[var(--color-destructive)]" : undefined}
          >
            <Link
              to="/equipe/$memberId"
              params={{ memberId: member.id }}
              className="font-medium underline underline-offset-4"
            >
              {member.name}
            </Link>{" "}
            : {qualificationText(qualification, status)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function TeamTable({
  team,
  sectors,
  ownId,
  onToggle,
}: {
  team: readonly UserResponse[];
  sectors: readonly SectorResponse[];
  ownId: string | null;
  onToggle: (member: UserResponse) => void;
}): React.JSX.Element {
  const sectorNames = new Map(sectors.map(({ id, name }) => [id, name]));
  const namesOf = (ids: readonly string[]) =>
    ids.flatMap((id) => sectorNames.get(id) ?? []).join(", ");
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[46rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-[var(--color-border)] text-left">
            <th className="p-2 pl-0 font-medium">Nom</th>
            <th className="p-2 font-medium">Rôle</th>
            <th className="p-2 font-medium">Secteurs</th>
            <th className="p-2 font-medium">Jours travaillés</th>
            <th className="p-2 font-medium">État</th>
            <th className="p-2" />
          </tr>
        </thead>
        <tbody>
          {team.map((member) => (
            <tr
              key={member.id}
              data-testid="user-row"
              className="border-b border-[var(--color-border)]"
            >
              <td className="p-2 pl-0">
                <Link
                  to="/equipe/$memberId"
                  params={{ memberId: member.id }}
                  className="inline-block py-1 font-medium underline underline-offset-4"
                >
                  {member.name}
                </Link>
                {member.email !== null && (
                  <span className="block text-xs text-[var(--color-muted-foreground)]">
                    {member.email}
                  </span>
                )}
              </td>
              <td className="p-2">
                {ROLE_LABELS[member.role]}
                {member.active && !member.isFieldWorker && (
                  <span className="block text-xs text-[var(--color-muted-foreground)]">
                    hors planning
                  </span>
                )}
              </td>
              <td className="p-2">{namesOf(member.sectorIds) || "—"}</td>
              <td className="p-2">{workingDaysLabel(member.workingDays) ?? "—"}</td>
              <td className="p-2">{memberStateLabel(member)}</td>
              <td className="p-2 text-right">
                {/* On ne peut pas se désactiver soi-même : personne ne rouvrirait le
                    compte (spec 008, R1.8). Le bouton disparaît plutôt que d'échouer. */}
                {member.id === ownId ? (
                  <span className="text-xs text-[var(--color-muted-foreground)]">Vous</span>
                ) : (
                  <Button variant="outline" onClick={() => onToggle(member)}>
                    {member.active ? "Désactiver" : "Réactiver"}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
