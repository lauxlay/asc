import type { Id, Site, Unit } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";

/** Plusieurs références dans une cellule (spec 016, R2.3). */
const SEVERAL = /[,;+\r\n]+/;

/** Appareils trouvés, ou la raison de l'échec. */
export type UnitLookup =
  | { readonly units: readonly Unit[] }
  | { readonly units: null; readonly problem: string };

/**
 * Retrouve les appareils qu'une ligne de contrat désigne (spec 016, R3).
 *
 * Rien n'est deviné : une référence inconnue, ou qui désigne plusieurs fiches,
 * est une erreur.
 */
export class UnitFinder {
  readonly #siteById: ReadonlyMap<Id, Site>;
  readonly #sitesByRef: ReadonlyMap<string, readonly Site[]>;
  readonly #sitesByName: ReadonlyMap<string, readonly Site[]>;
  readonly #unitsByRef: ReadonlyMap<string, readonly Unit[]>;
  readonly #unitsByMark: ReadonlyMap<string, readonly Unit[]>;
  readonly #unitsBySite: ReadonlyMap<string, readonly Unit[]>;

  constructor(units: readonly Unit[], sites: readonly Site[]) {
    this.#siteById = new Map(sites.map((site) => [site.id, site]));
    this.#sitesByRef = indexBy(sites, (site) => site.originRefs.map(normalizeSearchText));
    this.#sitesByName = indexBy(sites, (site) => [normalizeSearchText(site.name)]);
    this.#unitsByRef = indexBy(units, (unit) => unit.originRefs.map(normalizeSearchText));
    this.#unitsByMark = indexBy(units, (unit) => [normalizeSearchText(unit.reference)]);
    this.#unitsBySite = indexBy(units, (unit) => [unit.siteId]);
  }

  /** « Ascenseur A (Résidence du Lac) » : le repère seul ne situe rien. */
  labelOf(unit: Unit): string {
    return `${unit.reference} (${this.#siteById.get(unit.siteId)?.name ?? "immeuble inconnu"})`;
  }

  find(unitCell: string, siteCell: string): UnitLookup {
    if (unitCell === "") {
      return siteCell === "" ? { units: [] } : this.#unitsOfSites(siteCell);
    }
    // Une référence peut contenir le séparateur : la cellule entière d'abord.
    const whole = this.#unit(unitCell, siteCell);
    const parts = partsOf(unitCell);
    return whole.units !== null || parts.length < 2
      ? whole
      : merged(parts.map((part) => this.#unit(part, siteCell)));
  }

  #unit(ref: string, siteCell: string): UnitLookup {
    const key = normalizeSearchText(ref);
    const byRef = this.#unitsByRef.get(key) ?? [];
    const found = byRef.length > 0 ? byRef : (this.#unitsByMark.get(key) ?? []);
    if (found.length === 0) {
      return failed(
        `Appareil « ${ref} » introuvable : importez d'abord les immeubles et appareils`,
      );
    }

    const siteIds = new Set((siteCell === "" ? [] : this.#sites(siteCell)).map((site) => site.id));
    const inSite = siteIds.size === 0 ? found : found.filter((unit) => siteIds.has(unit.siteId));
    if (inSite.length === 0) {
      return failed(`L'appareil « ${ref} » n'est pas dans l'immeuble « ${siteCell} »`);
    }
    return inSite.length === 1
      ? { units: inSite }
      : failed(
          `« ${ref} » désigne ${inSite.length} appareils : utilisez leur ancienne référence, ou ajoutez celle de l'immeuble`,
        );
  }

  #unitsOfSites(siteCell: string): UnitLookup {
    const whole = this.#unitsOfSite(siteCell);
    const parts = partsOf(siteCell);
    return whole.units !== null || parts.length < 2
      ? whole
      : merged(parts.map((part) => this.#unitsOfSite(part)));
  }

  #unitsOfSite(ref: string): UnitLookup {
    const sites = this.#sites(ref);
    const [site] = sites;
    if (site === undefined) {
      return failed(
        `Immeuble « ${ref} » introuvable : importez d'abord les immeubles et appareils`,
      );
    }
    if (sites.length > 1) {
      return failed(
        `« ${ref} » désigne ${sites.length} immeubles : utilisez leur ancienne référence`,
      );
    }
    const units = this.#unitsBySite.get(site.id) ?? [];
    return units.length === 0 ? failed(`L'immeuble « ${ref} » n'a aucun appareil`) : { units };
  }

  #sites(ref: string): readonly Site[] {
    const key = normalizeSearchText(ref);
    return this.#sitesByRef.get(key) ?? this.#sitesByName.get(key) ?? [];
  }
}

function failed(problem: string): UnitLookup {
  return { units: null, problem };
}

function partsOf(cell: string): readonly string[] {
  return cell
    .split(SEVERAL)
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

/** Le premier échec l'emporte : une ligne à moitié comprise n'est pas reprise. */
function merged(lookups: readonly UnitLookup[]): UnitLookup {
  const units: Unit[] = [];
  for (const lookup of lookups) {
    if (lookup.units === null) {
      return lookup;
    }
    units.push(...lookup.units);
  }
  return { units };
}

function indexBy<Item>(
  items: readonly Item[],
  keysOf: (item: Item) => readonly string[],
): ReadonlyMap<string, readonly Item[]> {
  const index = new Map<string, Item[]>();
  for (const item of items) {
    for (const key of new Set(keysOf(item))) {
      const known = index.get(key);
      if (known === undefined) {
        index.set(key, [item]);
      } else {
        known.push(item);
      }
    }
  }
  return index;
}
