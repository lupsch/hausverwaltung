import { describe, expect, it } from "vitest";
import { measureError } from "@/lib/unit-file";
import { measureSchema, measureUpdateSchema, appointmentSchema } from "@/lib/schemas";

describe("Maßnahmen über die API", () => {
  it("Schema: Pflichtfelder, Standard SOFORT, Haken als Text", () => {
    const r = measureSchema.parse({ propertyId: "p1", title: "Fenster", kind: "INSTANDSETZUNG", startDate: "2026-03-01", modernization: "true" });
    expect(r.tax).toBe("SOFORT");
    expect(r.modernization).toBe(true);
    expect(measureSchema.safeParse({ title: "x", kind: "FALSCH", startDate: "2026-01-01" }).success).toBe(false);
    expect(Object.keys(measureUpdateSchema.shape)).not.toContain("unitId");
  });

  it("Prüfung: Ende vor Beginn, Verteilung 2–5 Jahre", () => {
    const d = (s: string) => new Date(s);
    expect(measureError({ startDate: d("2026-03-01"), endDate: d("2026-02-01") })).toMatch(/Ende/);
    expect(measureError({ startDate: d("2026-03-01"), tax: "VERTEILT", spreadYears: 6 })).toMatch(/2 bis 5/);
    expect(measureError({ startDate: d("2026-03-01"), tax: "VERTEILT", spreadYears: 3 })).toBeNull();
    expect(measureError({ startDate: d("2026-03-01"), tax: "SOFORT" })).toBeNull();
  });

  it("Termin: Einheit und Vertrag optional", () => {
    const r = appointmentSchema.parse({ title: "Übergabe", type: "SONSTIGES", start: "2027-01-14T10:00", leaseId: "l1" });
    expect(r.leaseId).toBe("l1");
    expect(r.unitId).toBeUndefined();
  });
});
