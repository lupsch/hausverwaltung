import { prisma } from "@/lib/prisma";
import { computeAnlageV } from "@/server/tax";
import { annuityYear, loanYear } from "@/lib/loan";
import { rentColdAt } from "@/lib/rent-components";
import { yieldKpis, yieldYear, type YieldYear } from "@/lib/yield";

const INTEREST = "SCHULDZINSEN";

/**
 * Rendite eines Objekts: Ist-Werte der letzten Jahre (Einnahmen wie Anlage V, Kosten aus den
 * Kostenpositionen, Zins/Tilgung aus den Darlehen bzw. Kostenart Schuldzinsen) und Kennzahlen.
 * Kennzahlen aus dem letzten abgeschlossenen Jahr, Bruttorendite aus der aktuellen Soll-Kaltmiete.
 * Kaufpreisrente: Zahlungen des Vertrags sind keine Kosten, sondern Zins (Ertragsanteil) und Tilgung.
 */
export async function computePropertyYield(tenantId: string, propertyId: string, now = new Date()) {
  const property = await prisma.property.findFirst({
    where: { id: propertyId, tenantId },
    select: {
      purchasePrice: true, purchaseCosts: true, purchaseDate: true,
      loans: { orderBy: { startDate: "asc" }, include: { contract: { select: { id: true, name: true } } } },
      buildings: { select: { units: { select: { leases: { select: { rentCold: true, rentColdStart: true, startDate: true, endDate: true, adjustments: { select: { type: true, effectiveDate: true, newRentCold: true, applied: true, status: true } } } } } } } },
    },
  });
  if (!property) return null;

  const leases = property.buildings.flatMap((b) => b.units.flatMap((u) => u.leases));
  const annualRentPlanned =
    Math.round(
      leases
        .filter((l) => l.startDate <= now && (!l.endDate || l.endDate >= now))
        .reduce((s, l) => s + rentColdAt(l.rentCold, l.adjustments, now, l.rentColdStart) * 12, 0) * 100,
    ) / 100;

  const current = now.getUTCFullYear();
  const firstYear = Math.max(property.purchaseDate?.getUTCFullYear() ?? current - 3, current - 4);
  const yearList = Array.from({ length: current - firstYear + 1 }, (_, i) => firstYear + i);

  const costs = await prisma.costEntry.findMany({
    where: { tenantId, propertyId, year: { in: yearList } },
    select: { year: true, type: true, amount: true, umlagefaehig: true },
  });

  const regular = property.loans.filter((l) => l.kind === "LOAN");
  const annuities = property.loans.filter((l) => l.kind === "ANNUITY" && l.contractId);
  const contractIds = annuities.map((l) => l.contractId!);
  // Rentenzahlungen: als Kosten gebucht (Einzelbuchung oder Kostenposition mit Zahlung; Jahr der Kostenposition),
  // sonst nach Zahlungsdatum
  const costSel = { year: true, umlagefaehig: true, type: true } as const;
  const [bookings, entries, annuityPayments] = contractIds.length
    ? await Promise.all([
        prisma.costBooking.findMany({
          where: { tenantId, payment: { contractId: { in: contractIds } }, costEntry: { propertyId, year: { in: yearList } } },
          select: { amount: true, payment: { select: { contractId: true } }, costEntry: { select: costSel } },
        }),
        prisma.costEntry.findMany({
          where: { tenantId, propertyId, year: { in: yearList }, payment: { contractId: { in: contractIds } }, bookings: { none: {} } },
          select: { amount: true, payment: { select: { contractId: true } }, ...costSel },
        }),
        prisma.payment.findMany({
          where: {
            tenantId, contractId: { in: contractIds }, costBookings: { none: {} }, costEntry: null,
            date: { gte: new Date(Date.UTC(firstYear, 0, 1)), lt: new Date(Date.UTC(current + 1, 0, 1)) },
          },
          select: { amount: true, direction: true, date: true, contractId: true },
        }),
      ])
    : [[], [], []];
  const annuityBooked = [
    ...bookings.map((b) => ({ amount: Number(b.amount), contractId: b.payment?.contractId, ...b.costEntry })),
    ...entries.map((e) => ({ amount: Number(e.amount), contractId: e.payment?.contractId, year: e.year, umlagefaehig: e.umlagefaehig, type: e.type })),
  ];
  const annuityPaid = (contractId: string, year: number) =>
    annuityBooked.filter((b) => b.contractId === contractId && b.year === year).reduce((s, b) => s + b.amount, 0) +
    annuityPayments
      .filter((p) => p.contractId === contractId && p.date.getUTCFullYear() === year)
      .reduce((s, p) => s + (p.direction === "AUSGANG" ? 1 : -1) * Number(p.amount), 0);

  const years: YieldYear[] = [];
  for (const year of yearList) {
    const av = await computeAnlageV(tenantId, propertyId, year);
    const inc = (k: string) => av?.income.find((r) => r.key === k)?.amount ?? 0;
    const yc = costs.filter((c) => c.year === year);
    const sum = (f: (c: (typeof yc)[number]) => boolean) => yc.filter(f).reduce((s, c) => s + Number(c.amount), 0);
    // Rate unter dem Zins (z. B. per API angelegt): Darlehen ohne Tilgung statt Fehlerseite
    const loanYears = regular.map((l) => {
      try {
        return loanYear(l, year);
      } catch {
        return loanYear({ ...l, monthlyPayment: 0 }, year);
      }
    });
    const hasLoans = regular.length > 0;
    const annYears = annuities.map((l) => annuityYear(annuityPaid(l.contractId!, year), l.interestRate));
    // als Kosten gebuchte Rente nicht doppelt zählen
    const booked = (umlagefaehig: boolean) =>
      annuityBooked.filter((b) => b.year === year && b.umlagefaehig === umlagefaehig && b.type !== INTEREST).reduce((s, b) => s + b.amount, 0);
    years.push(
      yieldYear({
        year,
        rentCold: inc("rentResidential") + inc("rentOther"),
        umlagen: inc("umlagen"),
        costsAllocable: sum((c) => c.umlagefaehig && c.type !== INTEREST) - booked(true),
        costsOther: sum((c) => !c.umlagefaehig && c.type !== INTEREST) - booked(false),
        interest: (hasLoans ? loanYears.reduce((s, y) => s + y.interest, 0) : sum((c) => c.type === INTEREST)) + annYears.reduce((s, y) => s + y.interest, 0),
        principal: loanYears.reduce((s, y) => s + y.principal, 0) + annYears.reduce((s, y) => s + y.principal, 0),
        balanceEnd: hasLoans ? loanYears.reduce((s, y) => s + y.balanceEnd, 0) : null,
      }),
    );
  }

  const basis = years.find((y) => y.year === current - 1) ?? years.at(-1) ?? null;
  const kpis = yieldKpis({
    purchasePrice: property.purchasePrice != null ? Number(property.purchasePrice) : null,
    purchaseCosts: property.purchaseCosts != null ? Number(property.purchaseCosts) : null,
    loanTotal: [...regular, ...annuities].reduce((s, l) => s + Number(l.amount), 0),
    annualRentPlanned,
    year: basis,
  });
  return { property, loans: property.loans, years, kpis, basisYear: basis?.year ?? null, annualRentPlanned };
}
