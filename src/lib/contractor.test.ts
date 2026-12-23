import { describe, expect, it } from "vitest";
import { bankTerms, matchesTerms, paymentBalance, contractorSummary } from "./contractor";

describe("Handwerker-Buchungen", () => {
  it("Begriffe kommagetrennt, ohne Dubletten und zu kurze", () => {
    expect(bankTerms(" Musterbau, K&M ,Musterbau, ab")).toEqual(["Musterbau", "K&M"]);
    expect(bankTerms(null)).toEqual([]);
  });
  it("findet den Begriff in Gegenpartei, Notiz oder Verwendungszweck", () => {
    const p = { counterparty: null, note: "Gegenpartei: A UND B MUSTERBAU GMBH", reference: "RG 2026" };
    expect(matchesTerms(p, ["musterbau"])).toBe(true);
    expect(matchesTerms(p, ["Beispielbau"])).toBe(false);
    expect(matchesTerms({ counterparty: "Fa.Musterbau", note: null, reference: null }, ["MUSTERBAU"])).toBe(true);
  });
  it("Saldo: Ausgaben minus Erstattungen", () => {
    expect(paymentBalance([{ amount: 1000, direction: "AUSGANG" }, { amount: 1000, direction: "EINGANG" }, { amount: 12.5, direction: "AUSGANG" }])).toBe(12.5);
  });
});

it("contractorSummary: Anzahl, Summe, letzte Arbeit zuerst", () => {
  const d = (x: string) => new Date(`${x}T00:00:00Z`);
  const r = contractorSummary([
    { contractorId: "a", title: "Alt", startDate: d("2020-01-01"), endDate: null, sum: 100 },
    { contractorId: "a", title: "Neu", startDate: d("2021-01-01"), endDate: d("2021-03-01"), sum: 50.5 },
    { contractorId: "b", title: "B", startDate: d("2019-01-01"), endDate: null, sum: 0 },
  ]);
  expect(r.get("a")).toEqual({ count: 2, sum: 150.5, last: d("2021-03-01"), titles: ["Neu", "Alt"] });
  expect(r.size).toBe(2);
});
