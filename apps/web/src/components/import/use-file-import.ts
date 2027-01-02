import type { ImportComparisonResponse, ImportIssue } from "@asc/contracts";
import type { DifferenceChoices } from "@asc/domain";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, useRef, useState } from "react";
import { ApiError } from "@/lib/api-client";
import { type ImportSheet, readImportFile } from "@/lib/read-import-file";

/** Ce que les analyses d'import ont en commun (specs 004, 015, 016 et 018). */
export interface ImportAnalysis<Mapping> {
  readonly headers: readonly string[];
  readonly mapping: Mapping;
  readonly comparison: ImportComparisonResponse;
  readonly issues: ImportIssue[];
  readonly notices: ImportIssue[];
}

/** Fichier, correspondance et réponses : tout ce que le serveur doit relire. */
export type ImportRequest<Mapping, Answers> = Answers & {
  readonly csv: string;
  readonly mapping: Mapping;
  /** Valeurs gardées ou prises dans le fichier (spec 018). */
  readonly differenceChoices: DifferenceChoices;
};

/** À la confirmation s'ajoute le nom du fichier, pour le journal (spec 017). */
export type ImportCommit<Mapping, Answers> = ImportRequest<Mapping, Answers> & {
  readonly fileName: string | null;
};

export interface FileImport<Mapping, Answers, Analysis, Result> {
  readonly fileName: string | null;
  /** Feuilles remplies du classeur ; une seule pour un CSV. */
  readonly sheetNames: readonly string[];
  readonly sheetName: string | null;
  readonly analysis: Analysis | null;
  readonly mapping: Mapping | null;
  readonly answers: Answers;
  readonly differenceChoices: DifferenceChoices;
  readonly result: Result | null;
  readonly error: string | null;
  readonly canCommit: boolean;
  readonly isCommitting: boolean;
  readonly chooseFile: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly chooseSheet: (name: string) => void;
  readonly changeMapping: (mapping: Mapping) => void;
  readonly changeAnswers: (answers: Answers) => void;
  readonly changeDifferenceChoices: (choices: DifferenceChoices) => void;
  readonly commit: () => void;
}

/**
 * Import en deux temps : on analyse et on montre, puis l'utilisateur confirme.
 * Le fichier reste dans le navigateur entre les deux — le serveur ne garde
 * aucun état d'import.
 */
export function useFileImport<
  Mapping,
  Answers extends object,
  Analysis extends ImportAnalysis<Mapping>,
  Result,
