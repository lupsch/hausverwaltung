import { monthShare } from "@/lib/rent-components";

// Wirtschaftliche Auswertung je Einheit und Jahr nach Ist-Zahlen.

export type UnitYear = {
  year: number;
  rentDue: number; // Sollstellung Miete (kalt inkl. Stellplatz o. Ä.)
  rentPaid: number; // im Jahr gezahlt
  prepayDue: number; // Sollstellung Vorauszahlungen
  prepayPaid: number;
  vacancyMonths: number; // Monate ohne Mietvertrag (anteilig)
  costsTenants: number; // auf Mieter umgelegte Betriebskosten der Einheit
  costsVacancy: number; // umlagefähige Kosten, die der Eigentümer im Leerstand trägt
  costsOther: number; // nicht umlegbare Kosten, Anteil nach Fläche
  measures: number; // Maßnahmen der Einheit (Beginn im Jahr)
  result: number; // Einnahmen − Ausgaben
  yieldPct: number | null; // Ergebnis / Investitionsanteil
};

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Leerstand im Kalenderjahr in Monaten (anteilig nach Tagen). */
export function vacancyMonths(leases: { startDate: Date; endDate: Date | null }[], year: number): number {
  let occupied = 0;
  for (let m = 0; m < 12; m++) occupied += Math.min(1, leases.reduce((s, l) => s + monthShare(l.startDate, l.endDate, year, m), 0));
  return Math.round((12 - occupied) * 10) / 10;
}

/** Ergebnis und Rendite aus den Summen eines Jahres. */
export function unitYear(o: Omit<UnitYear, "result" | "yieldPct">, investment: number | null): UnitYear {
  const result = r2(o.rentPaid + o.prepayPaid - o.costsTenants - o.costsVacancy - o.costsOther - o.measures);
  return { ...o, result, yieldPct: investment && investment > 0 ? Math.round((result / investment) * 1000) / 10 : null };
}
