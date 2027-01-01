import type { EquipmentType } from "@asc/domain";
import { ArrowUpDown, CircleHelp, Fence, type LucideIcon } from "lucide-react";
import { EQUIPMENT_TYPE_LABELS } from "@/lib/equipment-labels";

const ICONS: Readonly<Record<EquipmentType, LucideIcon>> = {
  elevator: ArrowUpDown,
  gate: Fence,
};

/** Pictogramme seul, décoratif : le texte voisin dit toujours de quoi il s'agit. */
export function EquipmentIcon({
  type,
  className,
}: {
  type: EquipmentType | null;
  className?: string;
}): React.JSX.Element {
  const Icon = type === null ? CircleHelp : ICONS[type];
  return <Icon aria-hidden="true" className={className} />;
}

/** Type d'un appareil : l'icône se repère en balayant une liste, le mot lève le doute. */
export function EquipmentLabel({ type }: { type: EquipmentType }): React.JSX.Element {
  return (
    <span className="inline-flex items-center gap-1.5 align-bottom whitespace-nowrap">
      <EquipmentIcon type={type} className="size-4 shrink-0" />
      {EQUIPMENT_TYPE_LABELS[type]}
    </span>
  );
}
