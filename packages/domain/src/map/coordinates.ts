import type { GeoPoint } from "./placement.js";

const COORDINATES = /^(-?\d{1,3}(?:[.,]\d+)?)\s*[;,\s]\s*(-?\d{1,3}(?:[.,]\d+)?)$/;

/**
 * Lit « latitude, longitude » comme les cartes en ligne les copient, avec point
 * ou virgule décimale. `null` si ce n'est pas un point du globe.
 */
export function parseCoordinates(text: string): GeoPoint | null {
  const found = COORDINATES.exec(text.trim());
  if (found === null) {
    return null;
  }
  const [latitude, longitude] = found.slice(1).map((part) => Number(part.replace(",", ".")));
  return latitude === undefined ||
    longitude === undefined ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
    ? null
    : { latitude, longitude };
}

/** Cinq décimales : un mètre près. */
export function formatCoordinates({ latitude, longitude }: GeoPoint): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}
