import { FileText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { leaseAccount } from "@/lib/lease-account";
import { prisma } from "@/lib/prisma";
import { date, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { csvDate, csvNumber } from "@/lib/data-table";
import { leaseReadings } from "@/lib/lease-readings";
import { DataBody, DataRow, DataTable, SortHead } from "@/components/data-table";
import { ConsumptionCell, MeterTypeBadge } from "@/components/meter-badges";
import { TabNav } from "@/components/tab-nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DocumentPreview } from "@/components/document-preview";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const LEASE_TABS = ["overview", "payments", "meters", "communication", "statements", "documents", "notes"] as const;
export type LeaseTab = (typeof LEASE_TABS)[number];
export const leaseTab = (v: string | undefined): LeaseTab => ((LEASE_TABS as readonly string[]).includes(v ?? "") ? (v as LeaseTab) : "overview");

/** Reiter eines Mietvertrags, mit Anzahl wo es eine gibt. */
export async function LeaseNav({ leaseId, active, counts }: { leaseId: string; active: LeaseTab; counts: Partial<Record<LeaseTab, number>> }) {
  const t = await getTranslations("leaseTabs");
  return <TabNav base={`/leases/${leaseId}`} testId="lease" active={active} tabs={LEASE_TABS.map((k) => ({ key: k, label: t(k), count: counts[k] }))} />;
}

type Fmt = { locale: string; currency: string; df: string };

/** Zahlungen: je Monat Soll, gezahlt, offen und die Bankumsätze dazu. */
export async function LeasePayments({ leaseId, account, fmt }: { leaseId: string; account: ReturnType<typeof leaseAccount>; fmt: Fmt }) {
  const t = await getTranslations();
  const m = (n: number) => money(n, fmt.locale, fmt.currency);
  const month = (key: string) => new Intl.DateTimeFormat(fmt.locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));
  const years = [...new Set(account.months.map((g) => g.month.slice(0, 4)))];
  return (
    <Card>
      <CardContent className="p-0">
        {years.length > 0 && (
          <form action={`/api/leases/${leaseId}/payments`} target="_blank" className="flex justify-end gap-2 px-4 pb-2" data-testid="lease-payments-pdf">
            <select name="year" aria-label={t("leaseTabs.year")} defaultValue="" className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30">
              <option value="">{t("leaseTabs.allYears")}</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <Button type="submit" size="sm" variant="outline"><FileText className="size-4" /> {t("leaseTabs.paymentsPdf")}</Button>
          </form>
        )}
        {account.months.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">{t("leaseTabs.noCharges")}</p>
        ) : (
          <Table data-testid="lease-payments">
            <TableHeader>
              <TableRow>
                <TableHead>{t("leaseTabs.month")}</TableHead>
                <TableHead>{t("leaseTabs.parts")}</TableHead>
                <TableHead className="text-right">{t("leaseTabs.due")}</TableHead>
                <TableHead className="text-right">{t("leaseTabs.paid")}</TableHead>
                <TableHead className="text-right">{t("finances.open")}</TableHead>
                <TableHead>{t("leaseTabs.received")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {account.months.map((g) => (
                <TableRow key={g.month} data-testid={`lease-month-${g.month}`} className={g.future ? "text-muted-foreground" : undefined}>
                  <TableCell className="font-medium">{month(g.month)}</TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground">
                    {g.rows.map((r) => `${r.description || t(`chargeType.${r.type}`)} ${m(r.due)}`).join(" · ")}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{m(g.due)}</TableCell>
                  <TableCell className="text-right tabular-nums">{m(g.paid)}</TableCell>
                  <TableCell
                    className={cn("text-right tabular-nums", g.open > 0.004 && !g.future ? "font-medium text-destructive" : g.waivedOpen > 0.004 && "text-muted-foreground")}
                    data-testid={`lease-open-${g.month}`}
                  >
                    {m(g.open > 0.004 ? g.open : g.waivedOpen || g.open)}
                    {g.waivedOpen > 0.004 && (
                      <span className="block text-xs text-muted-foreground" title={g.rows.map((r) => r.waived).filter(Boolean).join("\n") || undefined}>
                        {g.open > 0.004 ? t("finances.monthWaived", { amount: m(g.waivedOpen) }) : t("finances.statusWAIVED")}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {g.payments.map((p) => (
                      <Link key={p.id} href={`/finances/review?id=${p.id}`} className="mr-3 whitespace-nowrap hover:underline" data-testid={`lease-payment-${p.id}`}>
                        {date(p.date, fmt.df)} · {m(p.amount)}
                      </Link>
                    ))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/** Festgeschriebene Nebenkostenabrechnungen dieses Vertrags mit Ergebnis, Versand und PDF. */
export async function LeaseStatements({ tenantId, leaseId, fmt }: { tenantId: string; leaseId: string; fmt: Fmt }) {
  const t = await getTranslations();
  const lines = await prisma.statementRunLine.findMany({
    where: { leaseId, run: { tenantId } },
    select: { id: true, balance: true, flatRate: true, sentAt: true, document: { select: { id: true, name: true } }, run: { select: { year: true, propertyId: true, active: true } } },
    orderBy: [{ run: { year: "desc" } }, { run: { finalizedAt: "desc" } }],
  });
  const m = (n: number) => money(n, fmt.locale, fmt.currency);
  return (
    <Card>
      <CardContent className="p-0">
        {lines.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">{t("leaseTabs.noStatements")}</p>
        ) : (
          <Table data-testid="lease-statements">
            <TableHeader>
              <TableRow>
                <TableHead>{t("leaseTabs.year")}</TableHead>
                <TableHead className="text-right">{t("leaseTabs.result")}</TableHead>
                <TableHead>{t("leaseTabs.sent")}</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l) => {
                const b = Number(l.balance);
                return (
                  <TableRow key={l.id}>
                    <TableCell className="font-medium">
                      <Link href={`/statements?propertyId=${l.run.propertyId}&year=${l.run.year}`} className="hover:underline">{l.run.year}</Link>
                      {!l.run.active && <Badge variant="outline" className="ml-2">{t("leaseTabs.superseded")}</Badge>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {l.flatRate ? t("rentComponentType.PAUSCHALE") : `${b >= 0 ? t("leaseTabs.credit") : t("leaseTabs.backpay")} ${m(Math.abs(b))}`}
                    </TableCell>
                    <TableCell>{l.sentAt ? date(l.sentAt, fmt.df) : <Badge variant="outline">{t("leaseTabs.notSent")}</Badge>}</TableCell>
                    <TableCell className="text-right">
                      {l.document && (
                        <DocumentPreview id={l.document.id} name={l.document.name} mime="application/pdf" label={<span className="inline-flex items-center gap-1"><FileText className="size-4" />PDF</span>} />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/** Zählerstände der Mietzeit mit Verbrauch und Ablesegrund (#368). */
export async function LeaseMeters({ tenantId, lease, fmt }: { tenantId: string; lease: { unitId: string; startDate: Date; endDate: Date | null }; fmt: Fmt }) {
  const t = await getTranslations();
  const meters = await prisma.meter.findMany({
    where: { tenantId, unitId: lease.unitId },
    include: { readings: true },
    orderBy: [{ type: "asc" }, { createdAt: "asc" }],
  });
  const rows = meters.flatMap((meter) =>
    leaseReadings(meter.readings.map((r) => ({ ...r, value: Number(r.value) })), lease.startDate, lease.endDate).map((x) => ({ meter, ...x })),
  );
  return (
    <Card>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">{t("unitDetail.noReadings")}</p>
        ) : (
          <DataTable name="leaseMeters"
            csvName={t("meters.title")}
            csvColumns={[t("fields.date"), t("fields.meterType"), t("fields.serialNo"), t("meters.location"), t("fields.value"), t("meters.consumption"), t("meters.reason"), t("fields.note")]}
            defaultSort="date:desc" filters={[{ col: "meter", label: t("fields.meterType"), options: meters.filter((m) => rows.some((r) => r.meter.id === m.id)).map((m) => ({ value: m.id, label: `${t(`meterType.${m.type}`)} ${m.serialNo}` })) }]}>
            <Table data-testid="lease-meters">
              <TableHeader>
                <TableRow>
                  <SortHead fixed col="date" firstDir="desc">{t("fields.date")}</SortHead>
                  <SortHead col="type">{t("fields.meterType")}</SortHead>
                  <SortHead col="serial">{t("fields.serialNo")}</SortHead>
                  <SortHead col="value" className="text-right">{t("fields.value")}</SortHead>
                  <SortHead col="used" className="text-right">{t("meters.consumption")}</SortHead>
                  <SortHead col="reason">{t("meters.reason")}</SortHead>
                </TableRow>
              </TableHeader>
              <DataBody colSpan={6}>
                {rows.map(({ meter: m, reading: r, consumption: c }) => {
                  const reason = [r.reason ? t(`readingReason.${r.reason}`) : "", r.note ?? ""].filter(Boolean).join(" · ");
                  return (
                    <DataRow key={r.id} sort={{ date: r.date.getTime(), type: t(`meterType.${m.type}`), serial: m.serialNo, value: r.value, used: c.amount, reason: reason || null }} filter={{ meter: m.id }} csv={[csvDate(r.date), t(`meterType.${m.type}`), m.serialNo, m.location ?? "", csvNumber(r.value, fmt.locale), csvNumber(c.amount, fmt.locale), r.reason ? t(`readingReason.${r.reason}`) : "", r.note ?? ""]} search={`${m.serialNo} ${m.location ?? ""} ${t(`meterType.${m.type}`)} ${reason}`}>
                      <TableCell>{date(r.date, fmt.df)}</TableCell>
                      <TableCell col="type"><MeterTypeBadge type={m.type} /></TableCell>
                      <TableCell col="serial">
                        <Link href={`/units/${lease.unitId}?tab=meters`} className="hover:underline">{m.serialNo}</Link>
                        {m.location && <div className="text-xs text-muted-foreground">{m.location}</div>}
                      </TableCell>
                      <TableCell col="value" className="text-right tabular-nums">{r.value.toLocaleString(fmt.locale, { maximumFractionDigits: 4 })}</TableCell>
                      <TableCell col="used" className="text-right tabular-nums"><ConsumptionCell c={c} locale={fmt.locale} /></TableCell>
                      <TableCell col="reason" className="whitespace-normal text-muted-foreground">{reason}</TableCell>
                    </DataRow>
                  );
                })}
              </DataBody>
            </Table>
          </DataTable>
        )}
      </CardContent>
    </Card>
  );
}
