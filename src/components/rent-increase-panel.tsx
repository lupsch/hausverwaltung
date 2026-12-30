import { Check } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { prisma } from "@/lib/prisma";
import { money, date } from "@/lib/format";
import { getDateLocale } from "@/lib/date-locale";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { capBaseFor, initialRent, requestInfo } from "@/lib/rent-increase-db";
import { consentDeadlines } from "@/lib/rent-increase";
import { residentialUnit } from "@/lib/rent-history";
import { rentCheckForLease } from "@/server/rent-index";
import { monthlyPrepaymentAt } from "@/lib/rent-components";
import { nkSuggestion } from "@/server/fixed-texts";
import { RentIndexCard } from "@/components/rent-index-check";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdjustmentDialog, RentIncreaseDialog, RentIncreaseRequestDialog, RentIncreaseAnswerDialog } from "@/components/lease-dialogs";
import { DeleteButton } from "@/components/delete-button";
import { applyAdjustment, deleteAdjustment } from "@/server/actions/leases";

/**
 * Mieterhöhung eines Vertrags: Vergleichsmiete laut Mietspiegel und Mietanpassungen mit Verlangen, Fristen und
 * Status (#155). Auf der Vertragsseite und als eigene Seite unter Mieterhöhung.
 */
export async function RentIncreasePanel({ tenantId, leaseId }: { tenantId: string; leaseId: string }) {
  const t = await getTranslations();
  const tl = await getTranslations("leaseForm");
  const locale = await getLocale();
  const currency = await getTenantCurrency(tenantId);
  const df = await getDateLocale(locale);
  const lease = await prisma.lease.findFirst({
    where: { id: leaseId, tenantId },
    select: { id: true, rentCold: true, rentColdStart: true, indexBase: true, indexBaseDate: true, startDate: true, endDate: true, unit: { select: { type: true, building: { select: { property: { select: { rentCapPercent: true } } } } } }, adjustments: { orderBy: { effectiveDate: "asc" } } },
  });
  if (!lease) return null;
  // beendeter Vertrag: keine Vergleichsmiete und keine neue Erhöhung, nur die bisherigen Anpassungen
  const today = new Date(new Date().toISOString().slice(0, 10));
  const ended = !!lease.endDate && lease.endDate < today;
  if (ended && !lease.adjustments.length) return null;
  // Mieterhöhung mit Zustimmung (#155): Versandstand/Zugang je Erhöhung, Vorschläge für den Dialog
  const increases = new Map(
    (await requestInfo(lease.adjustments)).map((info, i) => [lease.adjustments[i].id, info] as const),
  );
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const effectiveGuess = consentDeadlines(new Date(Date.now() + 3 * 86_400_000)).effectiveFrom;
  const rentSteps = lease.adjustments
    .filter((a) => a.applied || (a.type === "ZUSTIMMUNG" && a.status === "ZUGESTIMMT"))
    .map((a) => ({ effectiveDate: a.effectiveDate, newRentCold: Number(a.newRentCold) }));
  // Indexmiete: zuletzt erreichter Index ist die Basis der nächsten Anpassung
  const lastIndexAdj = lease.adjustments.filter((a) => a.type === "INDEX" && a.indexNew != null).at(-1);
  const lastIndex = lastIndexAdj ? Number(lastIndexAdj.indexNew) : lease.indexBase != null ? Number(lease.indexBase) : null;
  const startRent = initialRent(Number(lease.rentCold), lease.adjustments, lease.rentColdStart);
  const capBaseGuess = capBaseFor(effectiveGuess, rentSteps, startRent);
  // Vergleichsmiete laut Mietspiegel (Issue 04); null bei Gewerbe, Staffel- oder Indexmiete
  const rentCheck = ended ? null : await rentCheckForLease(tenantId, lease.id);
  // NK-Anpassung im Verlangen: nur mit festgeschriebener Abrechnung (§ 560 Abs. 4 BGB), Vorschlag daraus
  const nkSug = (await nkSuggestion(tenantId, [lease.id])).get(lease.id);
  const nk = nkSug
    ? { current: monthlyPrepaymentAt(await prisma.rentComponent.findMany({ where: { leaseId: lease.id, tenantId } }), today), suggest: nkSug.amount }
    : null;

  return (
    <>
      {rentCheck && <RentIndexCard check={rentCheck} locale={locale} currency={currency} df={df} />}

      {/* Mietanpassungen */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="text-base">{t("adjustment.title")}</CardTitle>
            {lease.indexBase != null && (
              <p className="text-sm text-muted-foreground" data-testid="lease-index-info">
                {tl("indexInfo", { base: Number(lease.indexBase).toLocaleString(locale, { maximumFractionDigits: 2 }) })}
                {lease.indexBaseDate ? ` (${lease.indexBaseDate.toISOString().slice(5, 7)}/${lease.indexBaseDate.getUTCFullYear()})` : ""}
              </p>
            )}
          </div>
          {!ended && <div className="flex flex-wrap gap-2">
            <RentIncreaseDialog
              leaseId={lease.id}
              effectiveGuess={iso(effectiveGuess)}
              capBase={capBaseGuess}
              capPercent={lease.unit.building.property.rentCapPercent}
            />
            <AdjustmentDialog leaseId={lease.id} residential={residentialUnit(lease.unit.type)} indexBase={lastIndex} />
          </div>}
        </CardHeader>
        <CardContent className="p-0">
          {lease.adjustments.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">{t("adjustment.empty")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("fields.type")}</TableHead>
                  <TableHead>{t("adjustment.effectiveDate")}</TableHead>
                  <TableHead className="text-right">{t("adjustment.newRent")}</TableHead>
                  <TableHead>{t("leases.status")}</TableHead>
                  <TableHead className="w-28 text-right">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {/* neueste zuerst, Vertragsbeginn zuletzt */}
                {[...lease.adjustments].reverse().map((a) => {
                  const inc = a.type === "ZUSTIMMUNG" ? increases.get(a.id) : undefined;
                  return (
                  <TableRow key={a.id}>
                    <TableCell className="whitespace-normal">
                      {t(`adjustmentType.${a.type}`)}
                      {a.reason && <div className="max-w-64 truncate text-xs text-muted-foreground" title={a.reason}>{a.reason}</div>}
                    </TableCell>
                    <TableCell>
                      {/* vor der Zustimmung: aus dem Zugang berechnet, sonst der geplante Tag */}
                      {date(inc?.deadlines && inc.state !== "ZUGESTIMMT" ? inc.deadlines.effectiveFrom : a.effectiveDate, df)}
                      {inc && !inc.deadlines && <div className="text-xs text-muted-foreground">{t("rentIncrease.planned")}</div>}
                    </TableCell>
                    <TableCell className="text-right">{money(Number(a.newRentCold), locale, currency)}</TableCell>
                    <TableCell className="whitespace-normal">
                      {inc ? (
                        <div className="space-y-0.5">
                          <Badge variant={inc.state === "ABGELEHNT" || inc.state === "KEINE_ANTWORT" ? "destructive" : inc.state === "ZUGESTIMMT" ? "secondary" : "outline"}>
                            {a.applied ? t("adjustment.applied") : t(`rentIncrease.state.${inc.state}`)}
                          </Badge>
                          {inc.channel && <div className="text-xs text-muted-foreground">{t(inc.channel === "EMAIL" ? "rentIncrease.channelEmail" : "rentIncrease.channelLetter")}</div>}
                          {inc.receivedAt && inc.deadlines && (
                            <div className="text-xs text-muted-foreground">
                              {t("rentIncrease.deadlines", {
                                received: date(inc.receivedAt, df),
                                until: date(inc.deadlines.considerUntil, df),
                                from: date(inc.deadlines.effectiveFrom, df),
                              })}
                            </div>
                          )}
                        </div>
                      ) : (
                        <Badge variant={a.applied ? "secondary" : "outline"}>
                          {a.applied ? t("adjustment.applied") : t("adjustment.planned")}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        {inc && inc.state === "ENTWURF" && !inc.channel && <RentIncreaseRequestDialog id={a.id} nk={nk} currency={currency} />}
                        {inc && !a.applied && (inc.state !== "ENTWURF" || !inc.channel) && (
                          <RentIncreaseAnswerDialog id={a.id} receivedAt={inc.receivedAt ? iso(inc.receivedAt) : undefined} />
                        )}
                        {inc && inc.state === "ENTWURF" && inc.channel && (
                          <Button variant="ghost" size="sm" render={<Link href={inc.channel === "EMAIL" ? "/communication?box=out" : "/communication?box=letters"} />}>
                            {t("rentIncrease.openDraft")}
                          </Button>
                        )}
                        {!a.applied && a.effectiveDate <= new Date() && (!inc || inc.state === "ZUGESTIMMT") && (
                          <form action={applyAdjustment}>
                            <input type="hidden" name="id" value={a.id} />
                            <Button type="submit" variant="ghost" size="icon" aria-label={t("adjustment.apply")}>
                              <Check className="size-4" />
                            </Button>
                          </form>
                        )}
                        <DeleteButton action={deleteAdjustment} id={a.id} />
                      </div>
                    </TableCell>
                  </TableRow>
                  );
                })}
                {/* Mietverlauf ab Vertragsbeginn (#305): Anfangsmiete vor der ersten Anpassung (unten) */}
                <TableRow>
                  <TableCell className="text-muted-foreground">{t("adjustment.start")}</TableCell>
                  <TableCell>{date(lease.startDate, df)}</TableCell>
                  <TableCell className="text-right">
                    {startRent != null ? money(startRent, locale, currency) : <span className="text-muted-foreground">{t("adjustment.startUnknown")}</span>}
                  </TableCell>
                  <TableCell />
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

    </>
  );
}
