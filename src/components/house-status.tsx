import { getTranslations } from "next-intl/server";
import { History } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { prisma } from "@/lib/prisma";
import { date, money } from "@/lib/format";
import { HOUSE_PARTS, houseStatus } from "@/lib/house-status";
import { measureTotal } from "@/lib/unit-file";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Measure = {
  id: string; title: string; component: string | null; startDate: Date; endDate: Date | null; unitId: string | null;
  unit: { label: string } | null; contractor: { name: string } | null; contractorId: string | null;
};

/** Hausstatus: je Bauteil die letzte Maßnahme, am Haus mit Wohnung. */
export async function HouseStatusCard({ measures, house, df }: { measures: Measure[]; house: boolean; df: string }) {
  const t = await getTranslations();
  const rows = houseStatus(measures, new Date());
  if (rows.length === 0) return null;
  return (
    <Card data-testid="house-status">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="size-4" />
          {t(house ? "houseStatus.house" : "houseStatus.unit")}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("houseStatus.part")}</TableHead>
              {house && <TableHead>{t("houseStatus.place")}</TableHead>}
              <TableHead>{t("houseStatus.last")}</TableHead>
              <TableHead>{t("houseStatus.measure")}</TableHead>
              <TableHead>{t("unitFile.contractor")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={r.measure.id + r.part}>
                <TableCell className="font-medium">
                  {rows[i - 1]?.part === r.part ? "" : HOUSE_PARTS.includes(r.part) ? t(`houseStatus.parts.${r.part}`) : r.part}
                </TableCell>
                {house && (
                  <TableCell>
                    {r.measure.unitId ? <Link href={`/units/${r.measure.unitId}?tab=file`} className="hover:underline">{r.measure.unit?.label}</Link> : t("unitFile.house")}
                  </TableCell>
                )}
                <TableCell className="tabular-nums">{date(r.date, df)}</TableCell>
                <TableCell className="whitespace-normal">
                  <a href={`#measure-${r.measure.id}`} className="hover:underline">{r.measure.title}</a>
                </TableCell>
                <TableCell>
                  {r.measure.contractorId ? <Link href={`/contractors/${r.measure.contractorId}`} className="hover:underline">{r.measure.contractor?.name}</Link> : "–"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

/** Maßnahmen der Wohnung am Mietvertrag, neueste zuerst. */
export async function LeaseMeasuresCard({ tenantId, unitId, fmt }: { tenantId: string; unitId: string; fmt: { locale: string; currency: string; df: string } }) {
  const t = await getTranslations();
  const measures = await prisma.unitMeasure.findMany({
    where: { tenantId, unitId },
    include: { costs: { select: { amount: true } }, contractor: { select: { name: true } } },
    orderBy: { startDate: "desc" },
  });
  return (
    <Card data-testid="lease-measures">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">{t("unitFile.measures")}</CardTitle>
        <Button size="sm" variant="outline" render={<Link href={`/units/${unitId}?tab=file`} />}>{t("unitFile.title")}</Button>
      </CardHeader>
      <CardContent className={measures.length ? "p-0" : undefined}>
        {measures.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("unitFile.noMeasures")}</p>
        ) : (
          <Table>
            <TableBody>
              {measures.map((x) => (
                <TableRow key={x.id}>
                  <TableCell className="w-28 tabular-nums">{date(x.startDate, fmt.df)}</TableCell>
                  <TableCell className="whitespace-normal">
                    <Link href={`/units/${unitId}?tab=file#measure-${x.id}`} className="hover:underline">{x.title}</Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{x.contractor?.name ?? ""}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(measureTotal(x), fmt.locale, fmt.currency)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
