import { monthShare } from "@/lib/rent-components";
import { intlLocale } from "@/lib/format";

// Wirtschaftliche Auswertung je Einheit und Jahr nach Ist-Zahlen.

export type UnitYear = {
  year: number;
  rentDue: number; // Sollstellung Miete (kalt inkl. Stellplatz o. Ä.)
  rentPaid: number; // im Jahr gezahlt
  prepayDue: number; // Sollstellung Vorauszahlungen
  prepayPaid: number;
  vacancyMonths: number; // Monate ohne Mietvertrag (anteilig)
  coldSqm: number | null; // Ø Kaltmiete (Soll) je m² und vermietetem Monat
  coldSqmEnd: number | null; // Kaltmiete je m² am Jahresende, im laufenden Jahr heute; null bei Leerstand
  costsTenants: number; // auf Mieter umgelegte Betriebskosten der Einheit
  costsVacancy: number; // umlagefähige Kosten, die der Eigentümer im Leerstand trägt
  costsOther: number; // nicht umlegbare Kosten, Anteil nach Fläche
  measures: number; // Maßnahmen der Einheit (Beginn im Jahr)
  result: number; // Einnahmen − Ausgaben
  yieldPct: number | null; // Ergebnis / Investitionsanteil
};

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Zahl mit genau zwei Nachkommastellen (€/m²). */
export const sqm = (v: number, locale: string) =>
  new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);

/** Leerstand im Kalenderjahr in Monaten (anteilig nach Tagen). */
export function vacancyMonths(leases: { startDate: Date; endDate: Date | null }[], year: number): number {
  let occupied = 0;
  for (let m = 0; m < 12; m++) occupied += Math.min(1, leases.reduce((s, l) => s + monthShare(l.startDate, l.endDate, year, m), 0));
  return Math.round((12 - occupied) * 10) / 10;
}

/** Ø Kaltmiete je m² und vermietetem Monat; null ohne Fläche oder ohne Vermietung. */
export function coldSqm(rentDue: number, vacancy: number, area: number): number | null {
  const months = 12 - vacancy;
  return area > 0 && months > 0 && rentDue > 0 ? r2(rentDue / months / area) : null;
}

/** Kaltmiete je m² des Vertrags, der am Stichtag läuft; null ohne Fläche oder bei Leerstand. */
export function coldSqmAt<L extends { startDate: Date; endDate: Date | null }>(leases: L[], at: Date, area: number, cold: (l: L, at: Date) => number): number | null {
  const l = leases.find((x) => x.startDate <= at && (!x.endDate || x.endDate >= at));
  return l && area > 0 ? r2(cold(l, at) / area) : null;
}

/** Ergebnis und Rendite aus den Summen eines Jahres. */
export function unitYear(o: Omit<UnitYear, "result" | "yieldPct">, investment: number | null): UnitYear {
  const result = r2(o.rentPaid + o.prepayPaid - o.costsTenants - o.costsVacancy - o.costsOther - o.measures);
  return { ...o, result, yieldPct: investment && investment > 0 ? Math.round((result / investment) * 1000) / 10 : null };
}
