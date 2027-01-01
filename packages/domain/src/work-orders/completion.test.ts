import { describe, expect, it } from "vitest";
import { isoDate } from "../date/iso-date.js";
import { completionDateOf, completionRefusal } from "./completion.js";

/** Spec 014, R1 — clôturer une visite demande sa date. */

const TODAY = isoDate("2026-02-10");
const YESTERDAY = isoDate("2026-02-09");

const open = { type: "visit", status: "in_progress", completedOn: null } as const;
const closed = { type: "visit", status: "done", completedOn: null } as const;

describe("completionRefusal", () => {
  it("accepte aujourd'hui et le passé, jamais le futur", () => {
    expect(completionRefusal(closed, TODAY, TODAY)).toBeNull();
    expect(completionRefusal(closed, YESTERDAY, TODAY)).toBeNull();
    expect(completionRefusal(closed, isoDate("2026-02-11"), TODAY)).toBe("future");
  });

  it("refuse de dater autre chose qu'une visite clôturée", () => {
    expect(completionRefusal({ ...closed, type: "breakdown" }, TODAY, TODAY)).toBe("not_a_visit");
    expect(completionRefusal(open, TODAY, TODAY)).toBe("not_done");
  });
});

describe("completionDateOf", () => {
  it("date la clôture d'aujourd'hui par défaut", () => {
    expect(completionDateOf(open, closed, undefined, TODAY)).toBe(TODAY);
  });

  it("garde la date demandée", () => {
    expect(completionDateOf(open, closed, YESTERDAY, TODAY)).toBe(YESTERDAY);
  });

  it("ne date jamais un dépannage", () => {
    const breakdown = { ...open, type: "breakdown" } as const;

    expect(
      completionDateOf(breakdown, { ...breakdown, status: "done" }, undefined, TODAY),
    ).toBeNull();
  });

  it("ne date pas une ancienne visite qu'on modifie sans donner de date", () => {
    expect(completionDateOf(closed, closed, undefined, TODAY)).toBeNull();
  });
});
