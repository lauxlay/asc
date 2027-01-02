import {
  MIN_PASSWORD_LENGTH,
  type SectorResponse,
  type UserResponse,
  updateUserRequestSchema,
} from "@asc/contracts";
import { isoDate, qualificationStatusOf, WEEKDAYS, workingDaysLabel } from "@asc/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { OriginRefs } from "@/components/origin-refs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listSectors, listUsers, openAccount, updateUser } from "@/lib/api-client";
import { useSession } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { memberStateLabel, qualificationText, ROLE_LABELS } from "@/lib/team-labels";

const MUTED = "text-sm text-[var(--color-muted-foreground)]";
const CHECKBOX = "h-5 w-5 shrink-0 accent-[var(--color-ink)]";

/** Fiche d'une personne de l'équipe (spec 020, R1 et R2). */
export function TeamMemberPage(): React.JSX.Element {
  const session = useSession();
  const token = session?.accessToken ?? "";
  const { memberId } = useParams({ from: "/authenticated/equipe/$memberId" });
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
  const member = users.data?.items.find(({ id }) => id === memberId);
  const error = users.error ?? sectors.error;

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <Link to="/equipe" className="text-sm text-[var(--color-muted-foreground)] hover:underline">
          ← Équipe
        </Link>
        <h1 data-testid="member-name">
          {member?.name ?? (users.isPending ? "Chargement…" : "Personne introuvable")}
        </h1>
        {member !== undefined && (
          <>
            <p className={MUTED}>
              {[ROLE_LABELS[member.role], memberStateLabel(member), member.email ?? []]
                .flat()
                .join(" · ")}
            </p>
            <OriginRefs refs={member.originRefs} />
          </>
        )}
      </div>
      {error !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error.message}
        </p>
      )}
      {member !== undefined && !member.hasAccount && (
        <OpenAccountCard member={member} token={token} />
      )}
      {/* Les cases des secteurs exigent leur liste : sans elle, enregistrer les viderait. */}
      {member !== undefined && sectors.data !== undefined && (
        <ProfileForm key={member.id} member={member} sectors={sectors.data.items} token={token} />
      )}
    </section>
  );
}

interface QualificationRow {
  readonly key: number;
  readonly name: string;
  readonly expiresOn: string;
}

