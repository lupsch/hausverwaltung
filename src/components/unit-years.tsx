import { getTranslations } from "next-intl/server";
import { BarChart3 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { money } from "@/lib/format";
import { sqm } from "@/lib/unit-years";
import { compareLabels } from "@/lib/data-table";
import type { UnitYear } from "@/lib/unit-years";
import { loadUnitYears } from "@/server/unit-years";
import { UnitsCompareTable } from "@/components/units-compare-table";
import { YearResultChart } from "@/components/unit-charts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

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
  const data = await loadUnitYears(tenantId, propertyId);
  if (!data?.size) return null;
  const now = new Date();
  // Künftige Staffeln des heute laufenden Vertrags je Einheit
  const units = await prisma.unit.findMany({
    where: { tenantId, building: { propertyId } },
    select: {
      id: true, label: true, area: true,
      leases: {
        where: { startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] },
        select: { adjustments: { where: { type: "STAFFEL", effectiveDate: { gt: now } }, select: { effectiveDate: true, newRentCold: true }, orderBy: { effectiveDate: "asc" } } },
      },
    },
  });
  const rows = units
    .map((u) => ({
      label: u.label,
      years: data.get(u.id) ?? [],
      future: Number(u.area) > 0
        ? u.leases.flatMap((l) => l.adjustments).map((a) => ({ date: a.effectiveDate.toISOString().slice(0, 10), cold: Number(a.newRentCold), sqm: Math.round((Number(a.newRentCold) / Number(u.area)) * 100) / 100 }))
        : [],
    }))
    .filter((r) => r.years.length)
    .sort((a, b) => compareLabels(a.label, b.label));
  const years = [...new Set(rows.flatMap((r) => r.years.map((y) => y.year)))].sort((a, b) => b - a);
  if (!years.length) return null;
  const current = new Date().getUTCFullYear();
  const initial = years.includes(current) ? current : years[0];
  const labels = Object.fromEntries((["unit", "metric", "rentPaid", "coldSqm", "coldSqmEnd", "coldSqmTab", "staffel", "staffelShort", "vacancyMonths", "costsVacancy", "costsOther", "measures", "result", "yieldPct"] as const).map((k) => [k, t(k)]));
  // Vergleich: kurze Spaltenköpfe und Legende
  for (const k of ["legendAvg", "legendEnd", "coldSqmEnd", "vacancyMonths", "costsVacancy", "costsOther"] as const) labels[k] = t(`short.${k}`);
  return <UnitsCompareTable title={t("compareTitle")} labels={labels} rows={rows} years={years} initial={initial} fmt={fmt} />;
}
