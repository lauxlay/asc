import type { ComplianceQuery, ComplianceRow } from "@asc/contracts";
import { EQUIPMENT_TYPES, type EquipmentType } from "@asc/domain";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { EquipmentLabel } from "@/components/equipment-label";
import { Button } from "@/components/ui/button";
import { getCompliance } from "@/lib/api-client";
import { useSession } from "@/lib/auth";
import { DEADLINE_KIND_LABELS } from "@/lib/contract-labels";
import { formatDate } from "@/lib/dates";
import { EQUIPMENT_TYPE_PLURAL_LABELS } from "@/lib/equipment-labels";

/**
 * Tableau de conformité du parc (spec 006).
 *
 * L'écran que le dispatcher ouvre le lundi matin : « qu'est-ce qui est en
 * retard ? ». Une ligne par **appareil**, jamais par échéance — un appareil
 * sans contrat ni date connue doit rester visible, sinon les plus
 * problématiques passeraient pour conformes.
 */

type Filter = ComplianceQuery["status"];

const ROW_STATUS_LABELS: Readonly<Record<ComplianceRow["status"], string>> = {
  overdue: "En retard",
  due_soon: "Bientôt due",
  ok: "À jour",
  unknown: "Inconnu",
};

/** Le rouge du retard est la seule couleur métier : c'est l'alerte réglementaire. */
const ROW_STATUS_CLASS: Readonly<Record<ComplianceRow["status"], string>> = {
  overdue: "font-medium text-[var(--color-destructive)]",
  due_soon: "font-medium",
  ok: "text-[var(--color-muted-foreground)]",
  unknown: "text-[var(--color-muted-foreground)] italic",
};

export function CompliancePage(): React.JSX.Element {
  const session = useSession();
  const token = session?.accessToken ?? "";
  const [filter, setFilter] = useState<Filter>(undefined);
  const [equipmentType, setEquipmentType] = useState<EquipmentType | undefined>(undefined);

  const { data, isPending, error } = useQuery({
    queryKey: ["compliance", filter ?? "all", equipmentType ?? "all"],
    queryFn: () => getCompliance(token, { status: filter, equipmentType }),
    // Le planning lit la même donnée : sans cela, l'écran rouvrirait sur sa copie
    // et tairait un appareil qu'on vient de créer.
    staleTime: 0,
    enabled: token !== "",
    placeholderData: keepPreviousData,
  });

  const counters: readonly { key: Filter; label: string; value: number; accent: boolean }[] =
    data === undefined
      ? []
      : [
          { key: "overdue", label: "En retard", value: data.summary.overdue, accent: true },
          { key: "due_soon", label: "Bientôt dues", value: data.summary.dueSoon, accent: false },
          { key: "ok", label: "À jour", value: data.summary.ok, accent: false },
          { key: "unknown", label: "Inconnu", value: data.summary.unknown, accent: false },
          {
            key: "without_contract",
            label: "Sans contrat",
            value: data.summary.withoutContract,
            accent: false,
          },
        ];

  return (
    <section className="space-y-6">
      <div>
        <h1>Conformité</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]">
          {data === undefined
            ? "Échéances réglementaires du parc."
            : `${data.summary.total} appareils, situation au ${formatDate(data.evaluatedOn)}.`}
        </p>
      </div>

      {error !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error.message}
        </p>
      )}

      {/* Le type choisit le périmètre, le statut filtre dedans : deux rangées
          distinctes, parce que les compteurs ne suivent que la première. */}
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Type d'appareil</legend>
        {[undefined, ...EQUIPMENT_TYPES].map((type) => (
          <Button
            key={type ?? "all"}
            type="button"
            variant={equipmentType === type ? "selected" : "outline"}
            size="sm"
            aria-pressed={equipmentType === type}
            onClick={() => setEquipmentType(type)}
          >
            {type === undefined ? "Tous les appareils" : EQUIPMENT_TYPE_PLURAL_LABELS[type]}
          </Button>
        ))}
      </fieldset>

      {counters.length > 0 && (
        <div data-testid="compliance-counters" className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={filter === undefined ? "selected" : "outline"}
            size="sm"
            onClick={() => setFilter(undefined)}
          >
            Tout ({data?.summary.total ?? 0})
          </Button>
          {counters.map((counter) => (
            <Button
              key={counter.key}
              type="button"
              variant={filter === counter.key ? "selected" : "outline"}
              size="sm"
              className={
                counter.accent && counter.value > 0 && filter !== counter.key
                  ? "text-[var(--color-destructive)]"
                  : undefined
              }
              onClick={() => setFilter(counter.key)}
            >
              {counter.label} ({counter.value})
            </Button>
          ))}
        </div>
      )}

      {isPending && <p className="text-sm text-[var(--color-muted-foreground)]">Chargement…</p>}

      {data !== undefined &&
        (data.items.length === 0 ? (
          <p
            data-testid="compliance-empty"
            className="text-sm text-[var(--color-muted-foreground)]"
          >
            {data.summary.total === 0
              ? "Aucun appareil dans le parc."
              : "Aucun appareil dans cette catégorie."}
          </p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-[var(--color-muted-foreground)]">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Appareil</th>
                  <th className="py-2.5 pr-4 font-medium">Type</th>
                  <th className="py-2.5 pr-4 font-medium">Immeuble</th>
                  <th className="py-2.5 pr-4 font-medium">Contrat</th>
                  <th className="py-2.5 pr-4 font-medium">Dernière visite</th>
                  <th className="py-2.5 pr-4 font-medium">Prochaine visite</th>
                  <th className="py-2.5 pr-4 font-medium">Quinquennal</th>
                  <th className="py-2.5 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody data-testid="compliance-rows">
                {data.items.map((row) => (
                  <tr key={row.unitId} className="border-t border-[var(--color-border)]">
                    <td className="py-2.5 pr-4">{row.unitReference}</td>
                    <td className="py-2.5 pr-4 text-[var(--color-muted-foreground)]">
                      <EquipmentLabel type={row.equipmentType} />
                    </td>
                    <td className="py-2.5 pr-4">
                      <Link
                        to="/sites/$siteId"
                        params={{ siteId: row.siteId }}
                        className="hover:underline"
                      >
                        {row.siteName}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-4">
                      {row.contractId === null ? (
                        <span className="text-[var(--color-destructive)]">Aucun</span>
                      ) : (
                        <Link
                          to="/contrats/$contractId"
                          params={{ contractId: row.contractId }}
                          className="hover:underline"
                        >
                          {row.contractReference}
                        </Link>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-[var(--color-muted-foreground)]">
                      {row.lastVisitOn === null ? "Inconnue" : formatDate(row.lastVisitOn)}
                    </td>
                    <td className="py-2.5 pr-4">
                      {row.visit === null ? "—" : formatDate(row.visit.dueOn)}
                      {row.visit !== null && (
                        <span className="sr-only"> {DEADLINE_KIND_LABELS[row.visit.kind]}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4">
                      {row.inspectionRequired ? (
                        row.inspection === null ? (
                          "—"
                        ) : (
                          formatDate(row.inspection.dueOn)
                        )
                      ) : (
                        <span className="text-[var(--color-muted-foreground)]">Sans objet</span>
                      )}
                    </td>
                    <td className={`py-2.5 ${ROW_STATUS_CLASS[row.status]}`}>
                      {ROW_STATUS_LABELS[row.status]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </section>
  );
}
