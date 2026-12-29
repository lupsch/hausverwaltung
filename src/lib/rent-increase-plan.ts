// Zeitpunkt einer Mieterhöhung nach § 558 BGB: sofort oder warten, bis eine frühere Erhöhung aus dem
// Dreijahresfenster der Kappungsgrenze fällt. Vergleich über einen festen Zeitraum, je Variante wird danach
// erneut erhöht, sobald Sperrfrist und Kappungsgrenze es zulassen (höchstens bis zum Mietspiegel-Mittelwert).

import { rentAt, type RentStep } from "./rent-increase";

const utc = (y: number, m: number, d = 1) => new Date(Date.UTC(y, m, d));
const addMonths = (d: Date, n: number) => utc(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate());
const firstOfMonth = (d: Date) => (d.getUTCDate() === 1 ? utc(d.getUTCFullYear(), d.getUTCMonth()) : utc(d.getUTCFullYear(), d.getUTCMonth() + 1));
const cents = (n: number) => Math.floor(n * 100 + 1e-6) / 100;

export type RentPlanInput = {
  current: number; // Kaltmiete heute
  steps: RentStep[]; // bisherige Änderungen (angewandt, Staffel, zugestimmt)
  initialRent: number | null; // Miete bei Vertragsbeginn (für die Kappungsgrenze), null = unbekannt
  lastChange: Date; // letzte Änderung (Vertragsbeginn oder Anpassung)
  earliest: Date; // frühestes Wirksamwerden einer Erhöhung heute
  compMid: number | null; // Mietspiegel-Mittelwert als Monatsbetrag, null = keine Grenze bekannt
  capPercent: number; // Kappungsgrenze in %
  horizonMonths?: number; // Vergleichszeitraum ab `earliest`, Standard 72 (zwei volle Dreijahresfenster)
};

export type RentPlanRaise = { date: Date; rent: number };
export type RentPlanOption = { start: Date; raises: RentPlanRaise[]; total: number };
export type RentPlan = {
  now: RentPlanOption; // sofort erhöhen
  best: RentPlanOption; // beste Variante (kann `now` sein)
  waitGain: number; // Mehrertrag der besten Variante gegenüber sofort im Vergleichszeitraum
  horizonMonths: number;
};

/** Höchstbetrag an einem Tag: Kappungsgrenze (Miete drei Jahre vorher + capPercent) und Mietspiegel-Mittelwert. */
export function maxRentAt(day: Date, o: Pick<RentPlanInput, "initialRent" | "capPercent" | "compMid">, steps: RentStep[]): number | null {
  const base = rentAt(addMonths(day, -36), steps, o.initialRent);
  const cap = base != null && base > 0 ? cents((base * (100 + o.capPercent)) / 100) : null;
  const limits = [cap, o.compMid != null ? cents(o.compMid) : null].filter((x): x is number => x != null);
  return limits.length ? Math.min(...limits) : null;
}

function simulate(o: RentPlanInput, start: Date, horizon: number): RentPlanOption {
  const from = firstOfMonth(o.earliest);
  const steps = [...o.steps];
  let rent = o.current;
  let last = o.lastChange;
  let total = 0;
  const raises: RentPlanRaise[] = [];
  for (let i = 0; i < horizon; i++) {
    const day = addMonths(from, i);
    if (day >= start && day >= addMonths(last, 15)) {
      const max = maxRentAt(day, o, steps);
      if (max != null && max > rent + 0.005) {
        rent = max;
        last = day;
        steps.push({ effectiveDate: day, newRentCold: rent });
        raises.push({ date: day, rent });
      }
    }
    total += rent;
  }
  return { start, raises, total: Math.round(total * 100) / 100 };
}

/**
 * Sofort erhöhen oder warten: Kandidaten sind das früheste Wirksamwerden und jeder Tag, an dem eine
 * Änderung der letzten drei Jahre aus dem Fenster der Kappungsgrenze fällt. Gewählt wird die Variante mit
 * dem höchsten Mietertrag im Vergleichszeitraum, bei Gleichstand die frühere.
 */
/** Verlauf ab einem frei gewählten Monat (Dialog „Wirksam ab“): erste Erhöhung frühestens dann, danach wie die Varianten. */
export function planFrom(o: RentPlanInput, start: Date): RentPlanOption {
  return simulate(o, firstOfMonth(start), o.horizonMonths ?? 72);
}

export function planRentIncrease(o: RentPlanInput): RentPlan {
  const horizon = o.horizonMonths ?? 72;
  const from = firstOfMonth(o.earliest);
  const end = addMonths(from, horizon - 12);
  const starts = [from];
  for (const s of o.steps) {
    const out = firstOfMonth(addMonths(s.effectiveDate, 36));
    if (out > from && out <= end && !starts.some((x) => +x === +out)) starts.push(out);
  }
  starts.sort((a, b) => +a - +b);
  const options = starts.map((s) => simulate(o, s, horizon));
  const now = options[0];
  const best = options.reduce((b, x) => (x.total > b.total + 0.005 ? x : b), now);
  return { now, best, waitGain: Math.round((best.total - now.total) * 100) / 100, horizonMonths: horizon };
}
