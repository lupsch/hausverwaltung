import { getTenantCurrency } from "@/lib/tenant-currency";
import { getTranslations, getLocale } from "next-intl/server";
import { requireUser } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { Link } from "@/i18n/navigation";
import { money, date } from "@/lib/format";
import { getDateLocale } from "@/lib/date-locale";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ColumnTable } from "@/components/table-columns";
import { DeleteButton } from "@/components/delete-button";
import { RentIncreaseDialog } from "@/components/lease-dialogs";
import { LimitText, reasonFor, RentIndexDialog } from "@/components/rent-index-check";
import { deleteRentIndex } from "@/server/actions/rent-index";
import { rentIncreaseCandidates } from "@/server/rent-index";
import { activePartners } from "@/server/partners";
import { configuredProviders } from "@/server/letters";
import { memoUnits, memoUnitView } from "@/server/partner-memo-units";
import { PartnerMemoForm } from "@/components/partner-memo-form";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Mieterhöhung nach Mietspiegel (Issue 04): Mietspiegel pflegen, Kandidaten prüfen, Verlangen vorbereiten. */
export default async function RentIncreasesPage() {
  const user = await requireUser();
  const t = await getTranslations();
  const locale = await getLocale();
  const currency = await getTenantCurrency(user.tenantId);
  const df = await getDateLocale(locale);
  const now = new Date();
  const m = (x: number) => money(x, locale, currency);

  const [indexes, { candidates, blocked }] = await Promise.all([
    prisma.rentIndex.findMany({
      where: { tenantId: user.tenantId },
      include: { _count: { select: { fields: true } } },
      orderBy: [{ city: "asc" }, { validFrom: "desc" }],
    }),
    rentIncreaseCandidates(user.tenantId, now),
  ]);
  // Vorlage für Gesellschafter nur bei Objekten mit Miteigentümern
  const propIds = [...new Set(candidates.filter((c) => c.suggestion != null).map((c) => c.lease.unit.building.property.id))];
  const partnersOf = new Map(await Promise.all(propIds.map(async (id) => [id, await activePartners(user.tenantId, id, now)] as const)));
  const memoProps = propIds.filter((id) => (partnersOf.get(id)?.length ?? 0) >= 2);
  // Versand der Vorlage: Briefanbieter und Gesellschafter mit E-Mail-Adresse
  const letterProviders = memoProps.length ? await configuredProviders(user.tenantId) : [];
  const partnerMails = (id: string) =>
    (partnersOf.get(id) ?? [])
      .filter((p) => p.person.email)
      .map((p) => ({ id: p.person.id, label: [p.person.firstName, p.person.lastName].filter(Boolean).join(" "), email: p.person.email! }));
  const memoFor = (c: (typeof candidates)[number]) => (c.suggestion != null && memoProps.includes(c.lease.unit.building.property.id) ? c.lease.unit.building.property.id : null);
  const memoViews = new Map(
    await Promise.all(
      memoProps.map(async (id) => [id, (await memoUnits(user.tenantId, candidates.filter((c) => memoFor(c) === id), now)).map(memoUnitView)] as const),
    ),
  );
  const propName = (id: string) => candidates.find((c) => c.lease.unit.building.property.id === id)!.lease.unit.building.property.name;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 sm:flex-nowrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("rentIndex.title")}
          </h1>
        </div>
        <RentIndexDialog />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("rentIndex.indexes")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {indexes.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              {t("rentIndex.emptyIndexes")}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("rentIndex.name")}</TableHead>
                  <TableHead>{t("rentIndex.city")}</TableHead>
                  <TableHead>{t("rentIndex.validity")}</TableHead>
                  <TableHead className="text-right">
                    {t("rentIndex.fieldCount")}
                  </TableHead>
                  <TableHead className="w-16 text-right">
                    {t("common.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {indexes.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-medium">
                      {i.name}{" "}
                      {i.qualified && (
                        <Badge variant="outline">
                          {t("rentIndex.qualifiedYes")}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>{i.city}</TableCell>
                    <TableCell>
                      {date(i.validFrom, df)} –{" "}
                      {i.validTo ? date(i.validTo, df) : t("leases.unlimited")}
                    </TableCell>
                    <TableCell className="text-right">
                      {i._count.fields}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <DeleteButton action={deleteRentIndex} id={i.id} />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">
            {t("rentIndex.candidates")}
          </CardTitle>
          {memoProps.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {memoProps.map((id) => (
                <PartnerMemoForm key={id} propertyId={id} units={memoViews.get(id) ?? []} currency={currency} providers={letterProviders} mails={partnerMails(id)} label={memoProps.length > 1 ? t("rentIndex.memoFor", { property: propName(id) }) : t("rentIndex.memo")} />
              ))}
            </div>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {candidates.length + blocked.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              {t("rentIndex.emptyCandidates")}
            </p>
          ) : (
            <ColumnTable name="rentIncreases">
<Table>
              <TableHeader>
                <TableRow>
                  {memoProps.length > 0 && <TableHead className="w-8" />}
                  <TableHead>{t("rentIndex.lease")}</TableHead>
                  <TableHead col="current" className="text-right">
                    {t("rentIndex.current")}
                  </TableHead>
                  <TableHead col="perM2" className="text-right">
                    {t("rentIndex.perM2")}
                  </TableHead>
                  <TableHead col="span">{t("rentIndex.span")}</TableHead>
                  <TableHead col="cap" className="text-right">
                    {t("rentIndex.capShort")}
                  </TableHead>
                  <TableHead col="from">{t("rentIndex.requestFrom")}</TableHead>
                  <TableHead col="suggestion" className="text-right">
                    {t("rentIndex.suggestion")}
                  </TableHead>
                  <TableHead col="limit">{t("rentIndex.limit")}</TableHead>
                  <TableHead className="w-40 text-right">
                    {t("common.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {candidates.map((c) => {
                  const l = c.lease;
                  const names = l.renters
                    .map((r) =>
                      [r.person.firstName, r.person.lastName]
                        .filter(Boolean)
                        .join(" "),
                    )
                    .join(", ");
                  return (
                    <TableRow key={l.id}>
                      {memoProps.length > 0 && (
                        <TableCell>
                          {memoFor(c) && (
                            <input
                              type="checkbox"
                              value={l.id}
                              data-memo-property={memoFor(c)}
                              defaultChecked
                              aria-label={t("rentIndex.memoPick")}
                              className="size-4"
                              data-testid={`memo-pick-${l.id}`}
                            />
                          )}
                        </TableCell>
                      )}
                      <TableCell className="whitespace-normal">
                        <Link
                          href={`/rent-increases/${l.id}`}
                          className="font-medium hover:underline"
                        >
                          {l.unit.building.property.name} · {l.unit.label}
                        </Link>
                        <div className="text-xs text-muted-foreground">
                          {names}
                        </div>
                      </TableCell>
                      <TableCell col="current" className="text-right">
                        {m(c.current)}
                      </TableCell>
                      <TableCell col="perM2" className="text-right">
                        {c.perM2 != null ? m(c.perM2) : "–"}
                      </TableCell>
                      <TableCell col="span">
                        {c.manual ? (
                          <>
                            {m(c.manual.sqm)}
                            <div className="text-xs text-muted-foreground">{t(`rentIndex.compSource.${c.manual.source}`)}</div>
                          </>
                        ) : c.comp ? (
                          `${m(c.comp.perM2.low)} – ${m(c.comp.perM2.high)}`
                        ) : (
                          <span className="text-muted-foreground">
                            {c.index
                              ? t("rentIndex.noFieldShort")
                              : t("rentIndex.noIndexShort")}
                          </span>
                        )}
                      </TableCell>
                      <TableCell col="cap" className="text-right">
                        {c.capMax != null ? m(c.capMax) : "–"}
                      </TableCell>
                      <TableCell col="from">
                        <span
                          className={
                            c.requestFrom > now ? "text-muted-foreground" : ""
                          }
                        >
                          {date(c.requestFrom, df)}
                        </span>
                      </TableCell>
                      <TableCell col="suggestion" className="text-right font-medium">
                        {c.suggestion != null
                          ? `+${m(c.suggestion - c.current)}`
                          : "–"}
                        {c.increasePct != null && (
                          <div className="text-xs font-normal text-muted-foreground tabular-nums">+{c.increasePct.toLocaleString(locale)} %</div>
                        )}
                      </TableCell>
                      <TableCell col="limit" className="whitespace-normal" data-testid={`limit-${l.id}`}>
                        <LimitText check={c} df={df} now={now} />
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end">
                          {c.pending ? (
                            <Badge variant="outline">
                              {t("rentIndex.pendingShort")}
                            </Badge>
                          ) : c.suggestion != null && c.requestFrom <= now ? (
                            <RentIncreaseDialog
                              leaseId={l.id}
                              effectiveGuess={iso(c.effectiveFrom)}
                              capBase={c.capBase}
                              capPercent={
                                l.unit.building.property.rentCapPercent
                              }
                              newRent={c.suggestion}
                              reason={reasonFor(c, locale, currency)}
                              triggerLabel={t("rentIndex.prepare")}
                            />
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {blocked.map((b) => (
                  <TableRow key={b.lease.id} className="text-muted-foreground" data-testid={`blocked-${b.lease.id}`}>
                    {memoProps.length > 0 && <TableCell />}
                    <TableCell>
                      <Link href={`/rent-increases/${b.lease.id}`} className="font-medium hover:underline">
                        {b.lease.unit.building.property.name} · {b.lease.unit.label}
                      </Link>
                      <div className="text-xs">
                        {b.lease.renters.map((r) => [r.person.firstName, r.person.lastName].filter(Boolean).join(" ")).join(", ")}
                      </div>
                    </TableCell>
                    <TableCell col="current" className="text-right">{m(b.current)}</TableCell>
                    <TableCell col="perM2" className="text-right">{Number(b.lease.unit.area) > 0 ? m(b.current / Number(b.lease.unit.area)) : "–"}</TableCell>
                    <TableCell col="span">–</TableCell>
                    <TableCell col="cap" className="text-right">–</TableCell>
                    <TableCell col="from">–</TableCell>
                    <TableCell col="suggestion" className="text-right">–</TableCell>
                    <TableCell col="limit" className="whitespace-normal">
                      {t(`adjustmentType.${b.by}`)}
                      {b.until && ` · ${t("rentIndex.lastStep", { date: date(b.until, df) })}`}
                    </TableCell>
                    <TableCell />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
</ColumnTable>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
