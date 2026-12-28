import { describe, expect, it } from "vitest";
import { hasSuccessor } from "./lease-successor";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const old = { id: "a", startDate: d("2020-01-01"), endDate: d("2027-01-31") };

describe("hasSuccessor", () => {
  it("Folgevertrag direkt danach", () => {
    expect(hasSuccessor(old, [old, { id: "b", startDate: d("2027-02-01") }])).toBe(true);
  });
  it("Lücke bis 31 Tage zählt noch", () => {
    expect(hasSuccessor(old, [{ id: "b", startDate: d("2027-03-01") }])).toBe(true);
    expect(hasSuccessor(old, [{ id: "b", startDate: d("2027-03-15") }])).toBe(false);
  });
  it("ältere Verträge und unbefristete zählen nicht", () => {
    expect(hasSuccessor(old, [{ id: "z", startDate: d("2015-01-01") }])).toBe(false);
    expect(hasSuccessor({ ...old, endDate: null }, [{ id: "b", startDate: d("2027-02-01") }])).toBe(false);
  });
});
