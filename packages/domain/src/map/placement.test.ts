import { describe, expect, it } from "vitest";
import type { Site } from "../entities.js";
import {
  type AddressMatch,
  locationOf,
  manualPlacement,
  needsLocating,
  placementFromMatch,
} from "./placement.js";

const site: Site = {
  id: "site-1",
  tenantId: "tenant-a",
  customerId: null,
  name: "Résidence de la Comédie",
  addressLine: "1 place de la Comédie",
  postalCode: "69001",
  city: "Lyon",
  accessInfo: "Code 1234",
  usualTechnicianId: null,
  originRefs: [],
};

const point = { latitude: 45.767808, longitude: 4.836 };

/** Réponses réelles du service, relevées le 2027-01-02. */
const match = (overrides: Partial<AddressMatch> = {}): AddressMatch => ({
  point,
  score: 0.95,
  isHouseNumber: true,
  postalCode: "69001",
  label: "1 Place de la Comédie 69001 Lyon",
  ...overrides,
});

const statusOf = (answer: AddressMatch | null, of: Site = site) =>
  locationOf(of, placementFromMatch(of, answer)).status;

describe("réponse du service d'adresses (R2)", () => {
  it("place un numéro trouvé dans le bon code postal", () => {
    expect(statusOf(match())).toBe("placed");
    expect(statusOf(match({ score: 0.81 }))).toBe("placed");
  });

  it("se méfie d'une autre rue au même numéro", () => {
    const answer = match({ score: 0.68, label: "8 Rue de la Marne 69100 Villeurbanne" });
    expect(locationOf(site, placementFromMatch(site, answer))).toEqual({
      status: "to_check",
      point,
      source: "address",
      matchedAddress: "8 Rue de la Marne 69100 Villeurbanne",
    });
  });

  it("se méfie d'un mot complété, même bien noté", () => {
    const villa = { ...site, addressLine: "18 chemin du Vallon", postalCode: "69130" };
    const answer = { score: 0.8, postalCode: "69130" };
    expect(
      statusOf(match({ ...answer, label: "18 Chemin du Vallombrey 69130 Écully" }), villa),
    ).toBe("to_check");
    expect(statusOf(match({ ...answer, label: "18 Chemin du Vallon 69130 Écully" }), villa)).toBe(
      "placed",
    );
  });

  it("accepte une abréviation et une rue sans ses accents", () => {
    const short = { ...site, addressLine: "12 av. Jean Jaures", postalCode: "69007" };
    const label = "12 Avenue Jean Jaurès 69007 Lyon";
    expect(statusOf(match({ score: 0.81, postalCode: "69007", label }), short)).toBe("placed");
  });

  it("se méfie d'une rue sans son numéro, même bien notée", () => {
    expect(statusOf(match({ score: 0.97, isHouseNumber: false }))).toBe("to_check");
  });

  it("se méfie d'un autre code postal, même bien noté", () => {
    expect(statusOf(match({ score: 0.77, postalCode: "69002" }))).toBe("to_check");
  });

  it("n'invente pas de position", () => {
    expect(statusOf(null)).toBe("not_found");
    expect(statusOf(match({ score: 0.54 }))).toBe("not_found");
  });

  it("ne garde ni le nom ni le code d'accès", () => {
    expect(JSON.stringify(placementFromMatch(site, match()))).not.toMatch(/Résidence|1234/);
  });
});

describe("adresse changée depuis", () => {
  const moved = { ...site, addressLine: "3 place de la Comédie" };

  it("périme une position calculée", () => {
    const placement = placementFromMatch(site, match());
    expect(needsLocating(moved, placement)).toBe(true);
    expect(locationOf(moved, placement)).toMatchObject({ status: "pending", point: null });
  });

  it("garde une position placée à la main, à vérifier", () => {
    const placement = manualPlacement(site, site.id, point);
    expect(locationOf(site, placement).status).toBe("placed");
    expect(needsLocating(moved, placement)).toBe(false);
    expect(locationOf(moved, placement)).toMatchObject({ status: "to_check", point });
  });

  it("ne compte pas un accent, une casse ou un espace", () => {
    const rewritten = { ...site, addressLine: "1  PLACE de la comedie" };
    expect(needsLocating(rewritten, placementFromMatch(site, match()))).toBe(false);
  });

  it("relance la recherche d'une adresse introuvable, une fois corrigée", () => {
    const placement = placementFromMatch(site, null);
    expect(needsLocating(site, placement)).toBe(false);
    expect(needsLocating(moved, placement)).toBe(true);
  });
});

it("un immeuble jamais cherché est en attente", () => {
  expect(needsLocating(site, undefined)).toBe(true);
  expect(locationOf(site, undefined).status).toBe("pending");
});
