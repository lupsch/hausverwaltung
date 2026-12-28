import { getTranslations } from "next-intl/server";
import { BarChart3 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { money } from "@/lib/format";
import { compareLabels } from "@/lib/data-table";
import type { UnitYear } from "@/lib/unit-years";
import { loadUnitYears } from "@/server/unit-years";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Fmt = { locale: string; currency: string };
const ROWS: { key: keyof UnitYear; sign?: -1; strong?: true }[] = [
  { key: "rentDue" },
  { key: "rentPaid" },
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

/** Hausakte: Einheiten des Objekts im Vergleich für das letzte volle Jahr. */
export async function UnitsCompareCard({ tenantId, propertyId, fmt }: { tenantId: string; propertyId: string; fmt: Fmt }) {
  const t = await getTranslations("unitYears");
  const data = await loadUnitYears(tenantId, propertyId);
  if (!data?.size) return null;
  const units = await prisma.unit.findMany({ where: { tenantId, building: { propertyId } }, select: { id: true, label: true } });
  const year = new Date().getUTCFullYear() - 1;
  const rows = units
    .map((u) => ({ label: u.label, y: data.get(u.id)?.find((x) => x.year === year) }))
    .filter((r) => r.y)
    .sort((a, b) => compareLabels(a.label, b.label));
  if (!rows.length) return null;
  const cols: (keyof UnitYear)[] = ["rentPaid", "vacancyMonths", "costsVacancy", "costsOther", "measures", "result", "yieldPct"];
  return (
    <Card data-testid="units-compare">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BarChart3 className="size-4" />
          {t("compare", { year })}
        </CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("unit")}</TableHead>
              {cols.map((c) => (
                <TableHead key={c} className="text-right">{t(c)}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.label}>
                <TableCell className="font-medium">{r.label}</TableCell>
                {cols.map((c) => (
                  <TableCell key={c} className={`text-right tabular-nums${c === "result" ? " font-medium" : ""}`}>
                    {cell(c, r.y![c] as number | null, fmt)}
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
