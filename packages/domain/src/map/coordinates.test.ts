import { describe, expect, it } from "vitest";
import { formatCoordinates, parseCoordinates } from "./coordinates.js";

describe("parseCoordinates", () => {
  const lyon = { latitude: 45.7678, longitude: 4.836 };

  it.each([
    "45.7678, 4.836",
    "45.7678,4.836",
    " 45.7678 4.836 ",
    "45,7678 ; 4,836",
    "45,7678, 4,836",
  ])("lit « %s »", (text) => {
    expect(parseCoordinates(text)).toEqual(lyon);
  });

  it("lit un point à l'ouest ou au sud", () => {
    expect(parseCoordinates("-21.1, -4.48")).toEqual({ latitude: -21.1, longitude: -4.48 });
  });

  it.each(["", "45.7678", "12 rue des Lilas", "95, 4", "45, 190", "45.7, 4.8, 3"])(
    "refuse « %s »",
    (text) => {
      expect(parseCoordinates(text)).toBeNull();
    },
  );

  it("relit ce que formatCoordinates écrit", () => {
    expect(parseCoordinates(formatCoordinates(lyon))).toEqual(lyon);
  });
});
