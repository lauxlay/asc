import type { EquipmentType } from "@asc/domain";

/** Libellés français des types d'équipement (spec 011). */
export const EQUIPMENT_TYPE_LABELS: Readonly<Record<EquipmentType, string>> = {
  elevator: "Ascenseur",
  gate: "Portail",
};

export const EQUIPMENT_TYPE_PLURAL_LABELS: Readonly<Record<EquipmentType, string>> = {
  elevator: "Ascenseurs",
  gate: "Portails",
};

/** Exemples de repère et de panne, pour montrer la forme attendue. */
export const EQUIPMENT_EXAMPLES: Readonly<
  Record<EquipmentType, { readonly reference: string; readonly breakdown: string }>
> = {
  elevator: { reference: "Ascenseur A", breakdown: "Cabine bloquée au 3e" },
  gate: { reference: "Portail parking", breakdown: "Portail bloqué ouvert" },
};
