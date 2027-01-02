import { useState } from "react";
import { CustomerImportPanel } from "@/components/import/customer-import-panel";
import { ParcImportPanel } from "@/components/import/parc-import-panel";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth";

const TABS = [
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
] as const;

type TabId = (typeof TABS)[number]["id"];

/**
 * Reprise des données d'un ancien outil (specs 004 et 015).
 *
 * Deux fichiers, dans l'ordre qu'on veut ; un fichier unique se dépose dans les
 * deux onglets.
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
          Un fichier CSV, enregistré depuis Excel ou votre ancien logiciel. Rien n'est importé avant
          votre confirmation.
        </p>
      </div>

      <div role="tablist" aria-label="Contenu du fichier" className="flex flex-wrap gap-2">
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
        {selected === "customers" ? (
          <CustomerImportPanel token={token} />
        ) : (
          <ParcImportPanel token={token} />
        )}
      </div>
    </section>
  );
}
