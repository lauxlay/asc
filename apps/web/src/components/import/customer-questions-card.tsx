import type { AnalyzeImportResponse } from "@asc/contracts";
import { CUSTOMER_TYPES, type CustomerAnswers, type CustomerDecision } from "@asc/domain";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { CUSTOMER_TYPE_LABELS, SELECT_CLASS_NAME } from "@/lib/customer-type";

type CustomerMatch = AnalyzeImportResponse["customerMatches"][number];

/**
 * Questions sur les clients (spec 015, R3 et R5).
 *
 * Un nom proche n'est jamais fusionné sans accord : aucune réponse n'est
 * cochée d'avance, et l'import attend.
 */
export function CustomerQuestionsCard({
  matches,
  untypedCustomerCount,
  answers,
  onChange,
}: {
  matches: readonly CustomerMatch[];
  untypedCustomerCount: number;
  answers: CustomerAnswers;
  onChange: (answers: CustomerAnswers) => void;
}): React.JSX.Element | null {
  if (matches.length === 0 && untypedCustomerCount === 0) {
    return null;
  }

  return (
    <Card data-testid="customer-questions">
      <CardHeader>
        <CardTitle className="text-xl">Clients à vérifier</CardTitle>
        <CardDescription>
          Votre réponse est nécessaire : rien n'est fusionné ni supposé à votre place.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {untypedCustomerCount > 0 && (
          <div className="max-w-md space-y-2">
            <Label htmlFor="default-customer-type">
              Type des {untypedCustomerCount} client(s) que le fichier ne précise pas
            </Label>
            <select
              id="default-customer-type"
              className={SELECT_CLASS_NAME}
              value={answers.defaultCustomerType ?? ""}
              onChange={(event) =>
                onChange({
                  ...answers,
                  defaultCustomerType:
                    CUSTOMER_TYPES.find((type) => type === event.target.value) ?? null,
                })
              }
            >
              <option value="">Choisir…</option>
              {CUSTOMER_TYPES.map((type) => (
                <option key={type} value={type}>
                  {CUSTOMER_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
        )}

        {matches.length > 0 && (
          <ul className="divide-y divide-[var(--color-border)]">
            {matches.map((match) => (
              <li key={match.key} className="py-4 first:pt-0 last:pb-0">
                <CustomerQuestion
                  match={match}
                  decision={answers.decisions[match.key] ?? null}
                  onAnswer={(decision) =>
                    onChange({
                      ...answers,
                      decisions: { ...answers.decisions, [match.key]: decision },
                    })
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function CustomerQuestion({
  match,
  decision,
  onAnswer,
}: {
  match: CustomerMatch;
  decision: CustomerDecision | null;
  onAnswer: (decision: CustomerDecision) => void;
}): React.JSX.Element {
  const options = [
    ...match.candidates.map((candidate) => ({
      decision: candidate.decision,
      label: `C'est « ${candidate.name} »`,
      hint: candidate.decision.kind === "existing" ? "déjà enregistré" : "dans ce fichier",
    })),
    { decision: { kind: "create" } as const, label: "C'est un autre client", hint: "à créer" },
  ];

  return (
    <fieldset className="space-y-2">
      <legend className="font-medium">
        « {match.name} »{" "}
        <span className="text-sm font-normal text-[var(--color-muted-foreground)]">
          {match.originRef !== null && `${match.originRef} · `}ligne {match.lineNumber}
        </span>
      </legend>
      {options.map((option) => (
        <label
          key={keyOf(option.decision)}
          className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
        >
          <input
            type="radio"
            className="h-5 w-5 shrink-0 accent-[var(--color-ink)]"
            name={`match-${match.key}`}
            checked={decision !== null && keyOf(decision) === keyOf(option.decision)}
            onChange={() => onAnswer(option.decision)}
          />
          <span>
            {option.label}{" "}
            <span className="text-[var(--color-muted-foreground)]">({option.hint})</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function keyOf(decision: CustomerDecision): string {
  switch (decision.kind) {
    case "create":
      return "create";
    case "existing":
      return `existing:${decision.customerId}`;
    case "planned":
      return `planned:${decision.key}`;
  }
}
