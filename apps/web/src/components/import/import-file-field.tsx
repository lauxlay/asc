import type { ChangeEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SELECT_CLASS_NAME } from "@/lib/customer-type";

/** Choix du fichier, de sa feuille, et l'erreur qui empêche de le lire. */
export function ImportFileField({
  fileName,
  sheetNames,
  sheetName,
  error,
  onChange,
  onSheetChange,
}: {
  fileName: string | null;
  sheetNames: readonly string[];
  sheetName: string | null;
  error: string | null;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onSheetChange: (name: string) => void;
}): React.JSX.Element {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="import-file">Fichier Excel ou CSV</Label>
        <Input
          id="import-file"
          type="file"
          accept=".xlsx,.xlsm,.xls,.csv,.txt,text/csv"
          onChange={onChange}
        />
        {fileName !== null && (
          <p className="text-sm text-[var(--color-muted-foreground)]">Fichier : {fileName}</p>
        )}
      </div>
      {sheetNames.length > 1 && (
        <div className="max-w-md space-y-2">
          <Label htmlFor="import-sheet">Feuille à importer</Label>
          <select
            id="import-sheet"
            className={SELECT_CLASS_NAME}
            value={sheetName ?? ""}
            onChange={(event) => onSheetChange(event.target.value)}
          >
            {sheetNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      {error !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
    </div>
  );
}
