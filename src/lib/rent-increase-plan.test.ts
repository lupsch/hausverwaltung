import { describe, expect, it } from "vitest";
import { maxRentAt, planFrom, planRentIncrease } from "./rent-increase-plan";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const yearly = (from: number, to: number, start: number, step: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ effectiveDate: d(`${from + i}-01-01`), newRentCold: start + i * step }));

describe("maxRentAt", () => {
  it("Kappungsgrenze aus der Miete drei Jahre vorher, höchstens Mietspiegel-Mittelwert", () => {
    const steps = yearly(2018, 2025, 610, 10);
    expect(maxRentAt(d("2027-03-01"), { initialRent: 600, capPercent: 15, compMid: 1000 }, steps)).toBe(770.5);
    expect(maxRentAt(d("2027-03-01"), { initialRent: 600, capPercent: 15, compMid: 750 }, steps)).toBe(750);
  });
});

describe("planRentIncrease", () => {
  it("kleine jährliche Staffeln: sofort erhöhen", () => {
    const steps = yearly(2018, 2025, 610, 10);
    const p = planRentIncrease({ current: 680, steps, initialRent: 600, lastChange: d("2025-01-01"), earliest: d("2027-03-01"), compMid: 1000, capPercent: 15 });
    expect(p.best).toBe(p.now);
    expect(p.now.raises[0]).toEqual({ date: d("2027-03-01"), rent: 770.5 });
    expect(p.waitGain).toBe(0);
  });

  it("große Erhöhung im Fenster: warten, bis sie herausfällt", () => {
    const steps = [...yearly(2015, 2023, 480, 5), { effectiveDate: d("2024-10-01"), newRentCold: 575 }];
    const p = planRentIncrease({ current: 575, steps, initialRent: 470, lastChange: d("2024-10-01"), earliest: d("2027-03-01"), compMid: 900, capPercent: 15 });
    expect(p.now.raises[0]).toEqual({ date: d("2027-03-01"), rent: 598 });
    expect(+p.best.start).toBe(+d("2027-10-01"));
    expect(p.best.raises[0]).toEqual({ date: d("2027-10-01"), rent: 661.25 });
    expect(p.waitGain).toBeGreaterThan(0);
  });

  it("Mietspiegel schon erreicht: keine Erhöhung", () => {
    const p = planRentIncrease({ current: 800, steps: [], initialRent: 800, lastChange: d("2020-01-01"), earliest: d("2027-03-01"), compMid: 790, capPercent: 15 });
    expect(p.now.raises).toEqual([]);
    expect(p.best).toBe(p.now);
  });
});

describe("planFrom", () => {
  it("frei gewählter Monat: erste Erhöhung dann, danach weitere nach Sperrfrist", () => {
    const steps = yearly(2018, 2025, 610, 10);
    const o = { current: 680, steps, initialRent: 600, lastChange: d("2025-01-01"), earliest: d("2027-03-01"), compMid: 1000, capPercent: 15 };
    const r = planFrom(o, d("2027-06-15"));
    expect(r.raises[0].date).toEqual(d("2027-07-01"));
    expect(r.raises[0].rent).toBe(maxRentAt(d("2027-07-01"), o, steps));
    expect(r.raises.length).toBeGreaterThan(1);
    expect(+r.raises[1].date).toBeGreaterThanOrEqual(+d("2028-10-01"));
  });

  it("Mietspiegel erreicht: keine weitere Erhöhung", () => {
    const steps = yearly(2018, 2025, 610, 10);
    const r = planFrom({ current: 680, steps, initialRent: 600, lastChange: d("2025-01-01"), earliest: d("2027-03-01"), compMid: 700, capPercent: 15 }, d("2027-03-01"));
    expect(r.raises).toEqual([{ date: d("2027-03-01"), rent: 700 }]);
  });
});
