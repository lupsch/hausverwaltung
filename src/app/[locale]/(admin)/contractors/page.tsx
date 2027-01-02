import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { Link } from "@/i18n/navigation";
import { date, money } from "@/lib/format";
import { getDateLocale } from "@/lib/date-locale";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { contractorSummary } from "@/lib/contractor";
import { DataBody, DataRow, DataTable, SortHead } from "@/components/data-table";
import { csvDate, csvMoney } from "@/lib/data-table";
import { DeleteButton } from "@/components/delete-button";
import { PhoneLink } from "@/components/phone-link";
import { ContractorDialog } from "@/components/ticket-dialogs";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { extraColumns } from "@/components/extra-columns";
import { deleteContractor } from "@/server/actions/maintenance";

/** Handwerker und Dienstleister: Kontakt und was sie gemacht haben (Maßnahmen, Summe, zuletzt). */
export default async function ContractorsPage() {
  const user = await requireUser();
  const t = await getTranslations();
  const locale = await getLocale();
  const df = await getDateLocale(locale);
  const currency = await getTenantCurrency(user.tenantId);
  const [contractors, measures] = await Promise.all([
    prisma.contractor.findMany({ where: { tenantId: user.tenantId }, orderBy: { name: "asc" } }),
    prisma.unitMeasure.findMany({
      where: { tenantId: user.tenantId, contractorId: { not: null } },
      select: { contractorId: true, title: true, startDate: true, endDate: true, costs: { select: { amount: true } } },
    }),
  ]);
  const done = contractorSummary(measures.map((m) => ({ ...m, contractorId: m.contractorId!, sum: m.costs.reduce((s, c) => s + Number(c.amount), 0) })));

  const more = extraColumns<(typeof contractors)[number]>([
    { col: "email", label: t("fields.email"), kind: "text", value: (c) => c.email },
    { col: "address", label: t("persons.address"), kind: "text", value: (c) => c.address },
    { col: "note", label: t("fields.note"), kind: "text", value: (c) => c.note },
  ], { locale, currency, df });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 sm:flex-nowrap">
        <h1 className="text-2xl font-semibold tracking-tight">{t("tickets.contractors")}</h1>
        <ContractorDialog />
      </div>
      <Card>
        <CardContent className="p-0">
          {contractors.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">{t("tickets.noContractors")}</p>
          ) : (
            <DataTable name="contractors" off={more.off} csvName={t("tickets.contractors")} csvColumns={[t("contractors.name"), t("tickets.trade"), t("fields.phone"), t("unitFile.measures"), t("contractors.last"), t("csv.lastMeasure"), t("contractors.sum"), ...more.labels]} defaultSort="name:asc">
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortHead fixed col="name">{t("contractors.name")}</SortHead>
                    <SortHead col="trade">{t("tickets.trade")}</SortHead>
                    <SortHead name="phone">{t("fields.phone")}</SortHead>
                    <SortHead col="count" firstDir="desc" className="text-right">{t("unitFile.measures")}</SortHead>
                    <SortHead col="last" firstDir="desc">{t("contractors.last")}</SortHead>
                    <SortHead col="sum" firstDir="desc" className="text-right">{t("contractors.sum")}</SortHead>
                    {more.heads}
                    <SortHead className="w-24 text-right" csv={false}>{t("common.actions")}</SortHead>
                  </TableRow>
                </TableHeader>
                <DataBody colSpan={7 + more.off.length}>
                  {contractors.map((c) => {
                    const d = done.get(c.id);
                    return (
                      <DataRow
                        key={c.id}
                        sort={{ name: c.name, trade: c.trade, count: d?.count ?? 0, last: d ? +d.last : null, sum: d?.sum ?? 0, ...more.sort(c) }}
                        search={`${c.name} ${c.trade} ${c.phone ?? ""} ${c.email ?? ""} ${c.address ?? ""} ${d?.titles.join(" ") ?? ""}`}
                        csv={[c.name, c.trade, c.phone ?? "", String(d?.count ?? 0), csvDate(d?.last), d?.titles[0] ?? "", csvMoney(d?.sum, locale), ...more.csv(c)]}
                      >
                        <TableCell className="whitespace-normal font-medium">
                          <Link href={`/contractors/${c.id}`} className="hover:underline" data-testid={`contractor-${c.id}`}>{c.name}</Link>
                        </TableCell>
                        <TableCell col="trade">{c.trade}</TableCell>
                        <TableCell col="phone" className="text-muted-foreground">{c.phone ? <PhoneLink phone={c.phone} /> : t("common.none")}</TableCell>
                        <TableCell col="count" className="text-right tabular-nums">{d?.count ?? "–"}</TableCell>
                        <TableCell col="last" className="whitespace-normal text-muted-foreground">{d ? `${date(d.last, df)} · ${d.titles[0]}` : "–"}</TableCell>
                        <TableCell col="sum" className="text-right tabular-nums">{d ? money(d.sum, locale, currency) : "–"}</TableCell>
                        {more.cells(c)}
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <ContractorDialog contractor={c} />
                            <DeleteButton action={deleteContractor} id={c.id} />
                          </div>
                        </TableCell>
                      </DataRow>
                    );
                  })}
                </DataBody>
              </Table>
            </DataTable>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
