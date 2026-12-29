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
      { year: 2024, rentDue: 6000, rentPaid: 5500, prepayDue: 1200, prepayPaid: 1100, vacancyMonths: 0, coldSqm: 10, coldSqmEnd: 10, costsTenants: 1000, costsVacancy: 0, costsOther: 300, measures: 800 },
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

describe("coldSqmAt", () => {
  it("nimmt den am Stichtag laufenden Vertrag, Leerstand = null", async () => {
    const { coldSqmAt } = await import("./unit-years");
    const leases = [
      { startDate: new Date("1989-09-01"), endDate: new Date("2025-07-15"), cold: 425 },
      { startDate: new Date("2025-11-01"), endDate: null, cold: 895 },
    ];
    const cold = (l: { cold: number }) => l.cold;
    expect(coldSqmAt(leases, new Date("2025-12-31"), 50, cold)).toBe(17.9);
    expect(coldSqmAt(leases, new Date("2025-09-30"), 50, cold)).toBeNull();
    expect(coldSqmAt(leases, new Date("2025-03-31"), 50, cold)).toBe(8.5);
    expect(coldSqmAt(leases, new Date("2025-12-31"), 0, cold)).toBeNull();
  });
});
