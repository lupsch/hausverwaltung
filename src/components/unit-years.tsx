import { getTranslations } from "next-intl/server";
import { BarChart3 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { money } from "@/lib/format";
import { sqm } from "@/lib/unit-years";
import { compareLabels } from "@/lib/data-table";
import type { UnitYear } from "@/lib/unit-years";
import { loadUnitYears } from "@/server/unit-years";
import { rentIncreaseCandidates } from "@/server/rent-index";
import { UnitsCompareTable } from "@/components/units-compare-table";
import { YearResultChart } from "@/components/unit-charts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { withinLease } from "@/lib/rent-stages";

type Fmt = { locale: string; currency: string };
const ROWS: { key: keyof UnitYear; sign?: -1; strong?: true }[] = [
  { key: "rentDue" },
  { key: "rentPaid" },
  { key: "coldSqm" },
  { key: "coldSqmEnd" },
  { key: "prepayDue" },
  { key: "prepayPaid" },
  { key: "vacancyMonths" },
  { key: "costsTenants", sign: -1 },
  { key: "costsVacancy", sign: -1 },
  { key: "costsOther", sign: -1 },
  { key: "measures", sign: -1 },
  { key: "result", strong: true },
  { key: "yieldPct" },
];

function cell(k: keyof UnitYear, v: number | null, fmt: Fmt) {
  if (v == null) return "–";
  if (k === "vacancyMonths") return String(v).replace(".", ",");
  if (k === "yieldPct") return `${String(v).replace(".", ",")} %`;
  if (k === "coldSqm" || k === "coldSqmEnd") return `${sqm(v, fmt.locale)} €/m²`;
  return money(v, fmt.locale, fmt.currency);
}

/** Wohnungsakte: Auswertung der Einheit Jahr für Jahr (Ist). */
export async function UnitYearsCard({ tenantId, propertyId, unitId, fmt }: { tenantId: string; propertyId: string; unitId: string; fmt: Fmt }) {
  const t = await getTranslations("unitYears");
  const years = (await loadUnitYears(tenantId, propertyId))?.get(unitId) ?? [];
  if (!years.length) return null;
  return (
    <Card data-testid="unit-years">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BarChart3 className="size-4" />
          {t("title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        {years.length > 1 && <YearResultChart years={years.map((y) => ({ year: y.year, result: y.result }))} fmt={fmt} label={t("result")} />}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead />
              {years.map((y) => (
                <TableHead key={y.year} className="text-right">{y.year}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {ROWS.map((r) => (
              <TableRow key={r.key} className={r.strong ? "font-medium" : undefined}>
                <TableCell className={r.strong ? undefined : "text-muted-foreground"}>{t(r.key)}</TableCell>
                {years.map((y) => (
                  <TableCell key={y.year} className="text-right tabular-nums">
                    {cell(r.key, y[r.key] as number | null, fmt)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

/** Hausakte: Einheiten des Objekts im Vergleich, Jahr wählbar (Standard: laufendes Jahr). */
export async function UnitsCompareCard({ tenantId, propertyId, fmt }: { tenantId: string; propertyId: string; fmt: Fmt }) {
  const t = await getTranslations("unitYears");
  const tUnits = await getTranslations("units");
  const data = await loadUnitYears(tenantId, propertyId);
  if (!data?.size) return null;
  const now = new Date();
  // Je Einheit: laufender und künftige Verträge (aktueller Mieter, feststehende künftige Kaltmieten)
  const units = await prisma.unit.findMany({
    where: { tenantId, building: { propertyId } },
    select: {
      id: true, label: true, area: true, excludeFromOccupancy: true,
      leases: {
        where: { OR: [{ endDate: null }, { endDate: { gte: now } }] },
        orderBy: { startDate: "asc" },
        select: {
          startDate: true, endDate: true, rentCold: true,
          renters: { select: { person: { select: { firstName: true, lastName: true } } } },
          adjustments: { where: { effectiveDate: { gt: now } }, select: { type: true, status: true, effectiveDate: true, newRentCold: true }, orderBy: { effectiveDate: "asc" } },
        },
      },
    },
  });
  // mögliche Mieterhöhung (§ 558) laut Mieterhöhungs-Prüfung: Vorschlag, frühestens wirksam ab
  const { candidates } = await rentIncreaseCandidates(tenantId, now);
  const possibleBy = new Map(
    candidates
      .filter((c) => c.suggestion != null && !c.pending && c.limit && !c.limit.reached && (!c.lease.endDate || c.lease.endDate >= c.effectiveFrom))
      .map((c) => [c.lease.unit.id, c]),
  );
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const rows = units
    .map((u) => {
      const area = Number(u.area);
      const perSqm = (cold: number) => (area > 0 ? Math.round((cold / area) * 100) / 100 : 0);
      const running = u.leases.find((l) => l.startDate <= now);
      const future = area > 0
        ? u.leases.flatMap((l) => [
            ...(l.startDate > now ? [{ date: day(l.startDate), cold: Number(l.rentCold), reason: "NEW" }] : []),
            ...l.adjustments
              .filter((a) => (a.type !== "ZUSTIMMUNG" || a.status === "ZUGESTIMMT") && withinLease(a.effectiveDate, l.endDate))
              .map((a) => ({ date: day(a.effectiveDate), cold: Number(a.newRentCold), reason: a.type as string })),
          ])
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((f) => ({ ...f, sqm: perSqm(f.cold) }))
        : [];
      const c = area > 0 ? possibleBy.get(u.id) : undefined;
      return {
        id: u.id,
        label: u.label,
        tenant: running ? running.renters.map((r) => [r.person.firstName, r.person.lastName].filter(Boolean).join(" ")).join(", ") || null : u.excludeFromOccupancy ? tUnits("excludeFromOccupancy") : null,
        years: data.get(u.id) ?? [],
        future,
        possible: c ? { date: day(c.effectiveFrom), cold: c.suggestion!, sqm: perSqm(c.suggestion!), limit: c.limit!.by as string } : null,
      };
    })
    .filter((r) => r.years.length)
    .sort((a, b) => compareLabels(a.label, b.label));
  const years = [...new Set(rows.flatMap((r) => r.years.map((y) => y.year)))].sort((a, b) => b - a);
  if (!years.length) return null;
  const current = new Date().getUTCFullYear();
  const initial = years.includes(current) ? current : years[0];
  const labels: Record<string, string> = Object.fromEntries((["unit", "metric", "rentPaid", "coldSqm", "coldSqmEnd", "coldSqmTab", "future", "possible", "vacant", "vacancyMonths", "costsVacancy", "costsOther", "measures", "result", "yieldPct"] as const).map((k) => [k, t(k)]));
  for (const k of ["STAFFEL", "INDEX", "ZUSTIMMUNG", "FREI", "NEW"] as const) labels[`reason.${k}`] = t(`reason.${k}`);
  for (const k of ["MIETSPIEGEL", "KAPPUNG"] as const) labels[`limit.${k}`] = t(`limit.${k}`);
  // Vergleich: kurze Spaltenköpfe und Legende
  for (const k of ["legendAvg", "legendEnd", "coldSqmEnd", "vacancyMonths", "costsVacancy", "costsOther"] as const) labels[k] = t(`short.${k}`);
  return <UnitsCompareTable title={t("compareTitle")} labels={labels} rows={rows} years={years} initial={initial} fmt={fmt} />;
}
