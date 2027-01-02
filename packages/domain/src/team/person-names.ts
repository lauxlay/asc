import type { Id, TeamMember } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";
import { canBeAssigned } from "./technicians.js";

/** « VIDAL Marc » et « Marc Vidal » sont la même personne (spec 020, R6.5). */
export function personKeyOf(name: string): string {
  return normalizeSearchText(name).split(" ").sort().join(" ");
}

export type TechnicianLookup =
  | { readonly id: Id }
  | { readonly id: null; readonly problem: string };

/** Retrouve le technicien qu'un fichier nomme, par son nom ou son matricule (R7). */
export class TechnicianFinder {
  readonly #byKey = new Map<string, Set<TeamMember>>();

  constructor(team: readonly TeamMember[]) {
    for (const member of team) {
      for (const key of [member.name, ...member.originRefs].map(personKeyOf)) {
        this.#byKey.set(key, (this.#byKey.get(key) ?? new Set()).add(member));
      }
    }
  }

  find(written: string): TechnicianLookup {
    const found = [...(this.#byKey.get(personKeyOf(written)) ?? [])];
    const [only, ...others] = found.filter(canBeAssigned);
    if (only !== undefined && others.length === 0) {
      return { id: only.id };
    }
    return {
      id: null,
      problem:
        found.length === 0
          ? `Technicien « ${written} » inconnu : importez l'équipe, puis redéposez ce fichier`
          : only === undefined
            ? `« ${written} » n'intervient plus sur le terrain`
            : `Plusieurs techniciens s'appellent « ${written} » : utilisez leur matricule`,
    };
  }
}
