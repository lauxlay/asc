import { describe, expect, it } from "vitest";
import { groupNearbyPins, type MapSite, mapPinsOf, worstMapStatus } from "./map-pins.js";

const lyon = { latitude: 45.7578, longitude: 4.832 };
const nextStreet = { latitude: 45.758, longitude: 4.8324 };
const paris = { latitude: 48.8566, longitude: 2.3522 };

const site = (id: string, overrides: Partial<MapSite> = {}): MapSite => ({
  id,
  location: { point: lyon, status: "placed" },
  units: [{ id: `${id}-u1`, status: "ok", point: null }],
  ...overrides,
});

describe("mapPinsOf", () => {
  it("donne au repère le pire état de ses appareils", () => {
    const [pin] = mapPinsOf([
      site("a", {
        units: [
          { id: "u1", status: "ok", point: null },
          { id: "u2", status: "overdue", point: null },
        ],
      }),
    ]);
    expect(pin).toMatchObject({ siteId: "a", unitIds: ["u1", "u2"], status: "overdue" });
  });

  it("donne son propre repère à un portail placé à part", () => {
    const pins = mapPinsOf([
      site("a", {
        units: [
          { id: "u1", status: "ok", point: null },
          { id: "gate", status: "overdue", point: nextStreet },
        ],
      }),
    ]);
    expect(pins).toEqual([
      { siteId: "a", unitIds: ["u1"], point: lyon, status: "ok", isDoubtful: false },
      { siteId: "a", unitIds: ["gate"], point: nextStreet, status: "overdue", isDoubtful: false },
    ]);
  });

  it("montre ce portail même si l'immeuble est introuvable", () => {
    const gate = { id: "gate", status: "ok" as const, point: nextStreet };
    expect(
      mapPinsOf([site("a", { location: { point: null, status: "not_found" }, units: [gate] })]),
    ).toHaveLength(1);
  });

  it("dit qu'une position est à vérifier, sauf celle d'un portail placé à la main", () => {
    const pins = mapPinsOf([
      site("a", {
        location: { point: lyon, status: "to_check" },
        units: [
          { id: "u1", status: "ok", point: null },
          { id: "gate", status: "ok", point: nextStreet },
        ],
      }),
    ]);
    expect(pins.map(({ isDoubtful }) => isDoubtful)).toEqual([true, false]);
  });

  it("garde un immeuble sans appareil, sans état", () => {
    expect(mapPinsOf([site("a", { units: [] })])).toMatchObject([{ unitIds: [], status: null }]);
  });
});

describe("groupNearbyPins", () => {
  const pins = mapPinsOf([
    site("a"),
    site("b", { location: { point: nextStreet, status: "placed" } }),
    site("c", {
      location: { point: paris, status: "placed" },
      units: [{ id: "c1", status: "due_soon", point: null }],
    }),
  ]);

  it("réunit les voisins vus de loin, et compte leurs appareils", () => {
    const groups = groupNearbyPins(pins, 6, 48);
    expect(groups.map(({ unitCount, status }) => [unitCount, status])).toEqual([
      [2, "ok"],
      [1, "due_soon"],
    ]);
    expect(groups[0]?.center.latitude).toBeCloseTo(45.7579, 5);
  });

  it("les sépare vus de près", () => {
    expect(groupNearbyPins(pins, 18, 48)).toHaveLength(3);
  });

  it("garde ensemble deux immeubles au même point, à tout zoom", () => {
    expect(groupNearbyPins(mapPinsOf([site("a"), site("b")]), 22, 48)).toHaveLength(1);
  });
});

it("« inconnu » passe avant « à jour »", () => {
  expect(worstMapStatus(["ok", "unknown"])).toBe("unknown");
  expect(worstMapStatus(["unknown", "due_soon"])).toBe("due_soon");
  expect(worstMapStatus([null])).toBeNull();
});
