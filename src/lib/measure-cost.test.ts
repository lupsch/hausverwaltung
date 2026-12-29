import { describe, expect, it } from "vitest";
import { measurePart, measureRest } from "./measure-cost";

const out = { amount: "100.00", direction: "AUSGANG", measureCosts: [{ amount: "30.00" }] };
const inbound = { amount: "50.00", direction: "EINGANG", measureCosts: [] };

describe("Teilbeträge auf Maßnahmen", () => {
  it("rechnet den Rest mit Vorzeichen", () => {
    expect(measureRest(out)).toBe(70);
    expect(measureRest(inbound)).toBe(-50);
  });
  it("nimmt ohne Eingabe den ganzen Rest", () => {
    expect(measurePart(out, null)).toBe(70);
    expect(measurePart(inbound, null)).toBe(-50);
  });
  it("nimmt Teilbeträge bis zum Rest, bei Eingängen als Gutschrift", () => {
    expect(measurePart(out, 70)).toBe(70);
    expect(measurePart(out, 70.01)).toBeNull();
    expect(measurePart(inbound, 20)).toBe(-20);
    expect(measurePart(inbound, -20)).toBe(-20);
    expect(measurePart(out, 0)).toBeNull();
  });
  it("lehnt vollständig verteilte Umsätze ab", () => {
    expect(measurePart({ ...out, measureCosts: [{ amount: 100 }] }, null)).toBeNull();
  });
});
