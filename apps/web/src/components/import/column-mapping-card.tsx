import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { SELECT_CLASS_NAME } from "@/lib/customer-type";

export interface MappedField<Field extends string> {
  readonly field: Field;
  readonly label: string;
  readonly required: boolean;
}

/** Quelle colonne du fichier alimente quel champ : devinée, puis modifiable. */
export function ColumnMappingCard<Field extends string>({
  fields,
  headers,
  mapping,
  onChange,
}: {
  fields: readonly MappedField<Field>[];
  headers: readonly string[];
  mapping: Readonly<Record<Field, number | null>>;
  onChange: (mapping: Readonly<Record<Field, number | null>>) => void;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Correspondance des colonnes</CardTitle>
        <CardDescription>
          Devinée d'après les en-têtes du fichier — corrigez ce qui ne va pas.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map(({ field, label, required }) => (
            <div key={field} className="space-y-2">
              <Label htmlFor={`map-${field}`}>
                {label}
                {required && <span className="text-[var(--color-destructive)]"> *</span>}
              </Label>
              <select
                id={`map-${field}`}
                className={SELECT_CLASS_NAME}
                value={mapping[field] ?? ""}
                onChange={(event) =>
                  onChange({
                    ...mapping,
                    [field]: event.target.value === "" ? null : Number(event.target.value),
                  })
                }
              >
                <option value="">— aucune colonne —</option>
                {headers.map((header, column) => (
                  // L'index EST l'identité de l'option : c'est le numéro de
                  // colonne du fichier, et deux colonnes peuvent porter le même
                  // intitulé.
                  // biome-ignore lint/suspicious/noArrayIndexKey: le rang de la colonne est la clé métier
                  <option key={`${header}-${column}`} value={column}>
                    {header}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
