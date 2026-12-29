import { FEATURES, type Features } from "@/lib/unit-file";

// Objekt mit mehreren Häusern: Angaben des Gebäudes gehen vor, was dort leer ist, gilt vom Objekt.

type Place = { street?: string | null; zip?: string | null; city?: string | null; buildYear?: number | null; features?: unknown };

/** Ausstattung des Gebäudes je Gruppe (z. B. Energieausweis) statt der des Objekts, sobald dort etwas eingetragen ist. */
export function buildingFeatures(property: Features, building: Features): Features {
  const out: Features = { ...property };
  for (const g of new Set(FEATURES.map((f) => f.group))) {
    const keys = FEATURES.filter((f) => f.group === g).map((f) => f.key);
    if (!keys.some((k) => building[k] != null)) continue;
    for (const k of keys) {
      delete out[k];
      if (building[k] != null) out[k] = building[k];
    }
  }
  return out;
}

/** Objekt mit Anschrift, Baujahr und Ausstattung des Gebäudes; Straße, PLZ und Ort je für sich. */
export function atBuilding<P extends object>(b: Place & { property: P }): P {
  const p = b.property as P & Place;
  return {
    ...p,
    ...("street" in p && b.street ? { street: b.street } : {}),
    ...("zip" in p && b.zip ? { zip: b.zip } : {}),
    ...("city" in p && b.city ? { city: b.city } : {}),
    ...("buildYear" in p && b.buildYear != null ? { buildYear: b.buildYear } : {}),
    ...("features" in p && b.features ? { features: buildingFeatures((p.features as Features) ?? {}, b.features as Features) } : {}),
  };
}

/** Felder des Gebäudes für `select`, passend zu atBuilding. */
export const BUILDING_PLACE = { street: true, zip: true, city: true, buildYear: true } as const;

/** „Objekt · Haus“ für Listen. */
export const placeLabel = (x: { property?: { name: string } | null; building?: { name: string } | null }) =>
  [x.property?.name, x.building?.name].filter(Boolean).join(" · ");
