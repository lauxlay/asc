import type { AnalyzeImportResponse, ImportIssue } from "@asc/contracts";
import { type CustomerAnswers, NO_CUSTOMER_ANSWERS } from "@asc/domain";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, useRef, useState } from "react";
import { ApiError } from "@/lib/api-client";
import { readCsvFile } from "@/lib/read-csv-file";

/** Ce que les deux analyses d'import ont en commun (specs 004 et 015). */
export interface CsvAnalysis<Mapping> {
  readonly headers: readonly string[];
  readonly mapping: Mapping;
  readonly customerMatches: AnalyzeImportResponse["customerMatches"];
  readonly untypedCustomerCount: number;
  readonly issues: ImportIssue[];
  readonly notices: ImportIssue[];
}

/** Fichier, correspondance et réponses : tout ce que le serveur doit relire. */
export interface ImportRequest<Mapping> extends CustomerAnswers {
  readonly csv: string;
  readonly mapping: Mapping;
}

export interface CsvImport<Mapping, Analysis, Result> {
  readonly fileName: string | null;
  readonly analysis: Analysis | null;
  readonly mapping: Mapping | null;
  readonly answers: CustomerAnswers;
  readonly result: Result | null;
  readonly error: string | null;
  readonly canCommit: boolean;
  readonly isCommitting: boolean;
  readonly chooseFile: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly changeMapping: (mapping: Mapping) => void;
  readonly changeAnswers: (answers: CustomerAnswers) => void;
  readonly commit: () => void;
}

/**
 * Import en deux temps : on analyse et on montre, puis l'utilisateur confirme.
 * Le fichier reste dans le navigateur entre les deux — le serveur ne garde
 * aucun état d'import.
 */
export function useCsvImport<Mapping, Analysis extends CsvAnalysis<Mapping>, Result>({
  analyze,
  commit,
}: {
  analyze: (request: ImportRequest<Mapping | null>) => Promise<Analysis>;
  commit: (request: ImportRequest<Mapping>) => Promise<Result>;
}): CsvImport<Mapping, Analysis, Result> {
  const queryClient = useQueryClient();
  const [fileName, setFileName] = useState<string | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  /**
   * Correspondance et réponses en cours d'édition.
   *
   * Elles vivent ici et pas dans la réponse d'analyse : sans quoi deux
   * changements rapprochés partiraient tous deux de la dernière réponse reçue,
   * et le premier serait perdu.
   */
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [answers, setAnswers] = useState<CustomerAnswers>(NO_CUSTOMER_ANSWERS);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Rang de la dernière analyse demandée, pour ignorer les réponses dépassées. */
  const latestRequest = useRef(0);

  const analyzeMutation = useMutation({
    mutationFn: async ({
      request,
      requestId,
    }: {
      request: ImportRequest<Mapping | null>;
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
    onError: (cause: unknown) => {
      setAnalysis(null);
      setError(cause instanceof Error ? cause.message : "Analyse impossible");
    },
  });

  function analyzeWith(request: ImportRequest<Mapping | null>): void {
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

  function chooseFile(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    if (file === undefined) {
      return;
    }
    setFileName(file.name);
    setError(null);
    setResult(null);
    setMapping(null);
    setAnswers(NO_CUSTOMER_ANSWERS);
    void readCsvFile(file).then((text) => {
      setCsv(text);
      analyzeWith({ csv: text, mapping: null, ...NO_CUSTOMER_ANSWERS });
    });
  }

  return {
    fileName,
    analysis,
    mapping,
    answers,
    result,
    error,
    // Une analyse en vol laisserait confirmer un aperçu périmé : le bouton est
    // désactivé le temps qu'elle revienne.
    canCommit:
      analysis !== null &&
      analysis.issues.length === 0 &&
      csv !== null &&
      mapping !== null &&
      !analyzeMutation.isPending &&
      !commitMutation.isPending,
    isCommitting: commitMutation.isPending,
    chooseFile,
    changeMapping: (next) => {
      if (csv !== null) {
        setMapping(next);
        analyzeWith({ csv, mapping: next, ...answers });
      }
    },
    changeAnswers: (next) => {
      if (csv !== null) {
        setAnswers(next);
        analyzeWith({ csv, mapping, ...next });
      }
    },
    commit: () => {
      if (csv !== null && mapping !== null) {
        setError(null);
        commitMutation.mutate({ csv, mapping, ...answers });
      }
    },
  };
}
