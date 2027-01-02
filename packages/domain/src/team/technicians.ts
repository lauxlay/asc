import type { Id, Sector, Site, TeamMember } from "../entities.js";

/** Secteurs, et technicien d'un immeuble (spec 020, R3 et R4). */

/** Ce qu'il faut savoir d'une personne pour lui confier un OT. */
export type Assignable = Pick<TeamMember, "id" | "active" | "isFieldWorker" | "sectorIds">;

export const canBeAssigned = ({
  active,
  isFieldWorker,
}: Pick<TeamMember, "active" | "isFieldWorker">): boolean => active && isFieldWorker;

export interface TechnicianSuggestion {
  readonly technicianId: Id;
  /** `usual` : choisi pour l'immeuble ; `sector` : seul sur son secteur. */
  readonly reason: "usual" | "sector";
}

export function sectorOf(
  { postalCode }: Pick<Site, "postalCode">,
  sectors: readonly Sector[],
): Sector | null {
  return sectors.find(({ postalCodes }) => postalCodes.includes(postalCode)) ?? null;
}

/**
 * Rend la fonction qui propose un technicien pour un immeuble.
 *
 * En deux temps : le planning la pose pour des milliers de visites, et ne doit
 * parcourir l'équipe qu'une fois.
 */
export function technicianSuggester(
  team: readonly Assignable[],
  sectors: readonly Sector[],
): (site: Pick<Site, "postalCode" | "usualTechnicianId">) => TechnicianSuggestion | null {
  const available = team.filter(canBeAssigned);
  const availableIds = new Set(available.map(({ id }) => id));
  const onlyByPostalCode = new Map<string, Id>();
  for (const { id, postalCodes } of sectors) {
    const [only, ...others] = available.filter(({ sectorIds }) => sectorIds.includes(id));
    // À deux sur un secteur, on ne tire pas au sort.
    if (only !== undefined && others.length === 0) {
      for (const postalCode of postalCodes) {
        onlyByPostalCode.set(postalCode, only.id);
      }
    }
  }
  return ({ postalCode, usualTechnicianId }) => {
    if (usualTechnicianId !== null && availableIds.has(usualTechnicianId)) {
      return { technicianId: usualTechnicianId, reason: "usual" };
    }
    const technicianId = onlyByPostalCode.get(postalCode);
    return technicianId === undefined ? null : { technicianId, reason: "sector" };
  };
}

/** Codes postaux du parc encore sans secteur, et leur nombre d'immeubles (R3.3). */
export function postalCodesWithoutSector(
  sites: readonly Pick<Site, "postalCode" | "city">[],
  sectors: readonly Sector[],
): readonly { readonly postalCode: string; readonly city: string; readonly siteCount: number }[] {
  const covered = new Set(sectors.flatMap(({ postalCodes }) => postalCodes));
  const found = new Map<string, { postalCode: string; city: string; siteCount: number }>();
  for (const { postalCode, city } of sites) {
    if (covered.has(postalCode)) {
      continue;
    }
    const entry = found.get(postalCode) ?? { postalCode, city, siteCount: 0 };
    entry.siteCount += 1;
    found.set(postalCode, entry);
  }
  return [...found.values()].sort((left, right) => left.postalCode.localeCompare(right.postalCode));
}
