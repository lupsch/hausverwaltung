import { describe, expect, it } from "vitest";
import { atBuilding, buildingFeatures, placeLabel } from "./building-address";

const property = { id: "p", name: "Hofanlage", street: "Musterweg 1", zip: "12345", city: "Musterstadt", buildYear: 1960, features: { energyClass: "D", heating: "GAS" } };

describe("Anschrift je Gebäude", () => {
  it("nimmt die Angaben des Gebäudes und fällt je Feld auf das Objekt zurück", () => {
    const r = atBuilding({ street: "Musterweg 3", zip: null, city: "", buildYear: 1995, features: {}, property });
    expect(r).toMatchObject({ id: "p", name: "Hofanlage", street: "Musterweg 3", zip: "12345", city: "Musterstadt", buildYear: 1995, features: property.features });
  });
  it("ergänzt keine Felder, die beim Objekt nicht geladen sind", () => {
    expect(atBuilding({ street: "Musterweg 3", buildYear: 1995, property: { city: "Musterstadt" } })).toEqual({ city: "Musterstadt" });
  });
  it("ersetzt den Energieausweis als Ganzes", () => {
    expect(buildingFeatures({ energyClass: "D", energyValue: 120 }, { energyClass: "A" })).toEqual({ energyClass: "A" });
  });
  it("nennt das Haus nach dem Objekt", () => {
    expect(placeLabel({ property: { name: "Hofanlage" }, building: { name: "Haus 2" } })).toBe("Hofanlage · Haus 2");
    expect(placeLabel({ property: { name: "Hofanlage" }, building: null })).toBe("Hofanlage");
  });
});
