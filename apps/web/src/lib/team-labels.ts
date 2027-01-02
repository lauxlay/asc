import type { UserResponse } from "@asc/contracts";
import {
  type Qualification,
  type QualificationStatus,
  USER_ROLES,
  type UserRole,
} from "@asc/domain";
import { formatDate } from "@/lib/dates";

/** Libellés de l'équipe (spec 020). */

export const ROLE_LABELS: Readonly<Record<UserRole, string>> = {
  admin: "Administrateur",
  dispatcher: "Dispatcher",
  technician: "Technicien",
  accountant: "Comptable",
};

export const roleOf = (value: string): UserRole =>
  USER_ROLES.find((role) => role === value) ?? "technician";

const STATUS_LABELS: Readonly<Record<QualificationStatus, string | null>> = {
  expired: "périmée",
  to_renew: "à renouveler",
  valid: null,
  undated: null,
};

/** « H1V, à renouveler, valable jusqu'au 31 janv. 2027 » */
export function qualificationText(
  { name, expiresOn }: Qualification,
  status: QualificationStatus,
): string {
  return [
    name,
    STATUS_LABELS[status] ?? [],
    expiresOn === null ? "sans date de fin" : `valable jusqu'au ${formatDate(expiresOn)}`,
  ]
    .flat()
    .join(", ");
}

/** Un compte désactivé, une personne sans compte : deux choses différentes. */
export function memberStateLabel({ active, hasAccount }: UserResponse): string {
  if (!active) {
    return "Désactivé";
  }
  return hasAccount ? "Actif" : "Sans compte";
}
