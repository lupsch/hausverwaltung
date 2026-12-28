import { describe, expect, it } from "vitest";
import { coldSqm, unitYear, vacancyMonths } from "./unit-years";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("Auswertung je Einheit und Jahr", () => {
  it("Leerstand zwischen zwei Verträgen", () => {
    expect(vacancyMonths([{ startDate: d("2020-01-01"), endDate: d("2024-03-31") }, { startDate: d("2024-07-01"), endDate: null }], 2024)).toBe(3);
    expect(vacancyMonths([], 2024)).toBe(12);
    expect(vacancyMonths([{ startDate: d("2024-01-16"), endDate: null }], 2024)).toBe(0.5);
  });
  it("Ergebnis und Rendite", () => {
    const y = unitYear(
      { year: 2024, rentDue: 6000, rentPaid: 5500, prepayDue: 1200, prepayPaid: 1100, vacancyMonths: 0, coldSqm: 10, costsTenants: 1000, costsVacancy: 0, costsOther: 300, measures: 800 },
      100000,
    );
    expect(y.result).toBe(4500);
    expect(y.yieldPct).toBe(4.5);
    expect(unitYear({ ...y }, null).yieldPct).toBeNull();
  });
  it("Ø Kaltmiete je m² über die vermieteten Monate", () => {
    expect(coldSqm(4500, 3, 50)).toBe(10);
    expect(coldSqm(0, 12, 50)).toBeNull();
    expect(coldSqm(4500, 0, 0)).toBeNull();
  });
});
