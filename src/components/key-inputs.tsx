import { getTranslations } from "next-intl/server";
import { SelectField, TextField } from "@/components/form-fields";
import { encodeKey } from "@/lib/cost-account";

const STANDARD = ["AREA", "HEATING_AREA", "ROOMS", "UNITS", "PERSONS", "CONSUMPTION", "MEA"];

export type KeyInputValues = {
  method?: string | null; keyId?: string | null; method2?: string | null; key2Id?: string | null; share1Pct?: number | null;
  s35aKind?: string | null; s35aAmount?: number | null; s35aPct?: number | null;
};

/**
 * Umlageschlüssel-Felder: Schlüssel (Standard oder eigener des Objekts), optional zweiter Schlüssel mit Anteil,
 * optional § 35a (Arbeitskosten als Betrag bei Kosten, als Prozent bei Konten).
 */
export async function KeyInputs({
  keys = [], value, custom = false, s35a, emptyMethod = false,
}: {
  keys?: { id: string; name: string }[];
  value?: KeyInputValues;
  custom?: boolean;
  s35a?: "amount" | "pct";
  /** leere Auswahl erlauben (Kontenplan: „wie Kostenart“) */
  emptyMethod?: boolean;
}) {
  const t = await getTranslations();
  const base = [
    ...STANDARD.map((m) => ({ value: m, label: t(`allocationMethod.${m}`) })),
    ...keys.map((k) => ({ value: `KEY:${k.id}`, label: k.name })),
  ];
  const first = [
    ...(emptyMethod ? [{ value: "", label: t("keys.inherit") }] : []),
    ...base,
    ...(custom ? [{ value: "CUSTOM", label: t("allocationMethod.CUSTOM") }] : []),
  ];
  return (
    <>
      <SelectField name="method" label={t("keys.method")} options={first} defaultValue={encodeKey(value?.method, value?.keyId) || (emptyMethod ? "" : undefined)} />
      <div className="grid grid-cols-[1fr_8rem] gap-3">
        <SelectField
          name="method2"
          label={t("keys.method2")}
          options={[{ value: "", label: t("keys.none") }, ...base]}
          defaultValue={value?.method2 ? encodeKey(value.method2, value.key2Id) : ""}
        />
        <TextField name="share1Pct" label={t("keys.share1Pct")} type="number" required={false} defaultValue={value?.share1Pct ?? undefined} />
      </div>
      {s35a && (
        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <SelectField
            name="s35aKind"
            label={t("keys.s35aKind")}
            options={[{ value: "", label: t("keys.none") }, { value: "DIENSTLEISTUNG", label: t("keys.DIENSTLEISTUNG") }, { value: "HANDWERKER", label: t("keys.HANDWERKER") }]}
            defaultValue={value?.s35aKind ?? ""}
          />
          {s35a === "amount" ? (
            <TextField name="s35aAmount" label={t("keys.s35aAmount")} type="number" step="0.01" required={false} defaultValue={value?.s35aAmount ?? undefined} />
          ) : (
            <TextField name="s35aPct" label={t("keys.s35aPct")} type="number" required={false} defaultValue={value?.s35aPct ?? undefined} />
          )}
        </div>
      )}
    </>
  );
}
