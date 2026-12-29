"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { money } from "@/lib/format";
import { sqm, type UnitYear } from "@/lib/unit-years";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CompareBars, UnitLabel, type CompareMetric, type CompareUnit, type FutureRent, type PossibleRent } from "@/components/unit-charts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const COLS = ["rentPaid", "coldSqmEnd", "vacancyMonths", "costsVacancy", "costsOther", "measures", "result", "yieldPct"] as const;

export function UnitsCompareTable({
  title, labels, rows, years, initial, fmt,
}: {
  title: string;
  labels: Record<string, string>;
  rows: (CompareUnit & { years: UnitYear[]; future: FutureRent[]; possible: PossibleRent | null })[];
  years: number[];
  initial: number;
  fmt: { locale: string; currency: string };
}) {
  const [year, setYear] = useState(initial);
  const [metric, setMetric] = useState<CompareMetric>("result");
  const cell = (k: (typeof COLS)[number], v: number | null) => {
    if (v == null) return "–";
    if (k === "vacancyMonths") return String(v).replace(".", ",");
    if (k === "yieldPct") return `${String(v).replace(".", ",")} %`;
    if (k === "coldSqmEnd") return `${sqm(v, fmt.locale)} €/m²`;
    return money(v, fmt.locale, fmt.currency);
  };
  return (
    <Card data-testid="units-compare">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <BarChart3 className="size-4" />
          {title}
        </CardTitle>
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="h-8 rounded-lg border bg-background px-2 text-sm"
          aria-label={title}
          data-testid="units-compare-year"
        >
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <CompareBars
          rows={rows.map((r) => {
            const y = r.years.find((x) => x.year === year);
            return { id: r.id, label: r.label, tenant: r.tenant, future: r.future, possible: r.possible, values: y ? { result: y.result, rentPaid: y.rentPaid, coldSqm: y.coldSqm, coldSqmEnd: y.coldSqmEnd, yieldPct: y.yieldPct, vacancyMonths: y.vacancyMonths } : {} };
          })}
          fmt={fmt}
          labels={labels}
          metric={metric}
          onMetric={setMetric}
        />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{labels.unit}</TableHead>
              {COLS.map((c) => (
                <TableHead key={c} className="text-right">{labels[c]}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const y = r.years.find((x) => x.year === year);
              return (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">
                    <UnitLabel unit={r} vacant={labels.vacant} />
                  </TableCell>
                  {COLS.map((c) => (
                    <TableCell key={c} className={`text-right tabular-nums${c === "result" ? " font-medium" : ""}`}>
                      {y ? cell(c, y[c] as number | null) : "–"}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
