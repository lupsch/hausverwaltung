import { describe, expect, it } from "vitest";
import { leaseAccount, paymentList, type AccountCharge } from "./lease-account";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const c = (id: string, type: string, month: string, amount: number, payments: AccountCharge["payments"] = []): AccountCharge => ({
  id, type, period: d(`${month}-01`), dueDate: d(`${month}-03`), amount, waivedAmount: null, waivedNote: null, description: null, payments,
});

describe("leaseAccount", () => {
  it("fasst Teilbeträge eines Umsatzes je Monat zusammen", () => {
    const r = leaseAccount(
      [
        c("a", "MIETE", "2026-01", 500, [{ id: "p", splitFromId: null, date: d("2026-01-02"), amount: 500 }]),
        c("b", "NEBENKOSTEN", "2026-01", 100, [{ id: "q", splitFromId: "p", date: d("2026-01-02"), amount: 100 }]),
      ],
      d("2026-02-01"),
    );
    expect(r.months).toHaveLength(1);
    expect(r.months[0]).toMatchObject({ due: 600, paid: 600, open: 0, payments: [{ id: "p", amount: 600 }] });
    expect(r.open).toBe(0);
  });
  it("offen zählt nur Fälliges, Überzahlung gleicht nichts anderes aus", () => {
    const r = leaseAccount(
      [
        c("a", "MIETE", "2026-01", 500, [{ id: "p", splitFromId: null, date: d("2026-01-02"), amount: 550 }]),
        c("b", "MIETE", "2026-02", 500, [{ id: "q", splitFromId: null, date: d("2026-02-02"), amount: 200 }]),
        c("x", "MIETE", "2026-03", 500),
      ],
      d("2026-02-15"),
    );
    expect(r.open).toBe(300);
    expect(r.months.map((m) => m.month)).toEqual(["2026-03", "2026-02", "2026-01"]);
    expect(r.months[0].future).toBe(true);
    expect(r.months[2].open).toBe(-50);
  });
});

describe("leaseAccount: nicht verfolgter Rest", () => {
  it("bleibt sichtbar, zählt aber nicht zu offen", () => {
    const nk = { ...c("b", "NEBENKOSTEN", "2026-01", 150, [{ id: "q", splitFromId: "p", date: d("2026-01-02"), amount: 100 }]), waivedAmount: 50, waivedNote: "Absprache" };
    const r = leaseAccount([c("a", "MIETE", "2026-01", 900, [{ id: "p", splitFromId: null, date: d("2026-01-02"), amount: 900 }]), nk], d("2026-02-01"));
    expect(r.months[0]).toMatchObject({ due: 1050, paid: 1000, open: 0, waivedOpen: 50 });
    expect(r.months[0].rows.find((x) => x.id === "b")).toMatchObject({ open: 0, waivedOpen: 50, waived: "Absprache" });
    expect(r.open).toBe(0);
  });
  it("teilweise nicht verfolgt: Rest offen, Anteil nicht verfolgt getrennt", () => {
    const nk = { ...c("b", "NEBENKOSTEN", "2026-01", 150, [{ id: "q", splitFromId: null, date: d("2026-01-02"), amount: 100 }]), waivedAmount: 20 };
    const r = leaseAccount([nk], d("2026-02-01"));
    expect(r.months[0]).toMatchObject({ open: 30, waivedOpen: 20 });
    expect(r.open).toBe(30);
  });
});

describe("paymentList", () => {
  const charges = [
    c("b", "NEBENKOSTEN", "2026-01", 100, [{ id: "q", splitFromId: "p", date: d("2026-01-09"), amount: 40 }, { id: "r", splitFromId: null, date: d("2026-01-02"), amount: 40 }]),
    c("a", "MIETE", "2026-01", 500, [{ id: "p", splitFromId: null, date: d("2026-01-02"), amount: 500 }]),
    c("alt", "MIETE", "2025-12", 500),
    c("neu", "MIETE", "2026-05", 500),
    c("voraus", "MIETE", "2026-06", 500, [{ id: "s", splitFromId: null, date: d("2026-01-20"), amount: 500 }]),
  ];
  it("listet Posten mit Zahlungen, Künftiges nur wenn bezahlt", () => {
    const r = paymentList(charges, d("2026-02-01"));
    expect(r.rows.map((x) => [x.type, x.period.toISOString().slice(0, 7), x.open])).toEqual([["MIETE", "2025-12", 500], ["MIETE", "2026-01", 0], ["NEBENKOSTEN", "2026-01", 20], ["MIETE", "2026-06", 0]]);
    expect(r.rows[2].payments.map((p) => p.date)).toEqual([d("2026-01-02"), d("2026-01-09")]);
    expect(r).toMatchObject({ due: 1600, paid: 1080, open: 520, waived: 0 });
  });
  it("nennt den Zahler laut Bank, auch wenn er wechselt", () => {
    const pay = (id: string, day: string, counterparty: string | null) => ({ id, splitFromId: null, date: d(day), amount: 250, counterparty });
    const r = paymentList([c("a", "MIETE", "2026-01", 500, [pay("q", "2026-01-20", " Max Beispiel "), pay("p", "2026-01-02", "Erika Beispiel")]), c("b", "MIETE", "2026-02", 250, [pay("x", "2026-02-02", null)])], d("2026-03-01"));
    expect(r.rows.map((x) => x.payments.map((p) => p.payer))).toEqual([["Erika Beispiel", "Max Beispiel"], [null]]);
  });
  it("beschränkt auf ein Jahr", () => expect(paymentList(charges, d("2026-02-01"), 2025)).toMatchObject({ due: 500, paid: 0, open: 500 }));
});
