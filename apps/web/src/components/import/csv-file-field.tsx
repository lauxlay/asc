import type { ChangeEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Choix du fichier, et l'erreur qui empêche de le lire. */
export function CsvFileField({
  fileName,
  error,
  onChange,
}: {
  fileName: string | null;
  error: string | null;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}): React.JSX.Element {
  return (
    <div className="space-y-2">
      <Label htmlFor="csv-file">Fichier CSV</Label>
      <Input id="csv-file" type="file" accept=".csv,.txt,text/csv" onChange={onChange} />
      {fileName !== null && (
        <p className="text-sm text-[var(--color-muted-foreground)]">Fichier : {fileName}</p>
      )}
      {error !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
    </div>
  );
}
