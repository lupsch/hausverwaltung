import { describe, expect, it } from "vitest";
import { PAYMENT_COLUMNS, paymentColumns, paymentOrder, transactionCols, type PaymentColumn } from "./payment-columns";

describe("paymentColumns", () => {
  it("Standard ohne Cookie: Konto nur bei mehreren Konten", () => {
    expect([...paymentColumns(undefined, false)]).toEqual(["counterparty", "reference", "booked"]);
    expect(paymentColumns(undefined, true).has("account")).toBe(true);
  });
  it("Cookie gewinnt, Unbekanntes fällt weg", () => {
    expect([...paymentColumns("iban,foo,note", false)]).toEqual(["iban", "note"]);
    expect(paymentColumns("", true).size).toBe(0);
  });
});

describe("paymentOrder", () => {
  it("sortiert nach der gewählten Spalte, sonst neueste zuerst", () => {
    expect(paymentOrder({ col: "amount", dir: "asc" })).toEqual([{ amount: "asc" }, { date: "desc" }, { id: "asc" }]);
    for (const s of [null, { col: "constructor", dir: "asc" as const }]) expect(paymentOrder(s)[0]).toEqual({ date: "desc" });
  });
});

describe("transactionCols", () => {
  it("füllt die Seite genau, mit allen, einzelnen und ohne Zusatzspalten", () => {
    for (const cols of [[...PAYMENT_COLUMNS], ["counterparty", "booked"], ["iban"], []] as PaymentColumn[][]) {
      const w = transactionCols(cols, 257);
      expect(w).toHaveLength(cols.length + 2);
      expect(w.reduce((s, c) => s + c.w, 0)).toBeCloseTo(257);
    }
  });
});
