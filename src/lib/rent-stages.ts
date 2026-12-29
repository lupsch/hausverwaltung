import {
  monthlyPrepaymentAt,
  recurringComponentAmountAt,
  rentColdAt,
  type RentAdjustmentLike,
  type RentComponentLike,
} from "@/lib/rent-components";

export type RentStage = {
  from: Date;
  /** Anlass: Vertragsbeginn, Art der Mietanpassung oder Änderung der Bestandteile */
  reason: "START" | "STAFFEL" | "INDEX" | "ZUSTIMMUNG" | "FREI" | "COMPONENTS";
  cold: number;
  prepayment: number;
  warm: number;
};

const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const nextMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
const cents = (x: number) => Math.round(x * 100) / 100;

/** Wirkt die Anpassung auf die Kaltmiete (wie rentColdAt)? */
const counts = (a: RentAdjustmentLike) =>
  a.type === "STAFFEL" || a.type === "FREI" || (a.type === "ZUSTIMMUNG" && a.status === "ZUGESTIMMT") || a.applied;

/**
 * Mietverlauf eines Vertrags: je Änderung (Beginn, Mietanpassung, geänderte Bestandteile) Kaltmiete,
 * Vorauszahlungen und Warmmiete ab diesem Monat. Gleiche aufeinanderfolgende Stände werden zusammengefasst.
 */
export function rentHistory(lease: {
  startDate: Date;
  endDate: Date | null;
  rentCold: unknown;
  rentColdStart?: unknown;
  adjustments: RentAdjustmentLike[];
  components: RentComponentLike[];
}): RentStage[] {
  const start = monthStart(lease.startDate);
  const end = lease.endDate ? monthStart(lease.endDate) : null;
  const points = new Map<number, RentStage["reason"]>([[start.getTime(), "START"]]);
  for (const c of lease.components) {
    if (c.effectiveDate) points.set(monthStart(c.effectiveDate).getTime(), points.get(monthStart(c.effectiveDate).getTime()) ?? "COMPONENTS");
    if (c.endDate) points.set(nextMonth(c.endDate).getTime(), points.get(nextMonth(c.endDate).getTime()) ?? "COMPONENTS");
  }
  // Mietanpassungen haben Vorrang vor geänderten Bestandteilen im selben Monat
  for (const a of lease.adjustments.filter(counts)) {
    const t = monthStart(a.effectiveDate).getTime();
    if (points.get(t) !== "START") points.set(t, a.type as RentStage["reason"]);
  }
  const out: RentStage[] = [];
  for (const t of [...points.keys()].sort((a, b) => a - b)) {
    if (t < start.getTime() || (end && t > end.getTime())) continue;
    const at = new Date(t);
    const cold = cents(rentColdAt(lease.rentCold, lease.adjustments, at, lease.rentColdStart));
    const prepayment = cents(monthlyPrepaymentAt(lease.components, at));
    const warm = cents(cold + recurringComponentAmountAt(lease.components, at));
    const last = out[out.length - 1];
    if (last && last.cold === cold && last.prepayment === prepayment && last.warm === warm) continue;
    out.push({ from: at, reason: points.get(t)!, cold, prepayment, warm });
  }
  return out;
}

/** Anpassung fällt in die Vertragslaufzeit: Staffelstufen u. a. nach dem Vertragsende gelten nicht mehr. */
export function withinLease(effectiveDate: Date, endDate: Date | null | undefined): boolean {
  return !endDate || effectiveDate <= endDate;
}
