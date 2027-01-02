import { describe, expect, it } from "vitest";
import { defaultPlates, layoutPlate, parsePlates, plateLines, plateText, PT, readNameplates } from "./nameplates";

const anna = { firstName: "Anna", lastName: "Muster" };
const ben = { firstName: "Ben", lastName: "Muster" };
const cleo = { firstName: "Cleo-Marie", lastName: "Beispiel" };

describe("plateText", () => {
  it("nennt gleiche Nachnamen nur einmal", () => {
    expect(plateText([anna, ben], "LAST", "SLASH")).toBe("Muster");
    expect(plateText([anna, ben], "INITIAL", "SLASH")).toBe("A. & B. Muster");
    expect(plateText([anna, ben], "FULL", "SLASH")).toBe("Anna & Ben Muster");
  });
  it("verbindet verschiedene Nachnamen", () => {
    expect(plateText([anna, cleo], "LAST", "SLASH")).toBe("Muster / Beispiel");
    expect(plateText([anna, cleo], "INITIAL", "AND")).toBe("A. Muster & C.-M. Beispiel");
    expect(plateText([anna, cleo], "LAST", "LINE")).toBe("Muster\nBeispiel");
  });
  it("kommt mit Firmen ohne Vor- oder Nachnamen zurecht", () => {
    expect(plateText([{ firstName: "", lastName: "Muster GmbH" }], "INITIAL", "SLASH")).toBe("Muster GmbH");
    expect(plateText([{ firstName: "Muster GmbH", lastName: "" }], "INITIAL", "SLASH")).toBe("Muster GmbH");
    expect(plateText([], "LAST", "SLASH")).toBe("");
  });
});

describe("plateLines", () => {
  const p = defaultPlates("Klingel", "Briefkasten")[0];
  it("eigener Text geht vor, Wohnung als letzte Zeile", () => {
    expect(plateLines(p, { persons: [anna], unit: "EG links" })).toEqual(["Muster"]);
    expect(plateLines({ ...p, unit: true }, { persons: [anna], unit: "EG links", text: "Familie\nMuster" })).toEqual(["Familie", "Muster", "EG links"]);
  });
});

describe("layoutPlate", () => {
  const p = { ...defaultPlates("Klingel", "Briefkasten")[0], width: 50, height: 12 };
  const measure = (s: string) => s.length * 0.5;
  it("passt jeden Text in das Fenster", () => {
    for (const lines of [["Li"], ["Muster-Beispielhausen / Vandenberg"], ["Muster", "Beispiel", "EG"]]) {
      const l = layoutPlate(p, lines, measure);
      expect(Math.max(...lines.map(measure)) * l.size).toBeLessThanOrEqual((p.width - 2 * l.pad) * PT + 0.01);
      expect((l.size / PT) * lines.length).toBeLessThanOrEqual(p.height);
      expect(l.baselines.every((y) => y > 0 && y < p.height)).toBe(true);
    }
  });
  it("hält die gewählte Größe ein, verkleinert aber lange Namen", () => {
    expect(layoutPlate({ ...p, size: 14 }, ["Li"], measure).size).toBe(14);
    expect(layoutPlate({ ...p, size: 14 }, ["x".repeat(60)], measure).size).toBeLessThan(14);
  });
});

describe("parsePlates", () => {
  it("begrenzt Maße und verwirft Unsinn", () => {
    const [p] = parsePlates([{ id: "a", name: "Klingel", width: "62,5", height: 9999, color: "rot", font: "X", count: -1 }])!;
    expect(p).toMatchObject({ width: 62.5, height: 120, color: "#000000", font: "SANS", count: 0, bold: true, align: "center" });
    expect(parsePlates("x")).toBeNull();
    expect(parsePlates([{ name: "" }, null])).toEqual([]);
  });
  it("vergibt jede Kennung nur einmal", () => {
    const ids = parsePlates([{ id: "a", name: "1" }, { id: "a", name: "2" }])!.map((p) => p.id);
    expect(new Set(ids).size).toBe(2);
  });
  it("liest leere Einstellungen", () => {
    expect(readNameplates(null)).toEqual({ plates: null, texts: {} });
    expect(readNameplates({ plates: [], texts: { a: " ", b: "B" } })).toEqual({ plates: null, texts: { b: "B" } });
  });
});
