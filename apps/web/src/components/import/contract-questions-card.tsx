import type { AnalyzeContractImportResponse } from "@asc/contracts";
import { CONTRACT_TYPES, type ContractAnswers, type PastEndMeaning } from "@asc/domain";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { CONTRACT_TYPE_LABELS } from "@/lib/contract-labels";
import { SELECT_CLASS_NAME } from "@/lib/customer-type";

const PAST_END_CHOICES: readonly {
  readonly meaning: PastEndMeaning;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    meaning: "renewed",
    label: "Ils sont reconduits",
    hint: "Ils continuent sans date de fin, et leurs visites sont créées.",
  },
  {
    meaning: "ended",
    label: "Ils sont terminés",
    hint: "La date est gardée. Aucune visite n'est créée.",
  },
];

/** Ce que le fichier ne dit pas, et que personne ne doit supposer (spec 016, R4 et R5). */
export function ContractQuestionsCard({
  analysis: { untypedContractCount, pastEndContractCount },
  answers,
  onChange,
}: {
  analysis: AnalyzeContractImportResponse;
  answers: ContractAnswers;
  onChange: (answers: ContractAnswers) => void;
}): React.JSX.Element | null {
  if (untypedContractCount === 0 && pastEndContractCount === 0) {
    return null;
  }

  return (
    <Card data-testid="contract-questions">
      <CardHeader>
        <CardTitle className="text-xl">Contrats à vérifier</CardTitle>
        <CardDescription>
          Votre réponse est nécessaire : rien n'est supposé à votre place.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {pastEndContractCount > 0 && (
          <fieldset className="space-y-2">
            <legend className="font-medium">
              {pastEndContractCount} contrat(s) ont une date de fin déjà passée
            </legend>
            <p className="text-sm text-[var(--color-muted-foreground)]">
              Si votre fichier mélange les deux, retirez-en d'abord les contrats terminés.
            </p>
            {PAST_END_CHOICES.map(({ meaning, label, hint }) => (
              <label
                key={meaning}
                className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
              >
                <input
                  type="radio"
                  className="h-5 w-5 shrink-0 accent-[var(--color-ink)]"
                  name="past-end-meaning"
                  checked={answers.pastEndMeaning === meaning}
                  onChange={() => onChange({ ...answers, pastEndMeaning: meaning })}
                />
                <span>
                  {label}. <span className="text-[var(--color-muted-foreground)]">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {untypedContractCount > 0 && (
          <div className="max-w-md space-y-2">
            <Label htmlFor="default-contract-type">
              Type des {untypedContractCount} contrat(s) que le fichier ne précise pas
            </Label>
            <select
              id="default-contract-type"
              className={SELECT_CLASS_NAME}
              value={answers.defaultContractType ?? ""}
              onChange={(event) =>
                onChange({
                  ...answers,
                  defaultContractType:
                    CONTRACT_TYPES.find((type) => type === event.target.value) ?? null,
                })
              }
            >
              <option value="">Choisir…</option>
              {CONTRACT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {CONTRACT_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
