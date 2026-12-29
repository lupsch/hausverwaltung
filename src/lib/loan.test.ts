import { describe, expect, it } from "vitest";
import { annuityFromInitialRepayment, annuityYear, loanActualYear, loanBalance, loanYear } from "./loan";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("loanYear", () => {
  const loan = { amount: 300000, interestRate: 3.6, monthlyPayment: 1400, startDate: d("2024-03-15") };
  it("erstes Jahr ab dem Monat nach Auszahlung (9 Raten)", () => {
    const y = loanYear(loan, 2024);
    expect(y.interest + y.principal).toBeCloseTo(9 * 1400, 2);
    expect(y.interest).toBeGreaterThan(8000);
    expect(y.balanceEnd).toBeCloseTo(300000 - y.principal, 2);
  });
  it("Folgejahr: 12 Raten, Restschuld sinkt weiter", () => {
    const a = loanYear(loan, 2024);
    const b = loanYear(loan, 2025);
    expect(b.interest + b.principal).toBeCloseTo(12 * 1400, 2);
    expect(b.balanceEnd).toBeCloseTo(a.balanceEnd - b.principal, 2);
    expect(b.interest).toBeLessThan(10800);
  });
  it("vor Auszahlung nichts", () => {
    expect(loanYear(loan, 2023)).toEqual({ interest: 0, principal: 0, balanceEnd: 0 });
  });
  it("endfällig: nur Zins, Restschuld bleibt", () => {
    expect(loanYear({ amount: 100000, interestRate: 4, monthlyPayment: 0, startDate: d("2024-12-01") }, 2025)).toEqual({ interest: 3999.96, principal: 0, balanceEnd: 100000 }); // 12 × 333,33
  });
  it("letzte Rate tilgt nur den Rest", () => {
    const y = loanYear({ amount: 1000, interestRate: 0, monthlyPayment: 300, startDate: d("2025-01-01") }, 2025);
    expect(y).toEqual({ interest: 0, principal: 1000, balanceEnd: 0 });
  });
  it("Rate unter dem Zins ist ein Fehler", () => {
    expect(() => loanYear({ amount: 100000, interestRate: 6, monthlyPayment: 100, startDate: d("2025-01-01") }, 2025)).toThrow();
  });
});

describe("annuityFromInitialRepayment", () => {
  it("300.000 € zu 3,6 % mit 2 % Tilgung", () => {
    expect(annuityFromInitialRepayment(300000, 3.6, 2)).toBe(1400);
  });
});

describe("annuityYear", () => {
  it("teilt die gezahlte Rente nach Ertragsanteil", () => {
    expect(annuityYear(60000, 12)).toEqual({ interest: 7200, principal: 52800 });
    expect(annuityYear(0, 12)).toEqual({ interest: 0, principal: 0 });
  });
});

describe("Ist-Werte aus Bankumsätzen", () => {
  const loan = { amount: 100000, interestRate: 3, monthlyPayment: 1000, startDate: d("2024-12-15") };
  const pay = (date: string, interest: number, principal: number) => ({ date: d(date), interest, principal });
  it("zieht gebuchte Tilgungen samt Sondertilgung vom Betrag ab", () => {
    const x = { ...loan, payments: [pay("2025-01-30", 250, 750), pay("2025-02-28", 248.12, 751.88), pay("2025-03-10", 0, 5000)] };
    expect(loanActualYear(x, 2025)).toEqual({ interest: 498.12, principal: 6501.88, balanceEnd: 93498.12 });
    expect(loanBalance(x, d("2025-02-01"))).toBe(99250);
    expect(loanActualYear(x, 2026)).toEqual({ interest: 0, principal: 0, balanceEnd: 93498.12 });
  });
  it("rechnet vor der ersten Buchung nach Zahlungsplan", () => {
    const x = { ...loan, payments: [pay("2026-01-30", 200, 800)] };
    expect(loanActualYear(x, 2025)).toEqual(loanYear(loan, 2025));
    expect(loanActualYear(x, 2026).balanceEnd).toBe(Math.round((loanYear(loan, 2025).balanceEnd - 800) * 100) / 100);
  });
  it("nimmt die Restschuld laut Bank als Ausgangspunkt, vor- und rückwärts", () => {
    const x = { ...loan, knownBalance: 90000, knownBalanceDate: d("2025-12-31"), payments: [pay("2025-12-30", 200, 800), pay("2026-01-30", 200, 800)] };
    expect(loanBalance(x, d("2026-02-01"))).toBe(89200);
    expect(loanBalance(x, d("2025-12-01"))).toBe(90800);
  });
  it("läuft ohne Buchungen ab der Restschuld laut Bank nach Plan weiter", () => {
    const x = { ...loan, knownBalance: 50000, knownBalanceDate: d("2025-12-31"), payments: [] };
    expect(loanActualYear(x, 2025).balanceEnd).toBe(50000);
    expect(loanActualYear(x, 2026)).toEqual(loanYear({ ...loan, amount: 50000, startDate: d("2025-12-31") }, 2026));
  });
  it("lässt die Restschuld bei einer Auszahlung unverändert", () => {
    const x = { ...loan, payments: [pay("2024-12-15", 0, 0), pay("2025-01-30", 250, 750)] };
    expect(loanBalance(x, d("2025-01-31"))).toBe(99250);
  });
});

describe("Jahr der ersten Buchung", () => {
  const loan = { amount: 100000, interestRate: 3, monthlyPayment: 500, startDate: new Date("2024-12-15") };
  const pay = (date: string, interest: number, principal: number) => ({ date: new Date(date), interest, principal });
  it("zählt die Monate vor der ersten Buchung nach Plan mit, passend zur Restschuld", () => {
    const plan = loanYear(loan, 2025);
    const y = loanActualYear({ ...loan, payments: [pay("2026-03-30", 240, 260), pay("2026-04-30", 239, 261)] }, 2026);
    expect(y.balanceEnd).toBeCloseTo(plan.balanceEnd - y.principal, 2);
    expect(y.interest).toBeGreaterThan(479);
    expect(y.interest + y.principal).toBeCloseTo(2000, 2);
  });
  it("ab der ersten Buchung im Januar nur Ist-Werte", () => {
    const y = loanActualYear({ ...loan, payments: [pay("2026-01-30", 240, 260)] }, 2026);
    expect([y.interest, y.principal]).toEqual([240, 260]);
  });
  it("bekannte Restschuld: Plan nur bis zu deren Stand", () => {
    const y = loanActualYear({ ...loan, knownBalance: 90000, knownBalanceDate: new Date("2025-12-31"), payments: [pay("2026-03-30", 240, 260)] }, 2026);
    expect(y).toEqual({ interest: 240, principal: 260, balanceEnd: 89740 });
  });
});
