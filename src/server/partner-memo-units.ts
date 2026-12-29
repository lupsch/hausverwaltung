import "server-only";
import { prisma } from "@/lib/prisma";
import { monthlyPrepaymentAt } from "@/lib/rent-components";
import { initialRent } from "@/lib/rent-increase-db";
import type { RentStep } from "@/lib/rent-increase";
import { planRentIncrease, type RentPlan } from "@/lib/rent-increase-plan";
import type { RentCheck } from "@/server/rent-index";
import { nkSuggestion } from "@/server/fixed-texts";

/** Je Einheit der Entscheidungsvorlage: Plan (sofort/beste Variante), NK heute und Vorschlag aus der letzten Abrechnung. */
export type MemoUnit = {
  c: RentCheck;
  plan: RentPlan;
  nkCurrent: number;
  nkSuggest: { year: number; amount: number } | null;
};

/** Für den Dialog: nur, was der Browser braucht. */
export type MemoUnitView = {
  leaseId: string;
  unit: string;
  tenant: string;
  current: number;
  best: { date: string; rent: number } | null;
  now: { date: string; rent: number } | null;
  nkCurrent: number;
  nkSuggest: number | null;
};

function stepsOf(c: RentCheck): RentStep[] {
  return c.lease.adjustments
    .filter((a) => a.applied || a.type === "STAFFEL" || (a.type === "ZUSTIMMUNG" && a.status === "ZUGESTIMMT"))
    .map((a) => ({ effectiveDate: a.effectiveDate, newRentCold: Number(a.newRentCold) }));
}

export function renterNames(c: RentCheck) {
  return c.lease.renters.map((r) => [r.person.firstName, r.person.lastName].filter(Boolean).join(" ")).join(", ");
}

export async function memoUnits(tenantId: string, checks: RentCheck[], now = new Date()): Promise<MemoUnit[]> {
  const ids = checks.map((c) => c.lease.id);
  const [components, nk] = await Promise.all([
    prisma.rentComponent.findMany({ where: { leaseId: { in: ids }, tenantId } }),
    nkSuggestion(tenantId, ids),
  ]);
  return checks
    .map((c) => {
      const l = c.lease;
      const plan = planRentIncrease({
        current: c.current,
        steps: stepsOf(c),
        initialRent: initialRent(Number(l.rentCold), l.adjustments, l.rentColdStart),
        lastChange: c.lastChange,
        earliest: c.effectiveFrom,
        compMid: c.comp?.monthly.mid ?? null,
        capPercent: l.unit.building.property.rentCapPercent,
      });
      return {
        c,
        plan,
        nkCurrent: monthlyPrepaymentAt(components.filter((x) => x.leaseId === l.id), now),
        nkSuggest: nk.get(l.id) ?? null,
      };
    })
    .sort((a, b) => a.c.lease.unit.label.localeCompare(b.c.lease.unit.label, "de", { numeric: true }));
}

export function memoUnitView(u: MemoUnit): MemoUnitView {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const first = u.plan.best.raises[0];
  const now = u.plan.now.raises[0];
  return {
    leaseId: u.c.lease.id,
    unit: u.c.lease.unit.label,
    tenant: renterNames(u.c),
    current: u.c.current,
    best: first ? { date: iso(first.date), rent: first.rent } : null,
    now: now ? { date: iso(now.date), rent: now.rent } : null,
    nkCurrent: u.nkCurrent,
    nkSuggest: u.nkSuggest?.amount ?? null,
  };
}
