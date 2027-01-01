import { type FormEvent, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayIso } from "@/lib/dates";

/**
 * Saisie d'une date de visite déjà faite (spec 014) : à la clôture, pour la
 * corriger, et pour la dernière visite avant reprise. Jamais future.
 */
export function VisitDateForm({
  label,
  defaultValue,
  submitLabel,
  required,
  pending,
  onSubmit,
  onCancel,
}: {
  label: string;
  defaultValue: string;
  submitLabel: string;
  /** `false` = la date peut rester inconnue. */
  required: boolean;
  pending: boolean;
  onSubmit: (day: string) => void;
  onCancel: () => void;
}): React.JSX.Element {
  const id = useId();

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSubmit(String(new FormData(event.currentTarget).get("day") ?? ""));
  }

  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={handleSubmit}>
      <div className="space-y-2">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          name="day"
          type="date"
          defaultValue={defaultValue}
          max={todayIso()}
          required={required}
          autoFocus
        />
      </div>
      <Button type="submit" disabled={pending}>
        {submitLabel}
      </Button>
      <Button type="button" variant="outline" onClick={onCancel}>
        Annuler
      </Button>
    </form>
  );
}
