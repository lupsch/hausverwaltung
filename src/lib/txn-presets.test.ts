import { describe, expect, it } from "vitest";
import { activePeriod, periodRange } from "./txn-presets";

const today = new Date(Date.UTC(2031, 0, 15));

describe("periodRange", () => {
  it("Monat, Vormonat über Jahresgrenze, Jahr", () => {
    expect(periodRange("thisMonth", today)).toEqual({ from: "2031-01-01", to: "2031-01-31" });
    expect(periodRange("lastMonth", today)).toEqual({ from: "2030-12-01", to: "2030-12-31" });
    expect(periodRange("thisYear", today)).toEqual({ from: "2031-01-01", to: "2031-12-31" });
  });
  it("erkennt die Auswahl", () => {
    expect(activePeriod(undefined, undefined, today)).toBe("all");
    expect(activePeriod("2030-12-01", "2030-12-31", today)).toBe("lastMonth");
    expect(activePeriod("2030-12-02", "2030-12-31", today)).toBeNull();
  });
});
