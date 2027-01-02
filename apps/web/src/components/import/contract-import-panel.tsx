import type { AnalyzeContractImportResponse, CommitContractImportResponse } from "@asc/contracts";
import {
  CONTRACT_IMPORT_FIELDS,
  type ContractAnswers,
  type ContractColumnMapping,
  type ContractImportField,
  NO_CONTRACT_ANSWERS,
  REQUIRED_CONTRACT_IMPORT_FIELDS,
} from "@asc/domain";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { analyzeContractImport, commitContractImport } from "@/lib/api-client";
import { CONTRACT_TYPE_LABELS } from "@/lib/contract-labels";
import { formatDate } from "@/lib/dates";
import { ColumnMappingCard } from "./column-mapping-card";
import { ComparisonCard, confirmLabelOf } from "./comparison-card";
import { ContractQuestionsCard } from "./contract-questions-card";
import { ImportFileField } from "./import-file-field";
import { ImportMessages } from "./import-messages";
import { useFileImport } from "./use-file-import";

const FIELD_LABELS: Readonly<Record<ContractImportField, string>> = {
  contractReference: "Numéro de contrat",
  startsOn: "Date de début",
  endsOn: "Date de fin",
  contractType: "Type de contrat",
  unitRef: "Appareils couverts",
  siteRef: "Immeubles couverts",
};

const REQUIRED: ReadonlySet<ContractImportField> = new Set(REQUIRED_CONTRACT_IMPORT_FIELDS);
const FIELDS = CONTRACT_IMPORT_FIELDS.map((field) => ({
  field,
  label: FIELD_LABELS[field],
  required: REQUIRED.has(field),
}));

/** Import des contrats, après le parc (spec 016). */
export function ContractImportPanel({ token }: { token: string }): React.JSX.Element {
  const flow = useFileImport<
    ContractColumnMapping,
    ContractAnswers,
    AnalyzeContractImportResponse,
    CommitContractImportResponse
  >({
    noAnswers: NO_CONTRACT_ANSWERS,
    analyze: (request) => analyzeContractImport(token, request),
    commit: (request) => commitContractImport(token, request),
  });
  const { analysis, mapping, result } = flow;

  return (
    <div className="space-y-6">
      <ImportFileField
        fileName={flow.fileName}
        sheetNames={flow.sheetNames}
        sheetName={flow.sheetName}
        error={flow.error}
        onChange={flow.chooseFile}
        onSheetChange={flow.chooseSheet}
      />

      {result !== null && (
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Import terminé</CardTitle>
            <CardDescription data-testid="import-result">
              {result.createdContractCount} contrat(s) créé(s)
              {result.keptContractCount > 0 && `, ${result.keptContractCount} déjà enregistré(s)`}
              {result.updatedRecordCount > 0 && `, ${result.updatedRecordCount} mis à jour`}.{" "}
              {result.createdVisitCount === null
                ? "Les visites n'ont pas pu être créées : relancez-les depuis la fiche de chaque contrat."
                : `${result.createdVisitCount} visite(s) à planifier.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild>
              <Link to="/conformite">Vérifier les échéances</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/contrats">Voir les contrats</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {analysis !== null && mapping !== null && (
        <>
          <ColumnMappingCard
            fields={FIELDS}
            headers={analysis.headers}
            mapping={mapping}
            onChange={flow.changeMapping}
          />
          <ContractQuestionsCard
            analysis={analysis}
            answers={flow.answers}
            onChange={flow.changeAnswers}
          />
          <ComparisonCard
            comparison={analysis.comparison}
            choices={flow.differenceChoices}
            onChange={flow.changeDifferenceChoices}
          />
          <Card>
            <CardHeader>
              <CardTitle className="text-xl">Ce qui serait importé</CardTitle>
              <CardDescription data-testid="import-summary">
                {analysis.rowCount} ligne(s) lue(s) · {analysis.createdContractCount} contrat(s)
                créé(s) · {analysis.coveredUnitCount} appareil(s) couvert(s)
                {analysis.keptContractCount > 0 &&
                  ` · ${analysis.keptContractCount} contrat(s) déjà enregistré(s)`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {analysis.preview.length > 0 && <ContractPreview rows={analysis.preview} />}
              <ImportMessages issues={analysis.issues} notices={analysis.notices} />
              <Button type="button" disabled={!flow.canCommit} onClick={flow.commit}>
                {flow.isCommitting ? "Import…" : commitLabelOf(analysis)}
              </Button>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function commitLabelOf({
  createdContractCount,
  comparison,
}: AnalyzeContractImportResponse): string {
  return createdContractCount === 0
    ? confirmLabelOf(comparison)
    : `Importer ${createdContractCount} contrat(s)`;
}

function ContractPreview({
  rows,
}: {
  rows: AnalyzeContractImportResponse["preview"];
}): React.JSX.Element {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-[var(--color-muted-foreground)]">
          <tr>
            <th className="py-2.5 pr-4 font-medium">Contrat</th>
            <th className="py-2.5 pr-4 font-medium">Type</th>
            <th className="py-2.5 pr-4 font-medium">Début</th>
            <th className="py-2.5 pr-4 font-medium">Fin</th>
            <th className="py-2.5 font-medium">Appareils</th>
          </tr>
        </thead>
        <tbody data-testid="import-preview">
          {rows.map((row) => (
            <tr key={row.lineNumber} className="border-t border-[var(--color-border)]">
              <td className="py-2.5 pr-4">{row.reference}</td>
              <td className="py-2.5 pr-4">
                {row.type === null ? "à préciser" : CONTRACT_TYPE_LABELS[row.type]}
              </td>
              <td className="py-2.5 pr-4">{formatDate(row.startsOn)}</td>
              <td className="py-2.5 pr-4">
                {row.endsOn === null ? "sans terme" : formatDate(row.endsOn)}
              </td>
              <td className="py-2.5">{row.unitCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
