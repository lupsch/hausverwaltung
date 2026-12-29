"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { useTranslations } from "next-intl";
import { SelectField } from "@/components/form-fields";

export type BuildingOption = { id: string; name: string; propertyId: string; weg: boolean };
const Buildings = createContext<BuildingOption[]>([]);

/** Gebäude aller Objekte mit mehreren Häusern, für die Auswahl in den Dialogen. */
export function BuildingsProvider({ value, children }: { value: BuildingOption[]; children: React.ReactNode }) {
  return <Buildings.Provider value={value}>{children}</Buildings.Provider>;
}

/**
 * Gebäude zum Objekt des Formulars (Feld propertyId); erscheint nur bei Objekten mit mehreren Häusern, leer = ganzes
 * Objekt. `cost`: bei WEG grenzt die Untergemeinschaft Kosten ab, dort keine Auswahl.
 */
export function BuildingField({ defaultValue, cost = false }: { defaultValue?: string | null; cost?: boolean }) {
  const t = useTranslations();
  const all = useContext(Buildings);
  const [propertyId, setPropertyId] = useState("");
  const attach = useCallback((el: HTMLDivElement | null) => {
    const form = el?.closest("form");
    if (!form) return;
    const sync = () => setPropertyId((form.elements.namedItem("propertyId") as HTMLInputElement | HTMLSelectElement | null)?.value ?? "");
    sync();
    form.addEventListener("change", sync);
    return () => form.removeEventListener("change", sync);
  }, []);
  const options = all.filter((b) => b.propertyId === propertyId && !(cost && b.weg));
  return (
    <div ref={attach} className={options.length ? undefined : "hidden"} data-testid="building-field">
      {options.length > 0 && (
        <SelectField
          key={propertyId} name="buildingId" label={t("units.building")} ordered
          options={[{ value: "", label: t("statements.wholeProperty") }, ...options.map((b) => ({ value: b.id, label: b.name }))]}
          defaultValue={options.some((b) => b.id === defaultValue) ? defaultValue! : ""}
        />
      )}
    </div>
  );
}
