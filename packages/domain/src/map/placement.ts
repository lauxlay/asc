import type { Id, Site } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";

/**
 * Où se trouve un immeuble (spec 019). Fonctions pures : le service d'adresses
 * répond ailleurs, ici on décide ce que sa réponse vaut.
 */

export interface GeoPoint {
  readonly latitude: number;
  readonly longitude: number;
}

/** Position d'un immeuble, ou d'un appareil qui a la sienne. */
export interface Placement {
  /** Identifiant de l'immeuble ou de l'appareil. */
  readonly id: Id;
  readonly tenantId: Id;
  /** `null` = adresse introuvable. */
  readonly point: GeoPoint | null;
  readonly source: "address" | "manual";
  /** `false` = le service d'adresses est peu sûr (R2.3). */
  readonly reliable: boolean;
  /** Adresse de l'immeuble au moment du placement : changée depuis, elle périme la position. */
  readonly address: string;
  /** Adresse que le service a comprise, `null` si placé à la main ou introuvable. */
  readonly matchedAddress: string | null;
}

export const LOCATION_STATUSES = ["pending", "placed", "to_check", "not_found"] as const;
export type LocationStatus = (typeof LOCATION_STATUSES)[number];

export interface SiteLocation {
  readonly status: LocationStatus;
  /** `null` tant que l'immeuble est en attente ou introuvable. */
  readonly point: GeoPoint | null;
  readonly source: Placement["source"] | null;
  readonly matchedAddress: string | null;
}

/** Ce que le service d'adresses répond de mieux pour une adresse. */
export interface AddressMatch {
  readonly point: GeoPoint;
  /** De 0 à 1. */
  readonly score: number;
  /** `true` si le numéro a été trouvé, et pas seulement la rue ou la commune. */
  readonly isHouseNumber: boolean;
  readonly postalCode: string;
  readonly label: string;
}

/**
 * Seuils mesurés sur le service de l'IGN le 2027-01-02 (R2.2).
 *
 * Une rue qui n'existe pas y revient sous un autre nom avec jusqu'à 0,68 ; une
 * adresse abrégée mais juste obtient 0,81.
 */
export const RELIABLE_SCORE = 0.75;
export const USABLE_SCORE = 0.55;

type Address = Pick<Site, "addressLine" | "postalCode" | "city">;

export function addressOf({ addressLine, postalCode, city }: Address): string {
  return `${addressLine}, ${postalCode} ${city}`;
}

function isSameAddress(site: Address, placement: Placement): boolean {
  return normalizeSearchText(addressOf(site)) === normalizeSearchText(placement.address);
}

/** `true` si l'adresse reste à chercher. Un placement à la main ne se cherche plus (R3.2). */
export function needsLocating(site: Address, placement: Placement | undefined): boolean {
  return (
    placement === undefined || (placement.source === "address" && !isSameAddress(site, placement))
  );
}

export function locationOf(site: Address, placement: Placement | undefined): SiteLocation {
  if (placement === undefined || needsLocating(site, placement)) {
    return { status: "pending", point: null, source: null, matchedAddress: null };
  }
  const { point, source, reliable, matchedAddress } = placement;
  if (point === null) {
    return { status: "not_found", point, source, matchedAddress };
  }
  const isSure = source === "manual" ? isSameAddress(site, placement) : reliable;
  return { status: isSure ? "placed" : "to_check", point, source, matchedAddress };
}

/** Placement tiré de la réponse du service, `null` s'il n'a rien trouvé (R2). */
export function placementFromMatch(site: Site, match: AddressMatch | null): Placement {
  const usable = match !== null && match.score >= USABLE_SCORE ? match : null;
  return {
    id: site.id,
    tenantId: site.tenantId,
    point: usable?.point ?? null,
    source: "address",
    reliable:
      usable !== null &&
      usable.score >= RELIABLE_SCORE &&
      usable.isHouseNumber &&
      usable.postalCode === site.postalCode.trim() &&
      namesSameStreet(site.addressLine, usable.label),
    address: addressOf(site),
    matchedAddress: usable?.label ?? null,
  };
}

/**
 * `true` si chaque mot de la voie se retrouve dans la réponse.
 *
 * Le service complète les mots : « chemin du Vallon » lui revient « Chemin du
 * Vallombrey », bien noté. Les mots courts sont ignorés, pour accepter « av. »
 * ou « bd ».
 */
function namesSameStreet(addressLine: string, label: string): boolean {
  const found = new Set(wordsOf(label));
  return wordsOf(addressLine)
    .filter((word) => word.length >= 4)
    .every((word) => found.has(word));
}

function wordsOf(text: string): readonly string[] {
  return normalizeSearchText(text).split(/[^a-z0-9]+/);
}

/** Placement à la main d'un immeuble, ou d'un de ses appareils (`id`). */
export function manualPlacement(site: Site, id: Id, point: GeoPoint): Placement {
  return {
    id,
    tenantId: site.tenantId,
    point,
    source: "manual",
    reliable: true,
    address: addressOf(site),
    matchedAddress: null,
  };
}