>({
  noAnswers,
  analyze,
  commit,
}: {
  noAnswers: Answers;
  analyze: (request: ImportRequest<Mapping | null, Answers>) => Promise<Analysis>;
  commit: (request: ImportCommit<Mapping, Answers>) => Promise<Result>;
}): FileImport<Mapping, Answers, Analysis, Result> {
  const queryClient = useQueryClient();
  const [fileName, setFileName] = useState<string | null>(null);
  const [sheets, setSheets] = useState<readonly ImportSheet[]>([]);
  const [sheet, setSheet] = useState<ImportSheet | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  /**
   * Correspondance et réponses en cours d'édition.
   *
   * Elles vivent ici et pas dans la réponse d'analyse : sans quoi deux
   * changements rapprochés partiraient tous deux de la dernière réponse reçue,
   * et le premier serait perdu.
   */
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [answers, setAnswers] = useState<Answers>(noAnswers);
  const [differenceChoices, setDifferenceChoices] = useState<DifferenceChoices>({});
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Rang de la dernière demande, pour ignorer les réponses dépassées. */
  const latestRequest = useRef(0);

  const analyzeMutation = useMutation({
    mutationFn: async ({
      request,
      requestId,
    }: {
      request: ImportRequest<Mapping | null, Answers>;
      requestId: number;
    }) => ({ fresh: await analyze(request), requestId }),
    onSuccess: ({ fresh, requestId }) => {
      // Une réponse arrivée dans le désordre ne doit pas écraser un état plus
      // récent : l'utilisateur verrait ses erreurs revenir toutes seules.
      if (requestId !== latestRequest.current) {
        return;
      }
      setAnalysis(fresh);
      setMapping(fresh.mapping);
      setError(null);
    },
    onError: (cause: unknown, { requestId }) => {
      if (requestId !== latestRequest.current) {
        return;
      }
      setAnalysis(null);
      setError(cause instanceof Error ? cause.message : "Analyse impossible");
    },
  });

  function analyzeWith(request: ImportRequest<Mapping | null, Answers>): void {
    latestRequest.current += 1;
    analyzeMutation.mutate({ request, requestId: latestRequest.current });
  }

  const commitMutation = useMutation({
    mutationFn: commit,
    onSuccess: async (fresh) => {
      setResult(fresh);
      setAnalysis(null);
      // Parc et clients viennent de changer : aucune liste en cache n'est
      // encore juste.
      await queryClient.invalidateQueries();
    },
    onError: (cause: unknown) => {
      // Les erreurs ligne à ligne arrivent dans `issues` ; on les réinjecte
      // dans l'analyse affichée pour que l'utilisateur voie la même liste.
      if (cause instanceof ApiError && cause.issues.length > 0) {
        setAnalysis((current) =>
          current === null ? current : { ...current, issues: [...cause.issues] },
        );
      }
      setError(cause instanceof Error ? cause.message : "Import impossible");
    },
  });

  function openSheet(next: ImportSheet): void {
    setSheet(next);
    setError(null);
    setResult(null);
    setMapping(null);
    setAnswers(noAnswers);
    setDifferenceChoices({});
    analyzeWith({ ...noAnswers, csv: next.csv, mapping: null, differenceChoices: {} });
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    if (file === undefined) {
      return;
    }
    setFileName(file.name);
    setSheets([]);
    setSheet(null);
    setAnalysis(null);
    setError(null);
    setResult(null);
    latestRequest.current += 1;
    const requestId = latestRequest.current;
    readImportFile(file).then(
      (read) => {
        const [first] = read;
        // Un autre fichier a été choisi pendant la lecture de celui-ci.
        if (requestId !== latestRequest.current || first === undefined) {
          return;
        }
        setSheets(read);
        openSheet(first);
      },
      (cause: unknown) => {
        if (requestId === latestRequest.current) {
          setError(cause instanceof Error ? cause.message : "Fichier illisible");
        }
      },
    );
  }

  return {
    fileName,
    sheetNames: sheets.map(({ name }) => name),
    sheetName: sheet?.name ?? null,
    analysis,
    mapping,
    answers,
    differenceChoices,
    result,
    error,
    // Une analyse en vol laisserait confirmer un aperçu périmé : le bouton est
    // désactivé le temps qu'elle revienne.
    canCommit:
      analysis !== null &&
      analysis.issues.length === 0 &&
      sheet !== null &&
      mapping !== null &&
      !analyzeMutation.isPending &&
      !commitMutation.isPending,
    isCommitting: commitMutation.isPending,
    chooseFile,
    chooseSheet: (name) => {
      const next = sheets.find((candidate) => candidate.name === name);
      if (next !== undefined) {
        openSheet(next);
      }
    },
    changeMapping: (next) => {
      if (sheet !== null) {
        setMapping(next);
        analyzeWith({ ...answers, csv: sheet.csv, mapping: next, differenceChoices });
      }
    },
    changeAnswers: (next) => {
      if (sheet !== null) {
        setAnswers(next);
        analyzeWith({ ...next, csv: sheet.csv, mapping, differenceChoices });
      }
    },
    changeDifferenceChoices: (next) => {
      if (sheet !== null) {
        setDifferenceChoices(next);
        analyzeWith({ ...answers, csv: sheet.csv, mapping, differenceChoices: next });
      }
    },
    commit: () => {
      if (sheet !== null && mapping !== null) {
        setError(null);
        commitMutation.mutate({
          ...answers,
          csv: sheet.csv,
          mapping,
          differenceChoices,
          fileName: journalNameOf(fileName, sheets.length > 1 ? sheet.name : null),
        });
      }
    },
  };
}

/** « reprise.xlsx — Contrats » ; 255 caractères au plus, la limite du contrat. */
function journalNameOf(fileName: string | null, sheetName: string | null): string | null {
  return fileName === null ? null : [fileName, sheetName ?? []].flat().join(" — ").slice(0, 255);
}
