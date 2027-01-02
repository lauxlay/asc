import type { AnalyzeTeamImportResponse, CommitTeamImportResponse } from "@asc/contracts";
import {
  REQUIRED_TEAM_IMPORT_FIELDS,
  TEAM_IMPORT_FIELDS,
  type TeamColumnMapping,
  type TeamImportField,
} from "@asc/domain";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { analyzeTeamImport, commitTeamImport } from "@/lib/api-client";
import { ColumnMappingCard } from "./column-mapping-card";
import { ComparisonCard, confirmLabelOf } from "./comparison-card";
import { ImportFileField } from "./import-file-field";
import { ImportMessages } from "./import-messages";
import { useFileImport } from "./use-file-import";

const FIELD_LABELS: Readonly<Record<TeamImportField, string>> = {
  memberName: "Nom",
  memberFirstName: "Prénom",
  memberOriginRef: "Matricule",
  memberEmail: "E-mail",
  memberPhone: "Téléphone",
  sector: "Secteur",
  workingDays: "Jours travaillés",
  startingPoint: "Point de départ",
  qualification: "Habilitation",
  qualificationExpiresOn: "Fin de l'habilitation",
};

const REQUIRED: ReadonlySet<TeamImportField> = new Set(REQUIRED_TEAM_IMPORT_FIELDS);
const FIELDS = TEAM_IMPORT_FIELDS.map((field) => ({
  field,
  label: FIELD_LABELS[field],
  required: REQUIRED.has(field),
}));

/** Cet import ne pose pas d'autre question que celles de la comparaison. */
const NO_ANSWERS = {};

/** Import de l'équipe (spec 020, R6). */
export function TeamImportPanel({ token }: { token: string }): React.JSX.Element {
  const flow = useFileImport<
    TeamColumnMapping,
    typeof NO_ANSWERS,
    AnalyzeTeamImportResponse,
    CommitTeamImportResponse
  >({
    noAnswers: NO_ANSWERS,
    analyze: (request) => analyzeTeamImport(token, request),
    commit: (request) => commitTeamImport(token, request),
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
              {result.createdMemberCount} personne(s) ajoutée(s)
              {result.createdSectorCount > 0 && `, ${result.createdSectorCount} secteur(s) créé(s)`}
              {result.reusedMemberCount > 0 && `, ${result.reusedMemberCount} déjà dans l'équipe`}
              {result.updatedRecordCount > 0 &&
                `, ${result.updatedRecordCount} fiche(s) mise(s) à jour`}
              . Ouvrez leur compte depuis leur fiche, et donnez ses codes postaux à chaque secteur.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/equipe">Voir l'équipe</Link>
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
          <ComparisonCard
            comparison={analysis.comparison}
            choices={flow.differenceChoices}
            onChange={flow.changeDifferenceChoices}
          />
          <Card>
            <CardHeader>
              <CardTitle className="text-xl">Ce qui serait importé</CardTitle>
              <CardDescription data-testid="import-summary">
                {analysis.rowCount} ligne(s) lue(s) · {analysis.createdMemberCount} personne(s)
                ajoutée(s) · {analysis.reusedMemberCount} déjà dans l'équipe ·{" "}
                {analysis.createdSectorCount} secteur(s) créé(s)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {analysis.preview.length > 0 && <TeamPreview rows={analysis.preview} />}
              <ImportMessages issues={analysis.issues} notices={analysis.notices} />
              <Button type="button" disabled={!flow.canCommit} onClick={flow.commit}>
                {flow.isCommitting
                  ? "Import…"
                  : analysis.createdMemberCount === 0
                    ? confirmLabelOf(analysis.comparison)
                    : `Importer ${analysis.createdMemberCount} personne(s)`}
              </Button>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function TeamPreview({ rows }: { rows: AnalyzeTeamImportResponse["preview"] }): React.JSX.Element {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-[var(--color-muted-foreground)]">
          <tr>
            <th className="py-2.5 pr-4 font-medium">Personne</th>
            <th className="py-2.5 pr-4 font-medium">Matricule</th>
            <th className="py-2.5 pr-4 font-medium">Secteurs</th>
            <th className="py-2.5 pr-4 font-medium">Jours travaillés</th>
            <th className="py-2.5 font-medium">Habilitations</th>
          </tr>
        </thead>
        <tbody data-testid="import-preview">
          {rows.map((row) => (
            <tr
              key={`${row.name}-${row.originRefs.join()}`}
              className="border-t border-[var(--color-border)]"
            >
              <td className="py-2.5 pr-4">{row.name}</td>
              <td className="py-2.5 pr-4">{row.originRefs.join(", ") || "—"}</td>
              <td className="py-2.5 pr-4">{row.sectorNames.join(", ") || "—"}</td>
              <td className="py-2.5 pr-4">{row.workingDays ?? "—"}</td>
              <td className="py-2.5">{row.qualificationNames.join(", ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
