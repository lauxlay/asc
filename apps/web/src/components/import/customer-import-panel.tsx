import type { AnalyzeCustomerImportResponse, CommitCustomerImportResponse } from "@asc/contracts";
import {
  CUSTOMER_IMPORT_FIELDS,
  type CustomerAnswers,
  type CustomerColumnMapping,
  type CustomerImportField,
  NO_CUSTOMER_ANSWERS,
  REQUIRED_CUSTOMER_IMPORT_FIELDS,
} from "@asc/domain";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { analyzeCustomerImport, commitCustomerImport } from "@/lib/api-client";
import { CUSTOMER_TYPE_LABELS } from "@/lib/customer-type";
import { ColumnMappingCard } from "./column-mapping-card";
import { ComparisonCard, confirmLabelOf } from "./comparison-card";
import { CustomerQuestionsCard } from "./customer-questions-card";
import { ImportFileField } from "./import-file-field";
import { ImportMessages } from "./import-messages";
import { useFileImport } from "./use-file-import";

const FIELD_LABELS: Readonly<Record<CustomerImportField, string>> = {
  customerName: "Nom du client",
  customerOriginRef: "Ancienne référence du client",
  customerType: "Type de client",
  contactName: "Nom du contact",
  contactRole: "Rôle du contact",
  contactEmail: "E-mail",
  contactPhone: "Téléphone",
};

const REQUIRED: ReadonlySet<CustomerImportField> = new Set(REQUIRED_CUSTOMER_IMPORT_FIELDS);
const FIELDS = CUSTOMER_IMPORT_FIELDS.map((field) => ({
  field,
  label: FIELD_LABELS[field],
  required: REQUIRED.has(field),
}));

/** Import des clients et de leurs contacts (spec 015). */
export function CustomerImportPanel({ token }: { token: string }): React.JSX.Element {
  const flow = useFileImport<
    CustomerColumnMapping,
    CustomerAnswers,
    AnalyzeCustomerImportResponse,
    CommitCustomerImportResponse
  >({
    noAnswers: NO_CUSTOMER_ANSWERS,
    analyze: (request) => analyzeCustomerImport(token, request),
    commit: (request) => commitCustomerImport(token, request),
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
              {result.createdCustomerCount} client(s) créé(s), {result.createdContactCount}{" "}
              contact(s) ajouté(s)
              {result.reusedCustomerCount > 0 &&
                `, ${result.reusedCustomerCount} client(s) déjà enregistré(s)`}
              {result.updatedRecordCount > 0 &&
                `, ${result.updatedRecordCount} fiche(s) mise(s) à jour`}
              . Passez aux immeubles et appareils pour les rattacher.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/clients">Voir les clients</Link>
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
          <CustomerQuestionsCard
            matches={analysis.customerMatches}
            untypedCustomerCount={analysis.untypedCustomerCount}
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
                {analysis.rowCount} ligne(s) lue(s) · {analysis.createdCustomerCount} client(s)
                créé(s) · {analysis.reusedCustomerCount} client(s) déjà enregistré(s) ·{" "}
                {analysis.createdContactCount} contact(s) ajouté(s)
                {analysis.keptContactCount > 0 &&
                  ` · ${analysis.keptContactCount} contact(s) déjà enregistré(s)`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {analysis.preview.length > 0 && <CustomerPreview rows={analysis.preview} />}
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

/** Un fichier déjà repris n'ajoute rien, mais peut compléter une référence. */
function commitLabelOf(analysis: AnalyzeCustomerImportResponse): string {
  const { createdCustomerCount, createdContactCount, comparison } = analysis;
  return createdCustomerCount + createdContactCount === 0
    ? confirmLabelOf(comparison)
    : `Importer ${createdCustomerCount} client(s) et ${createdContactCount} contact(s)`;
}

function CustomerPreview({
  rows,
}: {
  rows: AnalyzeCustomerImportResponse["preview"];
}): React.JSX.Element {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-[var(--color-muted-foreground)]">
          <tr>
            <th className="py-2.5 pr-4 font-medium">Client</th>
            <th className="py-2.5 pr-4 font-medium">Ancienne référence</th>
            <th className="py-2.5 pr-4 font-medium">Type</th>
            <th className="py-2.5 font-medium">Contacts ajoutés</th>
          </tr>
        </thead>
        <tbody data-testid="import-preview">
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-[var(--color-border)]">
              <td className="py-2.5 pr-4">
                {row.name}
                {!row.isNew && (
                  <span className="text-[var(--color-muted-foreground)]"> (déjà enregistré)</span>
                )}
              </td>
              <td className="py-2.5 pr-4">{row.originRefs.join(", ") || "—"}</td>
              <td className="py-2.5 pr-4">
                {row.type === null ? "à préciser" : CUSTOMER_TYPE_LABELS[row.type]}
              </td>
              <td className="py-2.5">{row.contactNames.join(", ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
