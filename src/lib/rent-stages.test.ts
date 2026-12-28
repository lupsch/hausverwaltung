import { describe, expect, it } from "vitest";
import { rentHistory } from "./rent-stages";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("Mietverlauf", () => {
  it("Beginn, Staffeln und geänderte Vorauszahlung", () => {
    const h = rentHistory({
      startDate: d("2014-07-01"),
      endDate: d("2019-12-31"),
      rentCold: 771,
      rentColdStart: 731,
      adjustments: [
        { type: "STAFFEL", effectiveDate: d("2016-01-01"), newRentCold: 741, applied: true },
        { type: "STAFFEL", effectiveDate: d("2017-01-01"), newRentCold: 751, applied: true },
        // Index ohne Anwendung zählt nicht
        { type: "INDEX", effectiveDate: d("2018-01-01"), newRentCold: 900, applied: false },
      ],
      components: [
        { type: "NEBENKOSTEN", amount: 80, effectiveDate: d("2014-07-01"), endDate: d("2015-12-31") },
        { type: "NEBENKOSTEN", amount: 93, effectiveDate: d("2016-01-01"), endDate: d("2019-12-31") },
      ],
    });
    expect(h.map((s) => [s.from.toISOString().slice(0, 10), s.reason, s.cold, s.prepayment, s.warm])).toEqual([
      ["2014-07-01", "START", 731, 80, 811],
      ["2016-01-01", "STAFFEL", 741, 93, 834],
      ["2017-01-01", "STAFFEL", 751, 93, 844],
    ]);
  });

  it("nur geänderte Vorauszahlung ergibt einen eigenen Stand", () => {
    const h = rentHistory({
      startDate: d("2022-04-01"),
      endDate: null,
      rentCold: 500,
      adjustments: [],
      components: [
        { type: "NEBENKOSTEN", amount: 100, effectiveDate: d("2022-04-01"), endDate: d("2023-12-31") },
        { type: "NEBENKOSTEN", amount: 120, effectiveDate: d("2024-01-01"), endDate: null },
      ],
    });
    expect(h.map((s) => [s.reason, s.warm])).toEqual([["START", 600], ["COMPONENTS", 620]]);
  });
});
