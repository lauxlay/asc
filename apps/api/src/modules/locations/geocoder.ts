import type { AddressMatch, Site } from "@asc/domain";

/** Tout ce qui part vers l'extérieur (spec 019, R6) : rien d'autre de l'immeuble. */
export type PostalAddress = Pick<Site, "addressLine" | "postalCode" | "city">;

/** Port du service d'adresses (ADR-004). */
export interface Geocoder {
  /**
   * La meilleure réponse pour chaque adresse, dans le même ordre ; `null` si le
   * service n'a rien trouvé.
   *
   * @throws si le service ne répond pas correctement
   */
  locate(addresses: readonly PostalAddress[]): Promise<readonly (AddressMatch | null)[]>;
}
