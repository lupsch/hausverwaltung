import { ArrowLeft, Check, Printer } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser, roleAllows, WRITE_ROLES } from "@/lib/rbac";
import { chargeOpen } from "@/lib/charge-open";
import { arrears, nextDunningFrom } from "@/lib/dunning";
import { date, money } from "@/lib/format";
import { getDateLocale } from "@/lib/date-locale";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { monthCharges } from "@/lib/rent-components";
import { configuredProviders } from "@/server/letters";
import { cn } from "@/lib/utils";
import { DunningDialog } from "@/components/dunning-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const DAY = 86_400_000;

/** Mahnwesen eines Mietvertrags: Eskalation, offene Posten mit Mahnstand und Verlauf der Schreiben. */
export default async function DunningLeasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const t = await getTranslations();
  const locale = await getLocale();
  const df = await getDateLocale(locale);
  const currency = await getTenantCurrency(user.tenantId);
  const canWrite = roleAllows(user.role, WRITE_ROLES);
  const m = (x: number) => money(x, locale, currency);
  const now = new Date();

  const lease = await prisma.lease.findFirst({
    where: { id, tenantId: user.tenantId },
    include: {
      unit: { include: { building: { include: { property: true } } } },
      renters: { include: { person: true } },
      components: true, adjustments: true, reductions: true,
      charges: { include: { payments: { select: { amount: true } }, dunnings: { orderBy: { date: "asc" } } }, orderBy: { dueDate: "asc" } },
    },
  });
  if (!lease) notFound();
  const providers = canWrite ? await configuredProviders(user.tenantId) : [];
  const names = lease.renters.map((r) => [r.person.firstName, r.person.lastName].filter(Boolean).join(" ")).join(", ");

  const due = arrears(lease.charges.map((c) => ({
    id: c.id, type: c.type, period: c.period, description: c.description, dueDate: c.dueDate, amount: Number(c.amount), paid: Number(c.amount) - chargeOpen(c),
    dunnings: c.dunnings.map((d) => ({ level: d.level, date: d.date, fee: Number(d.fee), payUntil: d.payUntil })),
  })), now);
  // Monatsmiete (warm) im laufenden Monat, für die Schwelle der fristlosen Kündigung
  const monthly = monthCharges(lease, now.getUTCFullYear(), now.getUTCMonth(), false).reduce((s, c) => s + c.amount, 0);
  const twoRents = !!due && monthly > 0 && due.sum >= 2 * monthly;

  // Schreiben: alle Mahnungen mit demselben Zeitpunkt sind ein Schreiben (Mahnung über alles Überfällige)
  const letters = new Map<number, { date: Date; level: number; fee: number; payUntil: Date | null; posts: number }>();
  for (const c of lease.charges) for (const d of c.dunnings) {
    const k = d.date.getTime();
    const x = letters.get(k) ?? { date: d.date, level: 0, fee: 0, payUntil: d.payUntil, posts: 0 };
    letters.set(k, { ...x, level: Math.max(x.level, d.level), fee: x.fee + Number(d.fee), payUntil: x.payUntil ?? d.payUntil, posts: x.posts + 1 });
  }
  const history = [...letters.values()].sort((a, b) => b.date.getTime() - a.date.getTime());
  const reached = (n: number) => history.filter((h) => h.level === n).sort((a, b) => b.date.getTime() - a.date.getTime())[0];
  const nextFrom = nextDunningFrom(due?.last, now);

  const steps = [1, 2, 3].map((n) => {
    const h = reached(n);
    const isNext = !!due && !h && due.nextLevel === n && due.level < n;
    return { n, label: t(`dunningView.step${n}`), done: !!h, h, isNext };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Button variant="ghost" size="sm" render={<Link href="/dunning" />}>
            <ArrowLeft className="size-4" />
            {t("dunning.title")}
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">
            {lease.unit.building.property.name} · {lease.unit.label}
          </h1>
          <p className="text-sm text-muted-foreground">
            {names}
            {monthly > 0 && ` · ${t("dunningView.monthly", { amount: m(monthly) })}`}
            {" · "}
            <Link href={`/leases/${lease.id}`} className="hover:underline">{t("dunningView.lease")}</Link>
          </p>
        </div>
        {due && (
          <div className="text-right">
            <div className="text-2xl font-semibold tabular-nums text-red-600 dark:text-red-400" data-testid="dun-sum">{m(due.sum)}</div>
            <div className="text-sm text-muted-foreground">
              {t("dunning.since")} {date(due.since, df)} ({t("dunning.days", { count: due.days })})
            </div>
          </div>
        )}
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">{t("dunningView.steps")}</CardTitle>
          {canWrite && due && (
            <div className="flex items-center gap-1">
              {due.level > 0 && (
                <Button variant="ghost" size="icon" aria-label={t("print.printPdf")} title={t("print.printPdf")} render={<a href={`/api/dunning/${lease.id}/pdf?by=lease`} target="_blank" rel="noopener noreferrer" />}>
                  <Printer className="size-4" />
                </Button>
              )}
              {due.level < 3 && <DunningDialog leaseId={lease.id} renterName={names} hasEmail={!!lease.renters[0]?.person.email} providers={providers} from={nextFrom ? date(nextFrom, df) : undefined} />}
            </div>
          )}
        </CardHeader>
        <CardContent>
          <ol className="grid gap-2 sm:grid-cols-4" data-testid="dun-steps">
            {steps.map((s) => (
              <li key={s.n} className={cn("rounded-lg border p-3 text-sm", s.done && "border-emerald-500/40 bg-emerald-500/5", s.isNext && "border-amber-500/50 bg-amber-500/10")}>
                <div className="flex items-center gap-2 font-medium">
                  <span className={cn("flex size-5 items-center justify-center rounded-full border text-xs", s.done && "border-emerald-600 bg-emerald-600 text-white")}>
                    {s.done ? <Check className="size-3" /> : s.n}
                  </span>
                  {s.label}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {s.h ? (
                    <>
                      {t("dunningView.stepDone", { date: date(s.h.date, df) })}
                      {s.h.payUntil && <> · {t("dunningView.stepPayUntil", { date: date(s.h.payUntil, df) })}</>}
                    </>
                  ) : s.isNext ? (
                    nextFrom ? t("dunningView.stepFrom", { date: date(nextFrom, df) }) : t("dunningView.stepNext")
                  ) : null}
                </div>
              </li>
            ))}
            <li className={cn("rounded-lg border p-3 text-sm", twoRents && "border-red-500/50 bg-red-500/10")} data-testid="dun-step-4">
              <div className="flex items-center gap-2 font-medium">
                <span className="flex size-5 items-center justify-center rounded-full border text-xs">4</span>
                {t("dunningView.step4")}
              </div>
              {twoRents && <div className="mt-1 text-xs text-red-700 dark:text-red-400">{t("dunningView.twoRents", { amount: m(2 * monthly) })}</div>}
            </li>
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("dunningView.openItems")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!due ? (
            <p className="p-6 text-sm text-muted-foreground">{t("dunningView.none")}</p>
          ) : (
            <Table data-testid="dun-items">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("dunningView.month")}</TableHead>
                  <TableHead>{t("dunningView.type")}</TableHead>
                  <TableHead>{t("dunningView.due")}</TableHead>
                  <TableHead className="text-right">{t("dunningView.amount")}</TableHead>
                  <TableHead className="text-right">{t("dunningView.open")}</TableHead>
                  <TableHead>{t("dunningView.notices")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {due.items.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{`${String(c.period.getUTCMonth() + 1).padStart(2, "0")}/${c.period.getUTCFullYear()}`}</TableCell>
                    <TableCell className="whitespace-normal">
                      {t(`chargeType.${c.type}`)}
                      {c.description && <span className="text-xs text-muted-foreground"> · {c.description}</span>}
                    </TableCell>
                    <TableCell>
                      {date(c.dueDate, df)} <span className="text-xs text-muted-foreground">({t("dunning.days", { count: Math.floor((now.getTime() - c.dueDate.getTime()) / DAY) })})</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{m(c.amount)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{m(c.open)}</TableCell>
                    <TableCell className="space-x-1">
                      {c.dunnings.map((d) => (
                        <Badge key={d.date.getTime()} variant="outline" title={date(d.date, df)}>M{d.level}</Badge>
                      ))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("dunningView.history")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {history.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">{t("dunningView.noHistory")}</p>
          ) : (
            <Table data-testid="dun-history">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("dunningView.date")}</TableHead>
                  <TableHead>{t("dunningView.levelCol")}</TableHead>
                  <TableHead>{t("dunningView.payUntil")}</TableHead>
                  <TableHead className="text-right">{t("dunningView.posts")}</TableHead>
                  <TableHead className="text-right">{t("dunningView.fee")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((h) => (
                  <TableRow key={h.date.getTime()}>
                    <TableCell>{date(h.date, df)}</TableCell>
                    <TableCell>{t(`dunningView.step${Math.min(h.level, 3)}`)}</TableCell>
                    <TableCell>{h.payUntil ? date(h.payUntil, df) : "–"}</TableCell>
                    <TableCell className="text-right tabular-nums">{h.posts}</TableCell>
                    <TableCell className="text-right tabular-nums">{h.fee > 0 ? m(h.fee) : "–"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
