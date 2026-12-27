import { describe, expect, it } from "vitest";
import { leaseAccount, type AccountCharge } from "./lease-account";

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
