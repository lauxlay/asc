import type { AnalyzeImportResponse, CommitImportResponse } from "@asc/contracts";
import {
  type ColumnMapping,
  type CustomerAnswers,
  IMPORT_FIELDS,
  type ImportField,
  NO_CUSTOMER_ANSWERS,
  REQUIRED_IMPORT_FIELDS,
} from "@asc/domain";
import { Link } from "@tanstack/react-router";
import { EquipmentLabel } from "@/components/equipment-label";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { analyzeImport, commitImport } from "@/lib/api-client";
import { formatDate } from "@/lib/dates";
import { ColumnMappingCard } from "./column-mapping-card";
import { ComparisonCard, confirmLabelOf } from "./comparison-card";
import { CustomerQuestionsCard } from "./customer-questions-card";
import { ImportFileField } from "./import-file-field";
import { ImportMessages } from "./import-messages";
import { useFileImport } from "./use-file-import";

const FIELD_LABELS: Readonly<Record<ImportField, string>> = {
  siteName: "Nom de l'immeuble",
  addressLine: "Adresse",
  postalCode: "Code postal",
  city: "Ville",
  reference: "Repère de l'appareil",
  equipmentType: "Type d'appareil",
  commissionedOn: "Mise en service",
  lastStatutoryInspectionOn: "Dernier contrôle technique",
  lastVisitBeforeTakeoverOn: "Dernière visite",
  siteOriginRef: "Ancienne référence de l'immeuble",
  unitOriginRef: "Ancienne référence de l'appareil",
  customerOriginRef: "Ancienne référence du client",
  customerName: "Client",
  accessInfo: "Code d'accès",
  guardianName: "Gardien",
  guardianPhone: "Téléphone du gardien",
  usualTechnician: "Technicien habituel",
};

const REQUIRED: ReadonlySet<ImportField> = new Set(REQUIRED_IMPORT_FIELDS);
const FIELDS = IMPORT_FIELDS.map((field) => ({
  field,
  label: FIELD_LABELS[field],
  required: REQUIRED.has(field),
}));

/** Import des immeubles et appareils (spec 004), avec leur client (spec 015). */
export function ParcImportPanel({ token }: { token: string }): React.JSX.Element {
  const flow = useFileImport<
    ColumnMapping,
    CustomerAnswers,
    AnalyzeImportResponse,
    CommitImportResponse
  >({
    noAnswers: NO_CUSTOMER_ANSWERS,
    analyze: (request) => analyzeImport(token, request),
    commit: (request) => commitImport(token, request),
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
              {result.createdUnitCount} appareil(s) importé(s) dans {result.createdSiteCount}{" "}
              nouvel(s) immeuble(s)
              {result.reusedSiteCount > 0 && ` et ${result.reusedSiteCount} existant(s)`}.
              {result.createdCustomerCount > 0 &&
                ` ${result.createdCustomerCount} client(s) créé(s).`}
              {result.createdContactCount > 0 &&
                ` ${result.createdContactCount} gardien(s) ajouté(s).`}
              {result.updatedRecordCount > 0 &&
                ` ${result.updatedRecordCount} fiche(s) mise(s) à jour.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/parc">Voir le parc</Link>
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
                {analysis.rowCount} ligne(s) lue(s) · {analysis.createdSiteCount} immeuble(s)
                créé(s) · {analysis.reusedSiteCount} immeuble(s) réutilisé(s) · {analysis.unitCount}{" "}
                appareil(s) à créer
                {analysis.reusedUnitCount > 0 && ` · ${analysis.reusedUnitCount} déjà au parc`}
                {analysis.createdCustomerCount > 0 &&
                  ` · ${analysis.createdCustomerCount} client(s) créé(s)`}
                {analysis.createdContactCount > 0 &&
                  ` · ${analysis.createdContactCount} gardien(s)`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {analysis.preview.length > 0 && <ParcPreview rows={analysis.preview} />}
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

function commitLabelOf({ unitCount, reusedUnitCount, comparison }: AnalyzeImportResponse): string {
  return unitCount === 0 && reusedUnitCount > 0
    ? confirmLabelOf(comparison)
    : `Importer ${unitCount} appareil(s)`;
}

function ParcPreview({ rows }: { rows: AnalyzeImportResponse["preview"] }): React.JSX.Element {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-[var(--color-muted-foreground)]">
          <tr>
            <th className="py-2.5 pr-4 font-medium">Immeuble</th>
            <th className="py-2.5 pr-4 font-medium">Adresse</th>
            <th className="py-2.5 pr-4 font-medium">Client</th>
            <th className="py-2.5 pr-4 font-medium">Appareil</th>
            <th className="py-2.5 pr-4 font-medium">Type</th>
            <th className="py-2.5 pr-4 font-medium">Mise en service</th>
            <th className="py-2.5 font-medium">Dernière visite</th>
          </tr>
        </thead>
        <tbody data-testid="import-preview">
          {rows.map((row) => (
            <tr key={row.lineNumber} className="border-t border-[var(--color-border)]">
              <td className="py-2.5 pr-4">{row.siteName}</td>
              <td className="py-2.5 pr-4">
                {row.addressLine}, {row.postalCode} {row.city}
              </td>
              <td className="py-2.5 pr-4">{row.customerName ?? "—"}</td>
              <td className="py-2.5 pr-4">{row.reference}</td>
              <td className="py-2.5 pr-4">
                <EquipmentLabel type={row.equipmentType} />
              </td>
              <td className="py-2.5 pr-4">
                {row.commissionedOn === null ? "—" : formatDate(row.commissionedOn)}
              </td>
              <td className="py-2.5">
                {row.lastVisitBeforeTakeoverOn === null
                  ? "—"
                  : formatDate(row.lastVisitBeforeTakeoverOn)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
