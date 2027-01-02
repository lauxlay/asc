import type { ImportComparisonResponse, ImportDifferenceResponse } from "@asc/contracts";
import {
  CONTRACT_TYPES,
  type ComparedField,
  CUSTOMER_TYPES,
  type DifferenceChoice,
  type DifferenceChoices,
  EQUIPMENT_TYPES,
} from "@asc/domain";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CONTRACT_TYPE_LABELS } from "@/lib/contract-labels";
import { CUSTOMER_TYPE_LABELS } from "@/lib/customer-type";
import { formatDate } from "@/lib/dates";
import { EQUIPMENT_TYPE_LABELS } from "@/lib/equipment-labels";

const FIELD_LABELS: Readonly<Record<ComparedField, string>> = {
  customerName: "Nom du client",
  customerType: "Type de client",
  contactRole: "Fonction",
  contactEmail: "E-mail",
  contactPhone: "Téléphone",
  siteName: "Nom de l'immeuble",
  address: "Adresse",
  accessInfo: "Code d'accès",
  usualTechnician: "Technicien habituel",
  reference: "Repère",
  equipmentType: "Type d'appareil",
  commissionedOn: "Mise en service",
  lastStatutoryInspectionOn: "Dernier contrôle technique",
  lastVisitBeforeTakeoverOn: "Dernière visite",
  contractType: "Type de contrat",
  startsOn: "Début",
  endsOn: "Fin",
  coveredUnits: "Appareils couverts",
  memberName: "Nom",
  memberEmail: "E-mail",
  memberPhone: "Téléphone",
  sectors: "Secteurs",
  workingDays: "Jours travaillés",
  startingPoint: "Point de départ",
  qualifications: "Habilitations",
};

const DATE_FIELDS: ReadonlySet<ComparedField> = new Set([
  "commissionedOn",
  "lastStatutoryInspectionOn",
  "lastVisitBeforeTakeoverOn",
  "startsOn",
  "endsOn",
]);

/** Questions montrées d'un coup : au-delà, les boutons répondent à toutes. */
const PAGE_SIZE = 20;

const MUTED = "text-sm text-[var(--color-muted-foreground)]";

/**
 * Ce qu'un fichier redéposé changerait (spec 018) : les questions, puis les
 * mises à jour, puis les fiches absentes. Aucune réponse n'est cochée d'avance.
 */
export function ComparisonCard({
  comparison,
  choices,
  onChange,
}: {
  comparison: ImportComparisonResponse;
  choices: DifferenceChoices;
  onChange: (choices: DifferenceChoices) => void;
}): React.JSX.Element | null {
  const { questions, updates, updateCount, missing, missingCount } = comparison;
  if (questions.length + updateCount + missingCount === 0) {
    return null;
  }
  return (
    <Card data-testid="import-comparison">
      <CardHeader>
        <CardTitle className="text-xl">Comparaison avec vos fiches</CardTitle>
        <CardDescription>
          Une valeur que vous avez modifiée n'est jamais remplacée sans votre accord.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-8">
        {questions.length > 0 && (
          <Questions questions={questions} choices={choices} onChange={onChange} />
        )}
        {updateCount > 0 && (
          <section className="space-y-2">
            <h3 className="font-medium">{updateCount} valeur(s) mise(s) à jour</h3>
            <p className={MUTED}>Changées dans le fichier, et pas chez vous depuis l'import.</p>
            <ul data-testid="import-updates" className="space-y-1 text-sm">
              {updates.map((update) => (
                <li key={update.key}>
                  {update.subject} · {FIELD_LABELS[update.field]} : {changeText(update)}
                </li>
              ))}
            </ul>
            <More shown={updates.length} total={updateCount} />
          </section>
        )}
        {missingCount > 0 && (
          <section className="space-y-2">
            <h3 className="font-medium">{missingCount} fiche(s) absente(s) du fichier</h3>
            <p className={MUTED}>
              Reprises par un import précédent. Rien n'est supprimé : à vous de retirer celles qui
              n'ont plus lieu d'être.
            </p>
            <ul data-testid="import-missing" className="space-y-1 text-sm">
              {missing.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
            <More shown={missing.length} total={missingCount} />
          </section>
        )}
      </CardContent>
    </Card>
  );
}

function Questions({
  questions,
  choices,
  onChange,
}: {
  questions: readonly ImportDifferenceResponse[];
  choices: DifferenceChoices;
  onChange: (choices: DifferenceChoices) => void;
}): React.JSX.Element {
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const answerAll = (choice: DifferenceChoice) =>
    onChange(Object.fromEntries(questions.map(({ key }) => [key, choice])));

  return (
    <section className="space-y-4">
      <div className="space-y-2">
        <h3 className="font-medium">{questions.length} valeur(s) à choisir</h3>
        <p className={MUTED}>Différentes chez vous et dans le fichier.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => answerAll("ours")}>
            Garder toutes les nôtres
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => answerAll("file")}>
            Prendre toutes celles du fichier
          </Button>
        </div>
      </div>
      <ul data-testid="import-questions" className="divide-y divide-[var(--color-border)]">
        {questions.slice(0, shownCount).map((question) => (
          <li key={question.key} className="py-4 first:pt-0 last:pb-0">
            <Question
              question={question}
              choice={choices[question.key] ?? null}
              onAnswer={(choice) => onChange({ ...choices, [question.key]: choice })}
            />
          </li>
        ))}
      </ul>
      {questions.length > shownCount && (
        <Button
          type="button"
          variant="outline"
          onClick={() => setShownCount((count) => count + PAGE_SIZE)}
        >
          Voir la suite ({questions.length - shownCount})
        </Button>
      )}
    </section>
  );
}

