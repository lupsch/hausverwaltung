import "server-only";
import { getTranslations } from "next-intl/server";
import { parseSort } from "@/lib/data-table";
import { getDateLocale } from "@/lib/date-locale";
import { date, money } from "@/lib/format";
import { PAYMENT_COLUMNS, paymentColumns, paymentOrder, transactionCols, type PaymentColumn } from "@/lib/payment-columns";
import { prisma } from "@/lib/prisma";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { summarizeTransactions, txnWhere, type TxnFilter } from "@/lib/transactions";
import { ASSIGN_KINDS, DETAIL_INCLUDE, assignWhere, detailFormatter, type DetailLine } from "@/server/assign-detail";
import { openReport } from "@/server/report-pdf";

const bookedText = (lines: DetailLine[], detailed: boolean) =>
  lines.map((l) => [
    lines.length > 1 ? `${l.title}: ${l.amount}` : l.title,
    ...(detailed ? [l.facts.join(" · "), l.service, ...l.periods.map((x) => (x.text ? `${x.label}: ${x.text}` : x.label))] : []),
  ].filter(Boolean).join("\n")).join("\n");

/** Umsatzliste als PDF: Filter, Sortierung, Spalten und Ansicht wie in der Oberfläche, aber alle Treffer. */
export async function transactionsPdf(tenantId: string, q: TxnFilter & { sort?: string; cols?: string; ansicht?: string }, locale: string) {
  const where = { tenantId, ...txnWhere(q), ...assignWhere(q.zu, q.nk) };
  const [t, df, currency, tenant, accounts, payments, format] = await Promise.all([
    getTranslations({ locale }), getDateLocale(locale), getTenantCurrency(tenantId),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
    prisma.account.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    prisma.payment.findMany({
      where,
      include: { ...DETAIL_INCLUDE, account: { select: { name: true } }, documents: { select: { name: true } } },
      orderBy: paymentOrder(parseSort(q.sort)),
    }),
    detailFormatter(tenantId, locale),
  ]);
  const m = (n: number) => money(n, locale, currency, true);
  const day = (v: string | undefined) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? "") ? date(new Date(`${v}T00:00:00Z`), df) : "");
  const chosen = paymentColumns(q.cols, accounts.length > 1);
  const label: Record<PaymentColumn, string> = {
    account: t("finances.account"), counterparty: t("finances.counterparty"), iban: t("finances.col_iban"),
    reference: t("finances.reference"), note: t("finances.note"), booked: t("assign.bookedOn"), documents: t("finances.col_documents"),
  };
  const sum = summarizeTransactions(payments.map((p) => ({ direction: p.direction, amount: Number(p.amount) })));
  const range = [day(q.from), day(q.to)].some(Boolean) ? `${day(q.from)} – ${day(q.to)}`.trim() : t("finances.period_all");
  const kind = (ASSIGN_KINDS as readonly string[]).includes(q.zu ?? "") ? t(`review.kind.${q.zu}`) : "";
  const filters = [
    q.acc && accounts.find((a) => a.id === q.acc)?.name,
    q.dir === "EINGANG" ? t("finances.transIn") : q.dir === "AUSGANG" ? t("finances.transOut") : "",
    q.q?.trim() && `„${q.q.trim()}“`,
    q.month && `${t("finances.forMonth")} ${q.month.slice(5)}/${q.month.slice(0, 4)}`,
    (q.min || q.max) && `${t("fields.amount")} ${[q.min && `≥ ${q.min}`, q.max && `≤ ${q.max}`].filter(Boolean).join(", ")}`,
    kind, q.nk && `${t("assign.year")} ${q.nk}`, q.flag === "1" && t("review.view.flagged"),
  ].filter(Boolean).join(" · ");

  const title = t("finances.transactions");
  const { pairs, table, finish, width, doc } = openReport({ title, manager: tenant?.name ?? "", landscape: true, page: (n, of) => t("unitDossier.page", { n, of }) });
  pairs([
    [t("finances.pdfPeriod"), range],
    ...(filters ? ([[t("finances.pdfFilter"), filters]] as [string, string][]) : []),
    [t("finances.transIn"), m(sum.inTotal)],
    [t("finances.transOut"), m(sum.outTotal)],
    [t("finances.transNet"), m(sum.net)],
    [t("finances.pdfCount"), String(sum.count)],
    [t("finances.pdfCreated"), date(new Date(), df)],
  ]);
  doc.moveDown(0.8);
  const cell: Record<PaymentColumn, (p: (typeof payments)[number]) => string> = {
    account: (p) => p.account?.name ?? "",
    // manuell erfasst ohne Gegenseite: Mieter der Sollstellung, wie in der Liste
    counterparty: (p) => [
      p.counterparty || p.charge?.lease?.renters.map((r) => `${r.person.firstName ?? ""} ${r.person.lastName}`.trim()).join(", ") || "–",
      p.charge?.lease && `${t("leases.unit")} ${p.charge.lease.unit.label}`,
    ].filter(Boolean).join("\n"),
    iban: (p) => p.counterpartyIban ?? "",
    reference: (p) => p.reference || (p.charge ? t(`chargeType.${p.charge.type}`) : ""),
    note: (p) => p.note ?? "",
    // Teilbeträge stehen als eigene Zeilen da, daher hier nur der eigene Teil
    booked: (p) => bookedText(format({ ...p, splits: [] }), q.ansicht === "detail"),
    documents: (p) => p.documents.map((d) => d.name).join("\n"),
  };
  // gewählte Spalten ohne Inhalt nehmen sonst nur Platz weg
  const cols = PAYMENT_COLUMNS.filter((c) => chosen.has(c) && payments.some((p) => cell[c](p)));
  table(
    transactionCols(cols, width),
    [t("fields.date"), ...cols.map((c) => label[c]), t("fields.amount")],
    payments.map((p) => [date(p.date, df), ...cols.map((c) => cell[c](p)), m(p.direction === "AUSGANG" ? -Number(p.amount) : Number(p.amount))]),
  );
  return { pdf: await finish(), filename: `${[title, q.from, q.to].filter(Boolean).join(" ")}.pdf` };
}
