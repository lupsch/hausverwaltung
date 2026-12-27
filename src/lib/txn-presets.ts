/** Schnellauswahl Zeitraum der Umsatzliste als von/bis (inklusive). */
export const TXN_PERIODS = ["thisMonth", "lastMonth", "thisYear"] as const;
export type TxnPeriod = (typeof TXN_PERIODS)[number];

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function periodRange(p: TxnPeriod, today: Date): { from: string; to: string } {
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  if (p === "thisYear") return { from: `${y}-01-01`, to: `${y}-12-31` };
  const k = p === "thisMonth" ? m : m - 1;
  return { from: iso(new Date(Date.UTC(y, k, 1))), to: iso(new Date(Date.UTC(y, k + 1, 0))) };
}

/** Welche Schnellauswahl zu von/bis passt; „all“ ohne beide, null bei eigenem Zeitraum. */
export function activePeriod(from: string | undefined, to: string | undefined, today: Date): TxnPeriod | "all" | null {
  if (!from && !to) return "all";
  return TXN_PERIODS.find((p) => {
    const r = periodRange(p, today);
    return r.from === from && r.to === to;
  }) ?? null;
}
