import { describe, expect, it } from "vitest";
import { rentChange } from "./rent-change";

describe("rentChange", () => {
  it("Steigerung und Fall", () => {
    expect(rentChange(800, 842, 50, "de")).toBe("+5,25 % · +0,84 €/m²");
    expect(rentChange(800, 760, 50, "de")).toBe("−5,00 % · −0,80 €/m²");
    expect(rentChange(800, 800, 0, "de")).toBe("±0,00 %");
  });
  it("ohne Vormiete nichts", () => {
    expect(rentChange(null, 800, 50, "de")).toBeNull();
  });
});
