import { describe, expect, it } from "vitest";
import { areCloseNames, nameSignatureOf } from "./customer-names.js";

/** Spec 015, R4 — ce qu'est un nom proche. */

function close(left: string, right: string): boolean {
  const forward = areCloseNames(nameSignatureOf(left), nameSignatureOf(right));
  // La ressemblance ne dépend pas de l'ordre des lignes du fichier.
  expect(areCloseNames(nameSignatureOf(right), nameSignatureOf(left))).toBe(forward);
  return forward;
}

describe("noms proches", () => {
  it.each([
    ["Cabinet Dupont", "Dupont SARL"],
    ["CABINET DUPONT", "cabinet dupont"],
    ["Cabinet Dupont", "Cabinet Dupond"],
    ["Foncia", "Foncia Lyon"],
    ["Copropriété Les Tilleuls", "SDC Résidence les Tilleuls"],
    ["Immobilière Saint-Étienne", "Saint Etienne Gestion"],
    ["Nexity Villeurbanne", "Nexiti Vileurbanne"],
  ])("« %s » et « %s » se ressemblent", (left, right) => {
    expect(close(left, right)).toBe(true);
  });

  it.each([
    ["Foncia Lyon", "Foncia Grenoble"],
    ["Cabinet Dupont", "Cabinet Martin"],
    ["Copropriété 12 rue des Lilas", "Copropriété 14 rue des Lilas"],
    ["Syndic Roy", "Syndic Ray"],
    ["Cabinet Dupont", "Cabinet"],
    ["Cabinet Dupont", "..."],
  ])("« %s » et « %s » sont deux clients", (left, right) => {
    expect(close(left, right)).toBe(false);
  });
});