function ProfileForm({
  member,
  sectors,
  token,
}: {
  member: UserResponse;
  sectors: readonly SectorResponse[];
  token: string;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const today = isoDate(todayIso());
  const [qualifications, setQualifications] = useState<readonly QualificationRow[]>(() =>
    member.qualifications.map(({ name, expiresOn }, key) => ({
      key,
      name,
      expiresOn: expiresOn ?? "",
    })),
  );
  const change = (key: number, changes: Partial<QualificationRow>) =>
    setQualifications((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...changes } : row)),
    );

  const save = useMutation({
    mutationFn: (form: FormData) => {
      const read = updateUserRequestSchema.safeParse({
        name: form.get("name"),
        isFieldWorker: form.has("isFieldWorker"),
        phone: form.get("phone"),
        sectorIds: form.getAll("sectorIds"),
        workingDays: form.getAll("workingDays").map(Number),
        startingPoint: form.get("startingPoint"),
        // Une ligne laissée vide n'est pas une habilitation.
        qualifications: qualifications
          .filter(({ name, expiresOn }) => name.trim() !== "" || expiresOn !== "")
          .map(({ name, expiresOn }) => ({ name, expiresOn: expiresOn === "" ? null : expiresOn })),
      });
      if (!read.success) {
        throw new Error("Chaque habilitation doit avoir un nom et une date valide");
      }
      return updateUser(token, member.id, read.data);
    },
    onSuccess: () =>
      Promise.all(
        ["users", "planning"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      ),
  });
  const dated = member.qualifications.filter((qualification) =>
    ["expired", "to_renew"].includes(qualificationStatusOf(qualification, today)),
  );

  return (
    <form
      data-testid="member-profile"
      className="max-w-3xl space-y-8"
      onChange={() => save.reset()}
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        save.mutate(new FormData(event.currentTarget));
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="member-name">Nom</Label>
          <Input id="member-name" name="name" defaultValue={member.name} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="member-phone">Téléphone</Label>
          <Input id="member-phone" name="phone" type="tel" defaultValue={member.phone ?? ""} />
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm sm:col-span-2">
          <input
            type="checkbox"
            name="isFieldWorker"
            className={CHECKBOX}
            defaultChecked={member.isFieldWorker}
          />
          Intervient sur le terrain : a sa ligne au planning
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="font-medium">Jours travaillés</legend>
        <p className={MUTED}>Aucun jour coché : non renseigné.</p>
        <div className="flex flex-wrap gap-x-5">
          {WEEKDAYS.map((day) => (
            <label key={day} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="workingDays"
                value={day}
                className={CHECKBOX}
                defaultChecked={member.workingDays.includes(day)}
              />
              {workingDaysLabel([day])}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="font-medium">Secteurs</legend>
        {sectors.length === 0 ? (
          <p className={MUTED}>
            Aucun secteur.{" "}
            <Link to="/equipe" className="underline">
              Créez-en un depuis l'équipe
            </Link>
          </p>
        ) : (
          <div className="flex flex-wrap gap-x-5">
            {sectors.map(({ id, name }) => (
              <label key={id} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="sectorIds"
                  value={id}
                  className={CHECKBOX}
                  defaultChecked={member.sectorIds.includes(id)}
                />
                {name}
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <div className="max-w-md space-y-2">
        <Label htmlFor="member-starting-point">Point de départ</Label>
        <Input
          id="member-starting-point"
          name="startingPoint"
          defaultValue={member.startingPoint ?? ""}
          aria-describedby="starting-point-help"
        />
        <p id="starting-point-help" className={MUTED}>
          Un dépôt ou une commune. N'indiquez pas d'adresse personnelle.
        </p>
      </div>

      <fieldset className="space-y-3">
        <legend className="font-medium">Habilitations</legend>
        {dated.length > 0 && (
          <ul className="space-y-1 text-sm">
            {dated.map((qualification) => {
              const status = qualificationStatusOf(qualification, today);
              return (
                <li
                  key={qualification.name}
                  className={status === "expired" ? "text-[var(--color-destructive)]" : undefined}
                >
                  {qualificationText(qualification, status)}
                </li>
              );
            })}
          </ul>
        )}
        {qualifications.map(({ key, name, expiresOn }, index) => (
          <div key={key} className="flex flex-wrap items-end gap-3">
            <div className="min-w-40 flex-1 space-y-2">
              <Label htmlFor={`qualification-${key}`}>Habilitation {index + 1}</Label>
              <Input
                id={`qualification-${key}`}
                value={name}
                placeholder="B2V"
                onChange={(event) => change(key, { name: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`qualification-end-${key}`}>Date de fin</Label>
              <Input
                id={`qualification-end-${key}`}
                type="date"
                value={expiresOn}
                onChange={(event) => change(key, { expiresOn: event.target.value })}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              aria-label={`Retirer l'habilitation ${name || index + 1}`}
              onClick={() => {
                save.reset();
                setQualifications((rows) => rows.filter((row) => row.key !== key));
              }}
            >
              Retirer
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setQualifications((rows) => [
              ...rows,
              { key: Math.max(-1, ...rows.map(({ key }) => key)) + 1, name: "", expiresOn: "" },
            ])
          }
        >
          Ajouter une habilitation
        </Button>
      </fieldset>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Enregistrement…" : "Enregistrer la fiche"}
        </Button>
        {save.isSuccess && (
          <p role="status" className="text-sm">
            Fiche enregistrée.
          </p>
        )}
        {save.error !== null && (
          <p role="alert" className="text-sm text-[var(--color-destructive)]">
            {save.error.message}
          </p>
        )}
      </div>
    </form>
  );
}

/** Une personne reprise d'un fichier ne se connecte qu'une fois son compte ouvert (R2.2). */
function OpenAccountCard({
  member,
  token,
}: {
  member: UserResponse;
  token: string;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const open = useMutation({
    mutationFn: (form: FormData) =>
      openAccount(token, member.id, {
        email: String(form.get("email")),
        password: String(form.get("password")),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });

  return (
    <Card data-testid="open-account" className="max-w-3xl">
      <CardHeader>
        <CardTitle className="text-xl">Pas encore de compte</CardTitle>
        <CardDescription>
          {member.name} ne peut pas se connecter tant que son compte n'est pas ouvert.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            open.mutate(new FormData(event.currentTarget));
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="account-email">E-mail de connexion</Label>
            <Input
              id="account-email"
              name="email"
              type="email"
              defaultValue={member.email ?? ""}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="account-password">Mot de passe initial</Label>
            <Input
              id="account-password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
            <p className="text-xs text-[var(--color-muted-foreground)]">
              {MIN_PASSWORD_LENGTH} caractères minimum, à transmettre de vive voix.
            </p>
          </div>
          {open.error !== null && (
            <p role="alert" className="text-sm text-[var(--color-destructive)] sm:col-span-2">
              {open.error.message}
            </p>
          )}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={open.isPending}>
              Ouvrir le compte
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
