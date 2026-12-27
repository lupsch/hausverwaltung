import { describe, expect, it } from "vitest";
import { paymentColumns } from "./payment-columns";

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