function Question({
  question,
  choice,
  onAnswer,
}: {
  question: ImportDifferenceResponse;
  choice: DifferenceChoice | null;
  onAnswer: (choice: DifferenceChoice) => void;
}): React.JSX.Element {
  const options = [
    { value: "ours", label: "Garder la nôtre", text: valueText(question, question.ours) },
    {
      value: "file",
      label: "Prendre celle du fichier",
      text: valueText(question, question.written),
    },
  ] as const;
  return (
    <fieldset className="space-y-2">
      <legend className="font-medium">
        {question.subject} · {FIELD_LABELS[question.field]}{" "}
        <span className="text-sm font-normal text-[var(--color-muted-foreground)]">
          ligne {question.lineNumber}
        </span>
      </legend>
      {options.map(({ value, label, text }) => (
        <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input
            type="radio"
            className="h-5 w-5 shrink-0 accent-[var(--color-ink)]"
            name={`difference-${question.key}`}
            checked={choice === value}
            onChange={() => onAnswer(value)}
          />
          <span>
            {label} : <span className="font-medium">{text}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function More({ shown, total }: { shown: number; total: number }): React.JSX.Element | null {
  return total > shown ? <p className={MUTED}>… et {total - shown} autre(s).</p> : null;
}

const changeText = (update: ImportDifferenceResponse) =>
  update.field === "accessInfo"
    ? "modifié (non affiché)"
    : `${valueText(update, update.ours)} → ${valueText(update, update.written)}`;

function valueText({ field }: ImportDifferenceResponse, value: string | null): string {
  if (field === "accessInfo") {
    return "non affiché";
  }
  if (value === null || value === "") {
    return "vide";
  }
  if (DATE_FIELDS.has(field)) {
    return formatDate(value);
  }
  if (field === "customerType") {
    return labelOf(CUSTOMER_TYPES, CUSTOMER_TYPE_LABELS, value);
  }
  if (field === "equipmentType") {
    return labelOf(EQUIPMENT_TYPES, EQUIPMENT_TYPE_LABELS, value);
  }
  if (field === "contractType") {
    return labelOf(CONTRACT_TYPES, CONTRACT_TYPE_LABELS, value);
  }
  return value;
}

function labelOf<Key extends string>(
  keys: readonly Key[],
  labels: Readonly<Record<Key, string>>,
  value: string,
): string {
  const key = keys.find((candidate) => candidate === value);
  return key === undefined ? value : labels[key];
}

/** Bouton d'un fichier qui n'ajoute aucune fiche. */
export function confirmLabelOf({ questions, updateCount }: ImportComparisonResponse): string {
  return questions.length + updateCount === 0
    ? "Confirmer, sans rien ajouter"
    : "Confirmer la mise à jour";
}
