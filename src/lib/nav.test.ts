import { describe, expect, it } from "vitest";
import { activeNavHref, flatNav } from "./nav";

const at = (path: string, q = "") => activeNavHref(flatNav(), path, new URLSearchParams(q));

describe("activeNavHref", () => {
  it("Unterseite gewinnt vor Hauptpunkt", () => {
    expect(at("/finances/review")).toBe("/finances/review");
    expect(at("/finances/review/auto")).toBe("/finances/review");
    expect(at("/finances")).toBe("/finances");
  });
  it("Query-Einträge nur bei passendem Parameter", () => {
    expect(at("/finances", "tab=chart")).toBe("/finances?tab=chart");
    expect(at("/finances", "tab=payments")).toBe("/finances");
  });
  it("Detailseiten und keine Präfix-Verwechslung", () => {
    expect(at("/contracts/abc")).toBe("/contracts");
    expect(at("/properties/x/keys")).toBe("/properties");
    expect(at("/persons")).toBe("/persons");
    expect(at("/unknown")).toBeNull();
  });
});
