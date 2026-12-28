import { intlLocale } from "@/lib/format";

/** Veränderung der Kaltmiete wie im Mietverlauf: „+5,25 % · +0,45 €/m²“; null ohne Vergleichswert */
export function rentChange(prev: number | null | undefined, next: number, area: number, locale: string): string | null {
  if (prev == null || !(prev > 0) || !Number.isFinite(next)) return null;
  const f = new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = (v: number) => `${v > 0.00499 ? "+" : v < -0.00499 ? "−" : "±"}${f.format(Math.abs(v))}`;
  const pct = `${signed(((next - prev) / prev) * 100)} %`;
  return area > 0 ? `${pct} · ${signed((next - prev) / area)} €/m²` : pct;
}
