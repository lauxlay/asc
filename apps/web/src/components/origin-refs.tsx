/** Références de la fiche dans l'ancien logiciel (spec 015). Rien si elle est née ici. */
export function OriginRefs({ refs }: { refs: readonly string[] }): React.JSX.Element | null {
  if (refs.length === 0) {
    return null;
  }
  return (
    <p data-testid="origin-refs" className="text-sm text-[var(--color-muted-foreground)]">
      {refs.length === 1 ? "Ancienne référence" : "Anciennes références"} : {refs.join(", ")}
    </p>
  );
}
