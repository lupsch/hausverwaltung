import { consumptions, type Consumption } from "@/lib/meter-consumption";

const DAY = 86_400_000;
/** Ablesung zu Ein- oder Auszug: so viele Tage darf sie neben dem Vertragsbeginn bzw. -ende liegen */
export const HANDOVER_DAYS = 14;

type Row = { id: string; date: Date; value: number };

/**
 * Ablesungen der Mietzeit (#368). Fehlt eine Ablesung rund um Einzug oder Auszug, zählt die nächstgelegene
 * kurz davor bzw. danach. Der Verbrauch beginnt mit der ersten Ablesung der Mietzeit, nicht beim Vormieter.
 */
export function leaseReadings<T extends Row>(readings: T[], start: Date, end: Date | null): { reading: T; consumption: Consumption }[] {
  const s = start.getTime();
  const e = end?.getTime() ?? Infinity;
  const near = HANDOVER_DAYS * DAY;
  const asc = [...readings].sort((a, b) => a.date.getTime() - b.date.getTime());
  const at = (r: T) => r.date.getTime();
  const rows = asc.filter((r) => at(r) >= s && at(r) <= e);
  if (!rows.some((r) => at(r) <= s + near)) {
    const before = asc.filter((r) => at(r) < s && at(r) >= s - near).at(-1);
    if (before) rows.unshift(before);
  }
  if (!rows.some((r) => at(r) >= Math.max(s, e - near))) {
    const after = asc.find((r) => at(r) > e && at(r) <= e + near);
    if (after) rows.push(after);
  }
  const used = consumptions(rows);
  return rows.map((reading) => ({ reading, consumption: used.get(reading.id)! })).reverse();
}
