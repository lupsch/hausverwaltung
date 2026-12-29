import "server-only";
import { prisma } from "@/lib/prisma";
import { computeStatement } from "@/server/statements";
import { measureTotal } from "@/lib/unit-file";
import { rentColdAt } from "@/lib/rent-components";
import { coldSqm, coldSqmAt, unitYear, vacancyMonths, type UnitYear } from "@/lib/unit-years";

const INTEREST = "SCHULDZINSEN";
const r2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Auswertung je Einheit und Jahr (Ist): Miete und Vorauszahlungen nach Zahlungseingang, Betriebskosten aus der
 * Abrechnung des Jahres (Mieteranteil und Leerstand), nicht umlegbare Kosten nach Fläche, Maßnahmen der Einheit.
 * Jahre wie bei der Rendite des Objekts: ab Kauf, höchstens die letzten fünf.
 */
export async function loadUnitYears(tenantId: string, propertyId: string, now = new Date()): Promise<Map<string, UnitYear[]> | null> {
  const property = await prisma.property.findFirst({
    where: { id: propertyId, tenantId },
    select: {
      purchasePrice: true, purchaseCosts: true, purchaseDate: true,
      buildings: { select: { units: { select: { id: true, area: true, leases: { select: { id: true, startDate: true, endDate: true, rentCold: true, rentColdStart: true, adjustments: { select: { type: true, effectiveDate: true, newRentCold: true, applied: true, status: true } } } } } } } },
    },
  });
  if (!property) return null;
  const units = property.buildings.flatMap((b) => b.units);
  const totalArea = units.reduce((s, u) => s + Number(u.area), 0);
  const current = now.getUTCFullYear();
  const firstYear = Math.max(property.purchaseDate?.getUTCFullYear() ?? current - 4, current - 4);
  const years = Array.from({ length: current - firstYear + 1 }, (_, i) => firstYear + i);
  const leaseUnit = new Map(units.flatMap((u) => u.leases.map((l) => [l.id, u.id] as const)));

  const [charges, costs, measures] = await Promise.all([
    prisma.charge.findMany({
      where: { tenantId, leaseId: { in: [...leaseUnit.keys()] }, type: { in: ["MIETE", "NEBENKOSTEN"] }, period: { gte: new Date(Date.UTC(firstYear, 0, 1)) } },
      select: { leaseId: true, type: true, amount: true, period: true, payments: { select: { amount: true, date: true } } },
    }),
    prisma.costEntry.findMany({ where: { tenantId, propertyId, year: { in: years }, umlagefaehig: false, type: { not: INTEREST } }, select: { year: true, amount: true } }),
    prisma.unitMeasure.findMany({ where: { tenantId, propertyId, unitId: { not: null } }, include: { costs: true } }),
  ]);

  // Betriebskosten je Einheit aus der Abrechnung des Jahres
  const allocated = new Map<string, { tenants: number; vacancy: number }>();
  for (const year of years) {
    const st = await computeStatement(tenantId, propertyId, year).catch(() => null);
    for (const u of st?.units ?? []) {
      const k = `${u.id}:${year}`;
      const e = allocated.get(k) ?? { tenants: 0, vacancy: 0 };
      if (u.leaseId) e.tenants += u.allocated;
      else e.vacancy += u.allocated;
      allocated.set(k, e);
    }
  }

  const price = property.purchasePrice != null ? Number(property.purchasePrice) : null;
  const out = new Map<string, UnitYear[]>();
  for (const u of units) {
    const share = totalArea > 0 ? Number(u.area) / totalArea : 0;
    const investment = price != null && price > 0 ? (price + Number(property.purchaseCosts ?? 0)) * share : null;
    const mine = charges.filter((c) => leaseUnit.get(c.leaseId!) === u.id);
    out.set(
      u.id,
      years.map((year) => {
        const due = (type: string) => r2(mine.filter((c) => c.type === type && c.period.getUTCFullYear() === year).reduce((s, c) => s + Number(c.amount), 0));
        const paid = (type: string) =>
          r2(mine.filter((c) => c.type === type).flatMap((c) => c.payments).filter((p) => p.date.getUTCFullYear() === year).reduce((s, p) => s + Number(p.amount), 0));
        const a = allocated.get(`${u.id}:${year}`) ?? { tenants: 0, vacancy: 0 };
        return unitYear(
          {
            year,
            rentDue: due("MIETE"),
            rentPaid: paid("MIETE"),
            prepayDue: due("NEBENKOSTEN"),
            prepayPaid: paid("NEBENKOSTEN"),
            vacancyMonths: vacancyMonths(u.leases, year),
            coldSqm: coldSqm(due("MIETE"), vacancyMonths(u.leases, year), Number(u.area)),
            // Stichtag: 31.12. des Jahres, im laufenden Jahr heute
            coldSqmEnd: coldSqmAt(u.leases, year < current ? new Date(Date.UTC(year, 11, 31)) : now, Number(u.area), (l, at) => rentColdAt(l.rentCold, l.adjustments, at, l.rentColdStart)),
            costsTenants: r2(a.tenants),
            costsVacancy: r2(a.vacancy),
            costsOther: r2(costs.filter((c) => c.year === year).reduce((s, c) => s + Number(c.amount), 0) * share),
            measures: r2(measures.filter((m) => m.unitId === u.id && m.startDate.getUTCFullYear() === year).reduce((s, m) => s + measureTotal(m), 0)),
          },
          investment,
        );
      }),
    );
  }
  return out;
}
