import { describe, expect, it } from "vitest";
import { isoDate } from "../date/iso-date.js";
import { isBacklogDueSoon } from "./backlog.js";

/** Spec 013, R3 — ce que le backlog montre d'abord. */
describe("isBacklogDueSoon", () => {
  const reference = isoDate("2027-01-01");

  it.each([
    [null, true],
    ["2026-12-24", true],
    ["2027-02-12", true],
    ["2027-02-13", false],
  ])("échéance %s : %s", (dueOn, expected) => {
    expect(isBacklogDueSoon(dueOn === null ? null : isoDate(dueOn), reference)).toBe(expected);
  });
});
