import { DocumentPreview } from "@/components/document-preview";
import { supportsEuroExports } from "@/lib/currency";
import { cookies } from "next/headers";
import { PAYMENT_COLUMNS, PAYMENT_COLUMNS_COOKIE, paymentColumns, paymentOrder, type PaymentColumn } from "@/lib/payment-columns";
import { ColumnPicker } from "@/components/column-picker";
import { MoreFilters } from "@/components/more-filters";
import { activePeriod, periodRange } from "@/lib/txn-presets";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { getTranslations, getLocale } from "next-intl/server";
import { nextChargeMonth } from "@/lib/charge-month";
import { requireUser, roleAllows, WRITE_ROLES } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { chargeOpen, chargePaid, isWaived, smallRests } from "@/lib/charge-open";
import { monthTotals } from "@/lib/open-items";
import { ResumeButton, WaiveDialog } from "@/components/waive-dialog";
import { BankConnectButton, SyncLinkButton } from "@/components/bank-sync";
import { BankSyncAll } from "@/components/bank-sync-all";
import { Pager } from "@/components/pager";
import { compareSortValues, parseSort, unitSortKey, type SortValue } from "@/lib/data-table";
import { cn } from "@/lib/utils";
import { money, date, dateTime } from "@/lib/format";
import { getDateLocale } from "@/lib/date-locale";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { DataTable, DataBody, DataRow, SortHead } from "@/components/data-table";
import { FileText, Flag, Download, Printer, Paperclip } from "lucide-react";
import { Link } from "@/i18n/navigation";
import {
  AccountDialog,
  GenerateDialog,
  ChargeDialog,
  PaymentDialog,
  MandateDialog,
  CamtDialog,
  NewPaymentDialog,
} from "@/components/finance-dialogs";
import { ExpenseRulesCard } from "@/components/expense-rules";
import { DeleteButton } from "@/components/delete-button";
import { DunningDialog } from "@/components/dunning-dialog";
import { nextDunningFrom } from "@/lib/dunning";
import { configuredProviders } from "@/server/letters";
import { sepaMissing } from "@/server/sepa";
import { PaymentEditDialog } from "@/components/payment-dialog-edit";
import { AssignDetail } from "@/components/assign-detail";
import { PaymentSheet } from "@/components/payment-sheet";
import { FinanceTabs, type FinanceTab } from "@/components/finance-tabs";
import { InvoiceOverview } from "@/components/invoice-overview";
import { ASSIGN_KINDS, DETAIL_INCLUDE, assignWhere, detailFormatter } from "@/server/assign-detail";
import { summarizeTransactions, txnWhere, type TxnFilter } from "@/lib/transactions";
import { deleteCharge, deleteAccount, deleteMandate, deletePayment, seedDefaultAccounts } from "@/server/actions/finances";
import { deleteBankLink } from "@/server/actions/banking";
import { PartnerAssignDialog, partnerOptions } from "@/components/property-partners";
import { deletePartnerEntry } from "@/server/actions/partners";
import { CostAccountsTab } from "@/components/cost-accounts";
import { EaTab } from "@/components/ea-overview";
import { OpenItemsByLease } from "@/components/open-items-by-lease";
import { reviewItem, reviewWhere } from "@/server/payment-review";
import { reviewSelection } from "@/server/review-selection";
import { ReviewDetailPanel } from "@/components/review-workspace";

// Finanzen in Reitern (#53), lange Listen seitenweise.
const TABS = ["charges", "payments", "invoices", "accounts", "mandates", "recurring", "chart", "ea", "io"] as const;
type Tab = (typeof TABS)[number];
// Selten gebraucht: gemeinsam unter „Einrichtung“
const SETUP: readonly Tab[] = ["accounts", "mandates", "chart", "io"];
const PAGE_SIZE = 50;

type ChargeRow = {
  c: { period: Date; dueDate: Date; type: string; amount: unknown; lease: { unit: { label: string; building: { property: { name: string } } } } | null };
  open: number;
  status: string;
};
// Sortierwerte der Sollstellungen
const CHARGE_SORT: Record<string, (r: ChargeRow) => SortValue> = {
  period: (r) => r.c.period.getTime(),
  type: (r) => r.c.type,
  unit: (r) => (r.c.lease ? unitSortKey(r.c.lease.unit.building.property.name, r.c.lease.unit.label) : null),
  amount: (r) => Number(r.c.amount),
  open: (r) => r.open,
  due: (r) => r.c.dueDate.getTime(),
  status: (r) => ["OVERDUE", "OPEN", "PARTIAL", "WAIVED", "PAID"].indexOf(r.status),
};

