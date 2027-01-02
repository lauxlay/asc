import { useState } from "react";
import { ContractImportPanel } from "@/components/import/contract-import-panel";
import { CustomerImportPanel } from "@/components/import/customer-import-panel";
import { ImportHistoryPanel } from "@/components/import/import-history-panel";
import { ParcImportPanel } from "@/components/import/parc-import-panel";
import { TeamImportPanel } from "@/components/import/team-import-panel";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth";

const TABS = [
  {
    id: "team",
    label: "Équipe",
    help: "Une ligne par personne, ou par habilitation. Importez l'équipe avant les immeubles : leur technicien habituel sera reconnu.",
  },
  {
    id: "customers",
    label: "Clients et contacts",
    help: "Une ligne par client, ou par contact s'il en a plusieurs.",
  },
  {
    id: "parc",
    label: "Immeubles et appareils",
    help: "Une ligne par appareil. Son client, son gardien et son code d'accès peuvent être sur la même ligne.",
  },
  {
    id: "contracts",
    label: "Contrats",
    help: "Une ligne par contrat, ou par appareil couvert. Importez d'abord les immeubles et appareils.",
  },
  {
    id: "history",
    label: "Historique",
    help: "Un import s'annule tant que rien n'a servi : ni fiche modifiée, ni visite planifiée.",
  },
] as const;

type TabId = (typeof TABS)[number]["id"];

/**
 * Reprise des données d'un ancien outil (specs 004, 015, 016, 017 et 020).
 *
 * L'équipe d'abord, les contrats en dernier ; un fichier unique se dépose dans
 * chaque onglet, et un classeur laisse choisir sa feuille.
 */
export function ImportPage(): React.JSX.Element {
  const session = useSession();
  const token = session?.accessToken ?? "";
  const [selected, setSelected] = useState<TabId>("parc");

  return (
    <section className="space-y-6">
      <div>
        <h1>Importer un parc</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]">
          Un fichier Excel ou CSV, sorti de votre ancien logiciel. Rien n'est importé avant votre
          confirmation.
        </p>
      </div>

      <div role="tablist" aria-label="Import" className="flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <Button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={tab.id === selected}
            aria-controls="import-panel"
            variant={tab.id === selected ? "selected" : "outline"}
            onClick={() => setSelected(tab.id)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      <div role="tabpanel" id="import-panel" aria-labelledby={`tab-${selected}`}>
        <p className="mb-6 text-sm text-[var(--color-muted-foreground)]">
          {TABS.find((tab) => tab.id === selected)?.help}
        </p>
        {selected === "customers" && <CustomerImportPanel token={token} />}
        {selected === "parc" && <ParcImportPanel token={token} />}
        {selected === "team" && <TeamImportPanel token={token} />}
        {selected === "contracts" && <ContractImportPanel token={token} />}
        {selected === "history" && <ImportHistoryPanel token={token} />}
      </div>
    </section>
  );
}