export default async function FinancesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; type?: string; lease?: string; year?: string; by?: string; tab?: string; page?: string; sort?: string; prop?: string; y?: string; g?: string; ansicht?: string; inv?: string; pay?: string } & TxnFilter>;
}) {
  const sp = await searchParams;
  // Such-/Filterkriterien der Transaktionen (#62)
  const txnFilter: TxnFilter = { acc: sp.acc, from: sp.from, to: sp.to, min: sp.min, max: sp.max, dir: sp.dir, q: sp.q, month: sp.month, flag: sp.flag, zu: sp.zu, nk: sp.nk };
  // Kontobewegungen: Zuordnung kompakt (Standard) oder ausführlich je Teil
  const detailed = sp.ansicht === "detail";
  const txnFiltered = Object.values(txnFilter).some(Boolean);
  // Start: Umsätze; Filter der Sollstellungen (z. B. vom Dashboard) öffnen die Sollstellungen
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "")
    ? (sp.tab as Tab)
    : sp.status || sp.type || sp.lease || sp.year || sp.by ? "charges" : "payments";
  const page = Math.max(1, Number(sp.page) || 1);
  // Sortierung per Spaltenkopf (DataTable im Server-Modus), gilt über alle Seiten
  const sort = parseSort(sp.sort);
  // Standard: nur Unbezahltes (offen, teilweise, überfällig); „ALL“ zeigt auch Bezahltes
  const statusFilter = sp.status || "UNPAID";
  const typeFilter = sp.type ?? "";
  const leaseFilter = sp.lease ?? "";
  const yearFilter = sp.year ?? "";
  const user = await requireUser();
  const t = await getTranslations();
  const locale = await getLocale();
  const currency = await getTenantCurrency(user.tenantId);
  const df = await getDateLocale(locale);
  const tenantId = user.tenantId;
  const sepaReady = (await sepaMissing(tenantId)) === null; // ohne Gläubiger-ID und Konto nimmt keine Bank die Datei an
  const payWhere = { tenantId, ...txnWhere(txnFilter), ...assignWhere(txnFilter.zu, txnFilter.nk) };
  const letterProviders = await configuredProviders(tenantId); // Mahnung per Brief (#78)
  // Vorschlag im Sollstellungslauf: Monat nach der letzten Miet-Sollstellung
  const lastRun = await prisma.charge.findFirst({ where: { tenantId, leaseId: { not: null }, type: { in: ["MIETE", "NEBENKOSTEN"] } }, orderBy: { period: "desc" }, select: { period: true } });
  const runMonth = nextChargeMonth(lastRun?.period ?? null, new Date());

  const [charges, accounts, mandates, leases, persons, bankConnector, bankLinks, payments, paymentCount, paymentSums, allDocuments, unassigned] = await Promise.all([
    prisma.charge.findMany({
      where: { tenantId },
      include: {
        payments: { select: { amount: true } },
        dunnings: { select: { level: true, date: true } },
        lease: { include: { unit: { include: { building: { include: { property: true } } } }, renters: { include: { person: true } } } },
      },
      orderBy: [{ dueDate: "desc" }],
    }),
    prisma.account.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } }),
    prisma.sepaMandate.findMany({ where: { tenantId }, include: { person: true }, orderBy: { createdAt: "desc" } }),
    prisma.lease.findMany({ where: { tenantId }, include: { unit: { include: { building: { include: { property: true } } } } } }),
    prisma.person.findMany({ where: { tenantId }, orderBy: [{ lastName: "asc" }] }),
    prisma.bankConnector.findUnique({ where: { tenantId } }),
    prisma.bankLink.findMany({ where: { tenantId }, include: { account: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    // Kontobewegungen (Zahlungen) inkl. Konto, zugeordneter Sollstellung und Belegen (#23).
    prisma.payment.findMany({
      where: payWhere,
      include: {
        account: { select: { name: true } },
        // Mieter der Sollstellung als Gegenseite für manuell erfasste Zahlungen (#60)
        charge: { select: { type: true, lease: { select: { id: true, unit: { select: { label: true } }, renters: { select: { person: { select: { firstName: true, lastName: true } } } } } } } },
        documents: { select: { id: true, name: true } },
        // Aufteilung (#106): alle Teile der ursprünglichen Buchung für die Zuordnung im Dialog
        splits: { select: { amount: true, chargeId: true } },
        splitFrom: { select: { amount: true, chargeId: true, splits: { select: { amount: true, chargeId: true } } } },
        // Gesellschafter-Buchung (Issue 05): Einlage, Entnahme oder Erstattung
        partnerEntry: { select: { id: true, type: true, partner: { select: { person: { select: { firstName: true, lastName: true } } } } } },
      },
      orderBy: paymentOrder(sort),
      skip: tab === "payments" ? (page - 1) * PAGE_SIZE : 0,
      take: tab === "payments" ? PAGE_SIZE : 0,
    }),
    prisma.payment.count({ where: payWhere }),
    prisma.payment.groupBy({ by: ["direction"], where: payWhere, _sum: { amount: true } }),
    prisma.document.findMany({ where: { tenantId }, select: { id: true, name: true }, orderBy: { createdAt: "desc" } }),
    // Nicht zugeordnete Eingänge (Bank-Sync/Import) zum Zuordnen an einer Sollstellung (#106).
    // ponytail: die neuesten 300; ältere über die Suche in Kontobewegungen + Bearbeiten.
    prisma.payment.findMany({
      where: { tenantId, direction: "EINGANG", chargeId: null },
      select: { id: true, date: true, amount: true, counterparty: true, reference: true },
      orderBy: { date: "desc" },
      take: 300,
    }),
  ]);
  const fmtDetail = tab === "payments" ? await detailFormatter(tenantId) : null;
  const detailById = new Map(
    fmtDetail
      ? (await prisma.payment.findMany({ where: { id: { in: payments.map((p) => p.id) } }, include: DETAIL_INCLUDE })).map((p) => [p.id, fmtDetail(p)])
      : [],
  );
  // Umsatz in der Seitenleiste (?pay=), auch wenn er nicht auf der aktuellen Seite steht
  const sel =
    fmtDetail && sp.pay
      ? await prisma.payment.findFirst({
          where: { id: sp.pay, tenantId },
          include: { ...DETAIL_INCLUDE, account: { select: { name: true } }, documents: { select: { id: true, name: true } } },
        })
      : null;
  // Konto-Spalte nur, wenn es mehr als ein Bankkonto gibt
  const manyAccounts = accounts.length > 1;
  const cols = paymentColumns((await cookies()).get(PAYMENT_COLUMNS_COOKIE)?.value, manyAccounts);
  const col = (c: PaymentColumn) => cols.has(c);
  const COL_LABEL: Record<PaymentColumn, string> = {
    account: t("finances.account"), counterparty: t("finances.counterparty"), iban: t("finances.col_iban"),
    reference: t("finances.reference"), note: t("finances.note"), booked: t("assign.bookedOn"), documents: t("finances.col_documents"),
  };
  // Ein-/Ausgang/Saldo über alle Kontobewegungen, nicht nur die aktuelle Seite.
  const txnSummary = summarizeTransactions(
    paymentSums.map((g) => ({ direction: g.direction, amount: Number(g._sum.amount ?? 0) })),
  );
  const isAdmin = user.role === "ADMIN";
  const canWrite = roleAllows(user.role, WRITE_ROLES);
  const linkByAccount = new Map(bankLinks.map((l) => [l.accountId, l]));
  // Seitenleiste: Zuordnung wie im Assistenten, für Schreibberechtigte
  const selItem = sel && canWrite ? await reviewItem(tenantId, sel.splitFromId ?? sel.id) : null;
  const selReview = selItem ? await reviewSelection(tenantId, [selItem], selItem.p.id) : null;

  const now = new Date();
  const rows = charges.map((c) => {
    const paid = chargePaid(c);
    const open = chargeOpen(c);
    let status: "OPEN" | "PARTIAL" | "PAID" | "OVERDUE" | "WAIVED";
    if (isWaived(c)) status = "WAIVED";
    else if (open <= 0.001) status = "PAID";
    else if (c.dueDate < now) status = "OVERDUE";
    else status = paid > 0 ? "PARTIAL" : "OPEN";
    const dunLevel = c.dunnings.reduce((m, d) => Math.max(m, d.level), 0);
    const dunFrom = nextDunningFrom(c.dunnings.reduce<Date | null>((m, d) => (!m || d.date > m ? d.date : m), null));
    return { c, paid, open, status, dunLevel, dunFrom };
  });
  const totalOpen = rows.reduce((a, r) => a + Math.max(0, r.open), 0);
  const STATUSES = ["OPEN", "PARTIAL", "PAID", "OVERDUE", "WAIVED"];
  const unpaid = (r: { status: string }) => r.status !== "PAID" && r.status !== "WAIVED";
  const CHARGE_TYPES = ["MIETE", "NEBENKOSTEN", "HAUSGELD", "KAUTION", "SONSTIGES"];
  const years = [...new Set(charges.map((c) => c.period.getUTCFullYear()))].sort((a, b) => b - a);
  const visibleRows = rows.filter(
    (r) =>
      (statusFilter === "ALL" || (statusFilter === "UNPAID" ? unpaid(r) : r.status === statusFilter)) &&
      (!typeFilter || r.c.type === typeFilter) &&
      (!leaseFilter || r.c.leaseId === leaseFilter) &&
      (!yearFilter || r.c.period.getUTCFullYear() === Number(yearFilter)),
  );
  // Sortierung der Sollstellungen im Speicher (Status und Offen werden berechnet); Standard: Fälligkeit, neueste zuerst
  const chargeSort = sort && CHARGE_SORT[sort.col] ? sort : null;
  if (chargeSort) {
    const key = CHARGE_SORT[chargeSort.col];
    visibleRows.sort((a, b) => compareSortValues(key(a), key(b), chargeSort.dir));
  }
  // ponytail: Status wird je Sollstellung berechnet, daher Filter + Seiten im Speicher; Spalten in DB, wenn das zu groß wird.
  const chargePages = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
  const pagedRows = visibleRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const paymentPages = Math.max(1, Math.ceil(paymentCount / PAGE_SIZE));
  // automatisch übernommene ohne Abweichung zählen nicht als „zu prüfen“ (eigene Liste)
  const reviewCount = await prisma.payment.count({ where: reviewWhere(tenantId, "open") });
  // Standard: je Mieter zusammengefasst; mit Filter, Sortierung oder „Einzeln“ jede Sollstellung für sich
  const grouped = !(sp.by === "charge" || sp.status || sp.type || sp.lease || sp.year || sp.sort || sp.page);
  const filters = { status: statusFilter, type: typeFilter, lease: leaseFilter, year: yearFilter };
  const href = (to: Tab, p = 1, keepFilters = false) => {
    const q = new URLSearchParams();
    if (to !== "payments") q.set("tab", to);
    if (keepFilters) for (const [k, v] of Object.entries(to === "payments" ? txnFilter : filters)) if (v) q.set(k, v);
    if (keepFilters && sp.sort) q.set("sort", sp.sort);
    if (to === "payments" && detailed) q.set("ansicht", "detail");
    if (p > 1) q.set("page", String(p));
    const qs = q.toString();
    return qs ? `/finances?${qs}` : "/finances";
  };
  // Schnellauswahl: setzt nur die genannten Filter, der Rest bleibt; zurück auf Seite 1
  const period = activePeriod(txnFilter.from, txnFilter.to, now);
  const quickHref = (set: Partial<TxnFilter>) => {
    const q = new URLSearchParams(href("payments", 1, true).split("?")[1]);
    for (const [k, v] of Object.entries(set)) {
      if (v) q.set(k, v);
      else q.delete(k);
    }
    const qs = q.toString();
    return qs ? `/finances?${qs}` : "/finances";
  };
  // gesetzte Filter unter „Weitere Filter“: dann bleibt der Bereich offen
  const advanced = [txnFilter.acc, period === null, txnFilter.month, txnFilter.min || txnFilter.max, txnFilter.zu && txnFilter.zu !== "none", txnFilter.nk].filter(Boolean).length;
  // Umsatz in der Seitenleiste öffnen, Liste mit Filtern und Seite bleibt
  const payHref = (id: string) => {
    const base = href("payments", page, true);
    return `${base}${base.includes("?") ? "&" : "?"}pay=${id}`;
  };

  // Liste als PDF: Filter, Sortierung, Spalten und Ansicht wie angezeigt, aber alle Seiten (#395)
  const pdfHref = () => {
    const q = new URLSearchParams(href("payments", 1, true).split("?")[1]);
    q.set("cols", [...cols].join(","));
    q.set("locale", locale);
    return `/api/export/transactions?${q}`;
  };

  const accountOpts = accounts.map((a) => ({ value: a.id, label: a.name }));
  const leaseOpts = leases.map((l) => ({
    value: l.id,
    label: `${l.unit.building.property.name} · ${l.unit.label}`,
  }));
  const personOpts = persons.map((p) => ({ value: p.id, label: `${p.lastName}${p.firstName ? `, ${p.firstName}` : ""}` }));
  // Je Sollstellung: passende Beträge zuerst, sonst neueste zuerst (#106).
  const unassignedFor = (open: number) =>
    [...unassigned]
      .sort((a, b) => Number(Math.abs(Number(b.amount) - open) < 0.005) - Number(Math.abs(Number(a.amount) - open) < 0.005))
      .map((p) => ({
        value: p.id,
        label: [date(p.date, df), money(Number(p.amount), locale, currency), p.counterparty, p.reference].filter(Boolean).join(" · "),
      }));
  // Offene Sollstellungen als Ziel beim Bearbeiten einer Kontobewegung (#106).
  const chargeLabel = (c: (typeof charges)[number]) =>
    [
      date(c.period, df),
      c.lease ? `${c.lease.unit.building.property.name} · ${c.lease.unit.label}` : null,
      t(`chargeType.${c.type}`),
      money(Number(c.amount), locale, currency),
    ].filter(Boolean).join(" · ");
  // Zuordnung einer Buchung (#106): alle Teile der ursprünglichen Buchung; offener Betrag je
  // Sollstellung ohne den Anteil dieser Buchung, damit er beim Bearbeiten wieder verfügbar ist.
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const partnerOpts = tab === "payments" ? await partnerOptions(tenantId) : [];
  const familyOf = (p: (typeof payments)[number]) => {
    const parts = p.splitFrom ? [p.splitFrom, ...p.splitFrom.splits] : [p, ...p.splits];
    const byCharge = new Map<string, number>();
    for (const x of parts) if (x.chargeId) byCharge.set(x.chargeId, (byCharge.get(x.chargeId) ?? 0) + Number(x.amount));
    return {
      total: r2(parts.reduce((s, x) => s + Number(x.amount), 0)),
      allocations: [...byCharge].map(([chargeId, amount]) => ({ chargeId, amount: r2(amount) })),
    };
  };
  const chargeTargetsFor = (allocations: { chargeId: string; amount: number }[]) => {
    const mine = new Map(allocations.map((a) => [a.chargeId, a.amount]));
    return rows
      .filter((r) => r.status !== "PAID" || mine.has(r.c.id))
      // bereits zugeordnete zuerst, dann älteste Fälligkeit
      .sort((a, b) => Number(mine.has(b.c.id)) - Number(mine.has(a.c.id)) || a.c.dueDate.getTime() - b.c.dueDate.getTime())
      .map((r) => ({ value: r.c.id, label: chargeLabel(r.c), open: r2(Math.max(0, r.status === "WAIVED" ? Number(r.c.amount) - r.paid : r.open) + (mine.get(r.c.id) ?? 0)) }));
  };

  const filterCls = "flex h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30";
  const statusVariant = (s: string) =>
    s === "PAID" ? "secondary" : s === "OVERDUE" ? "destructive" : "outline";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 sm:flex-nowrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("finances.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("finances.subtitle")}</p>
        </div>
        {tab === "charges" && (
          <div className="flex flex-wrap gap-2">
            <GenerateDialog month={runMonth} locale={locale} />
            <ChargeDialog leases={leaseOpts} />
          </div>
        )}
      </div>

      <FinanceTabs
        active={SETUP.includes(tab) ? "setup" : (tab as FinanceTab)}
        reviewCount={reviewCount}
        aside={tab === "charges" && (
          <span className="pb-2 text-sm text-muted-foreground">
            {t("finances.totalOpen")}: <span className="font-semibold text-foreground">{money(totalOpen, locale, currency)}</span>
          </span>
        )}
      />

      {SETUP.includes(tab) && (
        <div className="flex flex-wrap gap-1" data-testid="finance-setup">
          {SETUP.map((tb) => (
            <Button key={tb} size="sm" variant={tab === tb ? "secondary" : "ghost"} aria-current={tab === tb ? "page" : undefined} render={<Link href={href(tb)} />}>
              {t(`finances.tab_${tb}`)}
            </Button>
          ))}
        </div>
      )}

      {tab === "charges" && grouped && (
        <OpenItemsByLease
          rows={rows.filter(unpaid)}
          small={smallRests(rows.map((r) => ({
            id: r.c.id, group: r.c.leaseId && `${r.c.leaseId}|${+r.c.period}`, type: r.c.type, due: Number(r.c.amount), open: r.open, overdue: r.status === "OVERDUE",
          }))).map((i) => i.id)}
          totals={monthTotals(rows.map((r) => ({ key: r.c.leaseId ?? "", month: r.c.period.toISOString().slice(0, 7), type: r.c.type, due: Number(r.c.amount), paid: r.paid })))}
          waived={rows.filter((r) => r.status === "WAIVED").length} canWrite={canWrite}
          locale={locale} currency={currency}
        />
      )}
      {tab === "charges" && !grouped && (
        <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="flex items-center gap-3 text-base">
            {t("finances.openItems")}
            <Button size="sm" variant="ghost" render={<Link href="/finances?tab=charges" />} data-testid="open-by-lease">{t("finances.byLease")}</Button>
          </CardTitle>
          <form className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="tab" value="charges" />
            <select
              name="status"
              defaultValue={statusFilter}
              className="flex h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
            >
              <option value="UNPAID">{t("finances.statusUNPAID")}</option>
              <option value="ALL">{t("finances.allStatus")}</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>{t(`finances.status${s}`)}</option>
              ))}
            </select>
            <select
              name="type"
              defaultValue={typeFilter}
              className="flex h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
            >
              <option value="">{t("finances.allTypes")}</option>
              {CHARGE_TYPES.map((s) => (
                <option key={s} value={s}>{t(`chargeType.${s}`)}</option>
              ))}
            </select>
            <select
              name="lease"
              defaultValue={leaseFilter}
              className="flex h-8 max-w-48 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
            >
              <option value="">{t("finances.allLeases")}</option>
              {leaseOpts.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            <select
              name="year"
              defaultValue={yearFilter}
              className="flex h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
            >
              <option value="">{t("finances.allYears")}</option>
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <Button type="submit" size="sm" variant="outline">{t("common.search")}</Button>
          </form>
        </CardHeader>
        <CardContent className="p-0">
          {visibleRows.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">{t("finances.noOpenItems")}</p>
          ) : (
            <DataTable name="charges" server defaultSort="due:desc">
<Table>
              <TableHeader>
                <TableRow>
                  <SortHead fixed col="period" firstDir="desc">{t("finances.period")}</SortHead>
                  <SortHead col="type">{t("fields.type")}</SortHead>
                  <SortHead col="unit">{t("leases.unit")}</SortHead>
                  <SortHead col="amount" firstDir="desc" className="text-right">{t("fields.amount")}</SortHead>
                  <SortHead col="open" firstDir="desc" className="text-right">{t("finances.open")}</SortHead>
                  <SortHead col="due" firstDir="desc">{t("finances.due")}</SortHead>
                  <SortHead col="status">{t("leases.status")}</SortHead>
                  <SortHead csv={false} className="w-32 text-right">{t("common.actions")}</SortHead>
                </TableRow>
              </TableHeader>
              <DataBody colSpan={8}>
                {pagedRows.map(({ c, paid, open, status, dunLevel, dunFrom }) => (
                  <DataRow key={c.id} sort={{}}>
                    <TableCell>{date(c.period, df)}</TableCell>
                    <TableCell col="type">
                      {t(`chargeType.${c.type}`)}
                      {c.description && <div className="text-xs text-muted-foreground">{c.description}</div>}
                    </TableCell>
                    <TableCell col="unit" className="text-muted-foreground">
                      {c.lease ? (
                        <div className="flex flex-col">
                          <Link
                            href={`/units/${c.lease.unit.id}`}
                            className="font-medium text-foreground hover:underline"
                          >
                            {c.lease.unit.building.property.name} · {c.lease.unit.label}
                          </Link>
                          {c.lease.renters.length > 0 && (
                            <Link href={`/leases/${c.leaseId}`} className="text-xs hover:underline">
                              {c.lease.renters.map((r) => `${r.person.firstName} ${r.person.lastName}`.trim()).join(", ")}
                            </Link>
                          )}
                        </div>
                      ) : (
                        t("common.none")
                      )}
                    </TableCell>
                    <TableCell col="amount" className="text-right">{money(Number(c.amount), locale, currency)}</TableCell>
                    <TableCell col="open" className={cn("text-right", status === "WAIVED" && "text-muted-foreground")}>
                      {money(status === "WAIVED" ? Number(c.amount) - paid : Math.max(0, open), locale, currency)}
                    </TableCell>
                    <TableCell col="due">{date(c.dueDate, df)}</TableCell>
                    <TableCell col="status">
                      <div className="flex items-center gap-1">
                        <Badge variant={statusVariant(status)}>{t(`finances.status${status}`)}</Badge>
                        {dunLevel > 0 && <Badge variant="outline">M{dunLevel}</Badge>}
                      </div>
                      {status === "WAIVED" && (
                        <div className="mt-1 max-w-56 whitespace-normal text-xs text-muted-foreground">
                          {[money(Number(c.amount) - paid, locale, currency), c.waivedNote].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <PaymentDialog chargeId={c.id} defaultAmount={Math.max(0, open)} accounts={accountOpts} existing={unassignedFor(open)} />
                        {status === "OVERDUE" && dunLevel < 3 && (
                          <DunningDialog
                            chargeId={c.id}
                            renterName={
                              c.lease?.renters[0]
                                ? `${c.lease.renters[0].person.firstName} ${c.lease.renters[0].person.lastName}`.trim()
                                : ""
                            }
                            hasEmail={!!c.lease?.renters[0]?.person.email}
                            providers={letterProviders}
                            from={dunFrom ? date(dunFrom, df) : undefined}
                          />
                        )}
                        {dunLevel > 0 && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("print.printPdf")}
                            render={<a href={`/api/dunning/${c.id}/pdf`} target="_blank" rel="noopener noreferrer" />}
                          >
                            <Printer className="size-4" />
                          </Button>
                        )}
                        <ChargeDialog
                          charge={{
                            id: c.id,
                            period: c.period.toISOString().slice(0, 10),
                            dueDate: c.dueDate.toISOString().slice(0, 10),
                            amount: String(c.amount),
                            description: c.description,
                          }}
                        />
                        {canWrite && unpaid({ status }) && (
                          <WaiveDialog
                            icon label={t("finances.waive")} testId={`waive-open-${c.id}`} total={{ locale, currency }}
                            items={[{ id: c.id, label: chargeLabel(c), open, amount: money(open, locale, currency), checked: true }]}
                          />
                        )}
                        {canWrite && status === "WAIVED" && <ResumeButton id={c.id} />}
                        <DeleteButton action={deleteCharge} id={c.id} />
                      </div>
                    </TableCell>
                  </DataRow>
                ))}
              </DataBody>
            </Table>
</DataTable>
          )}
        </CardContent>
      </Card>
      <Pager page={page} pages={chargePages} href={(p) => href("charges", p, true)} />
        </>
      )}
      {tab === "payments" && (
        <>
      {/* Kontobewegungen (#23) */}
      <Card>
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-base">{t("finances.transactions")}</CardTitle>
            <span className="text-xs text-muted-foreground" data-testid="txn-summary">
              {t("finances.transIn")}: {money(txnSummary.inTotal, locale, currency)} · {t("finances.transOut")}:{" "}
              {money(txnSummary.outTotal, locale, currency)} · {t("finances.transNet")}: {money(txnSummary.net, locale, currency)}
              {txnFiltered && ` · ${t("finances.txnFound", { count: paymentCount })}`}
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {canWrite && <BankSyncAll tenantId={user.tenantId} />}
              {canWrite && <NewPaymentDialog accounts={accountOpts} />}
              {canWrite && paymentCount > 0 && (
                <Button size="sm" variant="outline" nativeButton={false} render={<a href={pdfHref()} target="_blank" />} data-testid="txn-pdf">
                  <FileText className="size-4" /> {t("leaseTabs.paymentsPdf")}
                </Button>
              )}
              <div className="flex rounded-lg border p-0.5 text-xs" data-testid="assign-toggle">
                {[false, true].map((d) => {
                  const q = new URLSearchParams(href("payments", page, true).split("?")[1]);
                  if (d) q.set("ansicht", "detail");
                  else q.delete("ansicht");
                  return (
                    <Link key={String(d)} href={`/finances?${q}`} className={cn("rounded-md px-2 py-1", d === detailed ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
                      {t(d ? "assign.detailed" : "assign.compact")}
                    </Link>
                  );
                })}
              </div>
              <ColumnPicker cookie={PAYMENT_COLUMNS_COOKIE} columns={PAYMENT_COLUMNS.map((c) => ({ key: c, label: COL_LABEL[c], on: col(c) }))} />
            </div>
          </div>
          {/* Schnellauswahl: Zeitraum, Richtung, Zuordnung */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs" data-testid="txn-quick">
            {(["thisMonth", "lastMonth", "thisYear", "all"] as const).map((pp) => (
              <Chip key={pp} on={period === pp} href={quickHref(pp === "all" ? { from: undefined, to: undefined } : periodRange(pp, now))} testid={`quick-${pp}`}>
                {t(`finances.period_${pp}`)}
              </Chip>
            ))}
            <span className="mx-1 h-4 w-px bg-border" />
            {([[undefined, "finances.allDirections"], ["EINGANG", "finances.transIn"], ["AUSGANG", "finances.transOut"]] as const).map(([d, l]) => (
              <Chip key={l} on={txnFilter.dir === d} href={quickHref({ dir: d })} testid={`quick-dir-${d ?? "all"}`}>{t(l)}</Chip>
            ))}
            <span className="mx-1 h-4 w-px bg-border" />
            <Chip on={txnFilter.zu === "none"} href={quickHref({ zu: txnFilter.zu === "none" ? undefined : "none" })} testid="quick-unassigned">{t("review.kind.none")}</Chip>
            <Chip on={txnFilter.flag === "1"} href={quickHref({ flag: txnFilter.flag === "1" ? undefined : "1" })} testid="quick-flagged">{t("review.view.flagged")}</Chip>
          </div>
          {/* Suche & weitere Filter (#62); GET-Formular, Filter stehen in der URL */}
          <form className="flex flex-wrap items-center gap-2">
            {detailed && <input type="hidden" name="ansicht" value="detail" />}
            {txnFilter.dir && <input type="hidden" name="dir" value={txnFilter.dir} />}
            {txnFilter.flag && <input type="hidden" name="flag" value={txnFilter.flag} />}
            {txnFilter.zu === "none" && <input type="hidden" name="zu" value="none" />}
            <input name="q" aria-label={t("common.search")} defaultValue={txnFilter.q} placeholder={t("finances.txnSearch")} className={cn(filterCls, "w-56")} data-testid="txn-search" />
            <Button type="submit" size="sm" variant="outline">{t("common.search")}</Button>
            <MoreFilters label={t("finances.moreFilters")} active={advanced}>
              {manyAccounts && (
                <select name="acc" defaultValue={txnFilter.acc ?? ""} className={cn(filterCls, "max-w-44")}>
                  <option value="">{t("finances.allAccounts")}</option>
                  {accountOpts.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              )}
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <input type="date" name="from" defaultValue={txnFilter.from} aria-label={t("finances.dateFrom")} title={t("finances.dateFrom")} className={filterCls} data-testid="adv-from" />
                –
                <input type="date" name="to" defaultValue={txnFilter.to} aria-label={t("finances.dateTo")} title={t("finances.dateTo")} className={filterCls} />
              </span>
              <label className="flex items-center gap-1 text-xs text-muted-foreground">
                {t("finances.forMonth")}
                <input type="month" name="month" defaultValue={txnFilter.month} className={filterCls} />
              </label>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <input name="min" inputMode="decimal" defaultValue={txnFilter.min} placeholder={t("finances.amountMin")} className={cn(filterCls, "w-24")} />
                –
                <input name="max" inputMode="decimal" defaultValue={txnFilter.max} placeholder={t("finances.amountMax")} className={cn(filterCls, "w-24")} />
              </span>
              {txnFilter.zu !== "none" && (
                <select name="zu" defaultValue={txnFilter.zu ?? ""} className={filterCls} aria-label={t("assign.filter")}>
                  <option value="">{t("assign.all")}</option>
                  {ASSIGN_KINDS.filter((k) => k !== "none").map((k) => (
                    <option key={k} value={k}>{t(`review.kind.${k}`)}</option>
                  ))}
                </select>
              )}
              <input name="nk" inputMode="numeric" defaultValue={txnFilter.nk} placeholder={t("assign.year")} className={cn(filterCls, "w-24")} />
            </MoreFilters>
            {txnFiltered && (
              <Button size="sm" variant="ghost" render={<Link href={href("payments")} />}>
                {t("finances.resetFilters")}
              </Button>
            )}
          </form>
        </CardHeader>
        <CardContent className="p-0">
          {paymentCount === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              {txnFiltered ? t("finances.noTxnMatch") : t("finances.noTransactions")}
            </p>
          ) : (
            <DataTable server defaultSort="date:desc">
<Table>
              <TableHeader>
                <TableRow>
                  <SortHead col="date" firstDir="desc">{t("fields.date")}</SortHead>
                  {col("account") && <SortHead col="account">{COL_LABEL.account}</SortHead>}
                  {col("counterparty") && <SortHead col="counterparty">{COL_LABEL.counterparty}</SortHead>}
                  {col("iban") && <SortHead>{COL_LABEL.iban}</SortHead>}
                  {col("reference") && <SortHead col="reference">{COL_LABEL.reference}</SortHead>}
                  {col("note") && <SortHead>{COL_LABEL.note}</SortHead>}
                  {col("booked") && <SortHead>{COL_LABEL.booked}</SortHead>}
                  {col("documents") && <SortHead>{COL_LABEL.documents}</SortHead>}
                  <SortHead col="amount" firstDir="desc" className="text-right">{t("fields.amount")}</SortHead>
                  <SortHead csv={false} className="w-20 text-right">{t("common.actions")}</SortHead>
                </TableRow>
              </TableHeader>
              <DataBody colSpan={cols.size + 2}>
                {payments.map((p) => (
                  <DataRow key={p.id} sort={{}}>
                    <TableCell>
                      <Link href={payHref(p.id)} scroll={false} className="hover:underline" data-testid={`pay-open-${p.id}`}>{date(p.date, df)}</Link>
                    </TableCell>
                    {col("account") && <TableCell className="text-muted-foreground">{p.account?.name ?? t("common.none")}</TableCell>}
                    {col("counterparty") && <TableCell className="max-w-56 whitespace-normal break-words">
                      {p.counterparty ||
                        p.charge?.lease?.renters.map((r) => `${r.person.firstName} ${r.person.lastName}`.trim()).join(", ") ||
                        "—"}
                      {p.charge?.lease && (
                        <Link href={`/leases/${p.charge.lease.id}?tab=payments`} className="block text-xs text-muted-foreground hover:underline" data-testid={`pay-lease-${p.id}`}>
                          {t("leases.unit")} {p.charge.lease.unit.label}
                        </Link>
                      )}
                    </TableCell>}
                    {col("iban") && <TableCell className="font-mono text-xs text-muted-foreground">{p.counterpartyIban ?? ""}</TableCell>}
                    {col("reference") && <TableCell
                      className="max-w-[28rem] whitespace-normal break-words text-muted-foreground"
                      title={p.reference || undefined}
                    >
                      <span className="line-clamp-2">
                        {p.documents.length > 0 && !col("documents") && <Paperclip className="mr-1 inline size-3.5 align-[-2px]" aria-label={t("documents.title")} />}
                        {p.reference || (p.charge ? t(`chargeType.${p.charge.type}`) : "")}
                      </span>
                      {p.flaggedAt ? (
                        <Link href={`/finances/review?id=${p.id}`} className="mt-0.5 flex items-start gap-1 text-xs font-medium text-orange-700 hover:underline dark:text-orange-400" data-testid={`pay-flag-${p.id}`}>
                          <Flag className="mt-0.5 size-3.5 shrink-0" />
                          {[[t("review.view.flagged"), p.flagDueAt && date(p.flagDueAt, df)].filter(Boolean).join(" · "), p.flagNote].filter(Boolean).join(": ")}
                        </Link>
                      ) : (
                        p.flagNote && <span className="mt-0.5 block text-xs italic">{p.flagNote}</span>
                      )}
                    </TableCell>}
                    {col("note") && <TableCell className="max-w-64 whitespace-normal break-words text-xs text-muted-foreground"><span className="line-clamp-3 whitespace-pre-line">{p.note}</span></TableCell>}
                    {col("booked") && <TableCell className="min-w-44 max-w-80 whitespace-normal break-words" data-testid={`pay-booked-${p.id}`}>
                      {(detailById.get(p.id)?.length ?? 0) === 0 ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : detailed ? (
                        <AssignDetail lines={detailById.get(p.id)!} compact />
                      ) : (
                        <ul className="space-y-0.5 text-xs">
                          {detailById.get(p.id)!.map((l, i) => (
                            <li key={i} className="flex justify-between gap-2">
                              {l.href ? <Link href={l.href} className="hover:underline">{l.title}</Link> : <span>{l.title}</span>}
                              {detailById.get(p.id)!.length > 1 && <span className="shrink-0 tabular-nums text-muted-foreground">{l.amount}</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </TableCell>}
                    {col("documents") && (
                      <TableCell className="max-w-56 whitespace-normal text-xs">
                        {p.documents.map((d) => (
                          <DocumentPreview key={d.id} id={d.id} name={d.name} label={<span className="flex items-center gap-1">
                            <Paperclip className="size-3 shrink-0" />
                            <span className="truncate">{d.name}</span>
                          </span>} />
                        ))}
                      </TableCell>
                    )}
                    <TableCell className={`text-right font-medium ${p.direction === "EINGANG" ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
                      {p.direction === "EINGANG" ? "+" : "−"}
                      {money(Number(p.amount), locale, currency)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <PaymentEditDialog
                          payment={{ id: p.id, note: p.note, documentIds: p.documents.map((d) => d.id), ...familyOf(p) }}
                          documents={allDocuments}
                          charges={p.direction === "EINGANG" ? chargeTargetsFor(familyOf(p).allocations) : undefined}
                          currency={currency}
                        />
                        {p.partnerEntry ? (
                          <DeleteButton action={deletePartnerEntry} id={p.partnerEntry.id} label={t("partners.unassign")} description={t("partners.unassignDesc")} unlink />
                        ) : (
                          !p.chargeId && !p.splitFrom && p.splits.length === 0 && partnerOpts.length > 0 && (
                            <PartnerAssignDialog paymentId={p.id} direction={p.direction} partners={partnerOpts} />
                          )
                        )}
                        <DeleteButton action={deletePayment} id={p.id} />
                      </div>
                    </TableCell>
                  </DataRow>
                ))}
              </DataBody>
            </Table>
</DataTable>
          )}
        </CardContent>
      </Card>
      <Pager page={page} pages={paymentPages} href={(p) => href("payments", p, true)} />
      {sel && (
        <PaymentSheet
          closeHref={href("payments", page, true)}
          title={selReview?.selected ? (sel.counterparty || t("finances.transactions")) : (
            <span className="flex items-baseline justify-between gap-3 pr-6">
              <span>{date(sel.date, df)}</span>
              <span className={sel.direction === "EINGANG" ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"} data-testid="sheet-amount">
                {sel.direction === "EINGANG" ? "+" : "−"}
                {money(Number(sel.amount), locale, currency)}
              </span>
            </span>
          )}
          wide={!!selReview?.selected}
        >
          {selReview?.selected && selReview.list[0] ? (
            <ReviewDetailPanel s={selReview.selected} item={selReview.list[0]} locale={locale} currency={currency} />
          ) : (
          <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
            <dt className="text-muted-foreground">{t("finances.counterparty")}</dt>
            <dd className="break-words">
              {sel.counterparty || "—"}
              {sel.counterpartyIban && <span className="block font-mono text-xs text-muted-foreground">{sel.counterpartyIban}</span>}
            </dd>
            <dt className="text-muted-foreground">{t("finances.account")}</dt>
            <dd>{sel.account?.name ?? t("common.none")}</dd>
            <dt className="text-muted-foreground">{t("finances.reference")}</dt>
            <dd className="whitespace-pre-line break-words">{sel.reference || "—"}</dd>
            {sel.note && (
              <>
                <dt className="text-muted-foreground">{t("finances.note")}</dt>
                <dd className="whitespace-pre-line break-words text-xs">{sel.note}</dd>
              </>
            )}
            {(sel.flaggedAt || sel.flagNote) && (
              <>
                <dt className="text-muted-foreground"><Flag className="size-4" /></dt>
                <dd className="text-orange-700 dark:text-orange-400">{[sel.flagDueAt && date(sel.flagDueAt, df), sel.flagNote].filter(Boolean).join(" · ")}</dd>
              </>
            )}
          </dl>
          <section className="space-y-1.5">
            <h3 className="font-medium">{t("assign.bookedOn")}</h3>
            {fmtDetail && fmtDetail(sel).length > 0 ? <AssignDetail lines={fmtDetail(sel)} /> : <p className="text-muted-foreground">—</p>}
          </section>
          {sel.documents.length > 0 && (
            <section className="space-y-1">
              <h3 className="font-medium">{t("documents.title")}</h3>
              {sel.documents.map((d) => (
                <DocumentPreview key={d.id} id={d.id} name={d.name} label={<span className="flex items-center gap-1.5">
                  <Paperclip className="size-3.5 shrink-0" />
                  <span className="truncate">{d.name}</span>
                </span>} />
              ))}
            </section>
          )}
          </>
          )}
        </PaymentSheet>
      )}
        </>
      )}
      {tab === "accounts" && (
        <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">{t("finances.accounts")}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <AccountDialog />
            {bankConnector && <BankConnectButton />}
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {!bankConnector && (
            <p className="text-xs text-muted-foreground">
              {t("bank.notConfiguredHint")}{" "}
              {isAdmin && (
                <Link href="/settings?tab=bank" className="underline">
                  {t("settings.title")}
                </Link>
              )}
            </p>
          )}
          {accounts.length === 0 ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{t("finances.noAccounts")}</p>
              <form action={seedDefaultAccounts}>
                <Button type="submit" variant="outline" size="sm">{t("finances.seedAccounts")}</Button>
              </form>
            </div>
          ) : (
            accounts.map((a) => {
              const link = linkByAccount.get(a.id);
              return (
                <div key={a.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                  <div className="min-w-0 text-sm">
                    <span className="font-medium">{a.name}</span>
                    <span className="text-muted-foreground"> · {t(`accountType.${a.type}`)}</span>
                    {link && (
                      <Badge variant="secondary" className="ml-2">
                        {t("bank.linked")}
                      </Badge>
                    )}
                    {a.iban ? <div className="text-xs text-muted-foreground">{a.iban}</div> : null}
                    {link && (
                      <div className="text-xs text-muted-foreground" data-testid="bank-link-status">
                        {link.aspspName} · {link.lastSyncAt ? `${t("bank.lastSync")}: ${dateTime(link.lastSyncAt, df)}` : t("bank.neverSynced")}
                        {link.consentValidUntil && ` · ${t("bank.consentUntil", { date: date(link.consentValidUntil, df) })}`}
                      </div>
                    )}
                    {link?.lastError && (
                      <div className="text-xs text-destructive" data-testid="bank-link-error">
                        {t("bank.lastError", { date: dateTime(link.lastErrorAt, df), error: link.lastError })}
                      </div>
                    )}
                  </div>
                  {/* Kontostand laut Bank (#57) */}
                  {a.balance != null && (
                    <div className="ml-auto text-right">
                      <div className={cn("font-semibold", Number(a.balance) < 0 && "text-destructive")}>{money(Number(a.balance), locale, currency)}</div>
                      {a.balanceAt && <div className="text-xs text-muted-foreground">{t("bank.balanceAt", { date: date(a.balanceAt, df) })}</div>}
                    </div>
                  )}
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                    {link && canWrite && <SyncLinkButton id={link.id} />}
                    <AccountDialog account={{ id: a.id, name: a.name, type: a.type, iban: a.iban }} />
                    {/* Papierkorb: verbundenes Konto → Verbindung trennen, manuelles Konto → löschen (#53) */}
                    {link ? (
                      <DeleteButton action={deleteBankLink} id={link.id} label={t("bank.unlink")} description={t("bank.unlinkDesc")} unlink />
                    ) : (
                      <DeleteButton action={deleteAccount} id={a.id} />
                    )}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
        </>
      )}
      {tab === "mandates" && (
        <>
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
            <CardTitle className="text-base">{t("finances.mandates")}</CardTitle>
            <MandateDialog persons={personOpts} />
          </CardHeader>
          <CardContent className="space-y-2">
            {mandates.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("finances.noMandates")}</p>
            ) : (
              mandates.map((m) => (
                <div key={m.id} className="flex items-center justify-between rounded-md border px-3 py-2">
                  <div className="text-sm">
                    <span className="font-medium">
                      {m.person.firstName} {m.person.lastName}
                    </span>
                    <div className="text-xs text-muted-foreground">
                      {m.iban} · {m.mandateRef}
                    </div>
                  </div>
                  <DeleteButton action={deleteMandate} id={m.id} />
                </div>
              ))
            )}
          </CardContent>
        </Card>
        </>
      )}
      {tab === "io" && (
        <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("finances.importExport")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-start gap-2">
            <CamtDialog accounts={accountOpts} />
            {supportsEuroExports(currency) ? (
              <>
                <Button size="sm" variant="outline" render={<a href="/api/export/datev" download />}>
                  <Download className="size-4" />
                  {t("finances.datevExport")}
                </Button>
                {sepaReady && (
                  // ohne download: meldet statt der Datei, wenn nichts fällig ist
                  // eslint-disable-next-line @next/next/no-html-link-for-pages
                  <Button size="sm" variant="outline" render={<a href="/api/export/sepa" />}>
                    <Download className="size-4" />
                    {t("finances.sepaExport")}
                  </Button>
                )}
              </>
            ) : (
              <p className="basis-full text-sm text-muted-foreground">{t("finances.eurExportsUnavailable")}</p>
            )}
            <Button size="sm" variant="outline" render={<a href="/api/export/openitems" download />}>
              <Download className="size-4" />
              {t("finances.openItemsCsv")}
            </Button>
        </CardContent>
      </Card>
        </>
      )}
      {tab === "invoices" && <InvoiceOverview tenantId={tenantId} filter={sp.inv} locale={locale} currency={currency} df={df} />}
      {tab === "recurring" && <ExpenseRulesCard tenantId={tenantId} currency={currency} />}
      {/* Kontenplan und Einnahmen-Ausgaben-Übersicht (#202) */}
      {tab === "chart" && <CostAccountsTab tenantId={tenantId} />}
      {tab === "ea" && <EaTab tenantId={tenantId} propertyId={sp.prop} year={sp.y} group={sp.g} locale={locale} currency={currency} df={df} />}
    </div>
  );
}

/** Schnellauswahl-Knopf der Umsatzliste */
function Chip({ on, href, testid, children }: { on: boolean; href: string; testid: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={on ? "true" : undefined}
      data-testid={testid}
      className={cn("rounded-full border px-2.5 py-1", on ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
    >
      {children}
    </Link>
  );
}
