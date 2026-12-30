import { getTenantCurrency } from "@/lib/tenant-currency";
import { ArrowLeft, FileText, Gauge, FileSignature, TrendingUp } from "lucide-react";
import { getTranslations, getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireUser, roleAllows, WRITE_ROLES } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { NoteCards, NoteDialog } from "@/components/notes";
import { Link } from "@/i18n/navigation";
import { money, date, decimal, intlLocale } from "@/lib/format";
import { rentHistory } from "@/lib/rent-stages";
import { getDateLocale } from "@/lib/date-locale";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MeterDialog, MeterExchangeDialog, ReadingDialog } from "@/components/entity-dialogs";
import { LeaseDialog } from "@/components/lease-dialogs";
import { DeleteButton } from "@/components/delete-button";
import { CalibrationBadge, MeterTypeBadge, ConsumptionCell } from "@/components/meter-badges";
import { deleteMeter, deleteReading } from "@/server/actions/objects";
import { TabNav } from "@/components/tab-nav";
import { consumptions } from "@/lib/meter-consumption";
import { DocumentList } from "@/components/document-list";
import { DocumentDialog } from "@/components/document-dialog";
import { rentColdAt } from "@/lib/rent-components";
import { UnitFile } from "@/components/unit-file";
import { RentHistoryChart } from "@/components/unit-charts";

const UNIT_TABS = ["overview", "file", "meters", "documents", "notes"] as const;

export default async function UnitDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; meters?: string }>;
}) {
  const { id } = await params;
  const { tab: wanted, meters: meterParam } = await searchParams;
  const tab = UNIT_TABS.find((k) => k === wanted) ?? "overview";
  const meterFilter = meterParam === "all" || meterParam === "removed" ? meterParam : "active";
  const user = await requireUser();
  // Notizen (#89)
  const notes = await prisma.note.findMany({
    where: { tenantId: user.tenantId, unitId: id },
    include: { _count: { select: { documents: true } } },
    orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
  });
  const t = await getTranslations();
  const locale = await getLocale();
  const currency = await getTenantCurrency(user.tenantId);
  const df = await getDateLocale(locale);

  const unit = await prisma.unit.findFirst({
    where: { id, tenantId: user.tenantId },
    include: {
      building: { include: { property: true } },
      leases: {
        orderBy: { startDate: "desc" },
        include: {
          renters: { include: { person: true } },
          adjustments: { select: { type: true, effectiveDate: true, newRentCold: true, applied: true, status: true } },
          components: { select: { type: true, amount: true, effectiveDate: true, endDate: true } },
        },
      },
      documents: { select: { id: true, name: true, category: true, createdAt: true, mime: true }, orderBy: { createdAt: "desc" } },
      meters: {
        orderBy: { createdAt: "asc" },
        include: { readings: { orderBy: { date: "desc" } }, replaces: { select: { serialNo: true } }, replacedBy: { select: { serialNo: true } } },
      },
    },
  });

  if (!unit) notFound();
  const meters = unit.meters.filter((m) => meterFilter === "all" || (meterFilter === "removed") === !!m.removedAt);

  const [persons, unitDefs, leaseDefs] = await Promise.all([
    prisma.person.findMany({
      where: { tenantId: user.tenantId },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    prisma.customFieldDef.findMany({
      where: { tenantId: user.tenantId, entity: "UNIT" },
      orderBy: { createdAt: "asc" },
      select: { key: true, label: true },
    }),
    prisma.customFieldDef.findMany({
      where: { tenantId: user.tenantId, entity: "LEASE" },
      orderBy: { createdAt: "asc" },
      select: { key: true, label: true },
    }),
  ]);
  const personOpts = persons.map((p) => ({ value: p.id, label: `${p.lastName}${p.firstName ? `, ${p.firstName}` : ""}` }));
  const canWrite = roleAllows(user.role, WRITE_ROLES);
  const now = new Date();
  const unitCustom = (unit.custom as Record<string, string>) ?? {};

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Button
          variant="ghost"
          size="sm"
          render={<Link href={`/properties/${unit.building.propertyId}`} />}
        >
          <ArrowLeft className="size-4" />
          {unit.building.property.name}
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">{unit.label}</h1>
        <div className="flex flex-wrap gap-2 pt-1 text-sm text-muted-foreground">
          <Badge variant="outline">{t(`unitType.${unit.type}`)}</Badge>
          <span>
            {decimal(Number(unit.area), locale)} m²
            {unit.rooms ? ` · ${decimal(Number(unit.rooms), locale)} ${t("fields.rooms")}` : ""}
            {unit.mea != null ? ` · MEA ${decimal(unit.mea, locale)}` : ""}
          </span>
        </div>
      </div>

      <TabNav
        base={`/units/${unit.id}`}
        testId="unit"
        active={tab}
        tabs={UNIT_TABS.map((k) => ({ key: k, label: t(`unitTabs.${k}`), count: { meters: unit.meters.filter((x) => !x.removedAt).length, documents: unit.documents.length, notes: notes.length }[k as string] }))}
      />

      {tab === "overview" && notes.some((n) => n.pinned) && (
        <NoteCards canWrite={canWrite} notes={notes.filter((n) => n.pinned).map((n) => ({ ...n, documentCount: n._count.documents }))} />
      )}

      {tab === "overview" && unitDefs.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t("customFields.title")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {unitDefs.map((d) => (
              <div key={d.key} className="flex justify-between text-sm">
                <span className="text-muted-foreground">{d.label}</span>
                <span>{unitCustom[d.key] || t("common.none")}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Mietverhältnisse, auch frühere */}
      {tab === "overview" && <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSignature className="size-4" />
            {t("leases.title")}
          </CardTitle>
          <LeaseDialog presetUnitId={unit.id} persons={personOpts} customDefs={leaseDefs} triggerLabel={t("leases.new")} />
        </CardHeader>
        <CardContent className="space-y-2">
          {unit.leases.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("leases.empty")}</p>
          ) : (
            unit.leases.map((l) => (
              <Link
                key={l.id}
                href={`/leases/${l.id}`}
                className="flex items-center justify-between rounded-md border px-3 py-2 text-sm hover:bg-muted"
              >
                <span className="font-medium">
                  {l.renters.map((r) => `${r.person.firstName} ${r.person.lastName}`.trim()).join(", ") ||
                    t("common.none")}
                </span>
                <span className="text-muted-foreground">
                  {money(rentColdAt(l.rentCold, l.adjustments, l.endDate && l.endDate < now ? l.endDate : now), locale, currency)} · {date(l.startDate, df)}
                  {l.endDate ? ` – ${date(l.endDate, df)}` : ""}
                </span>
              </Link>
            ))
          )}
        </CardContent>
      </Card>}

      {/* Mietverlauf der Einheit über alle Verträge: Kaltmiete, €/m², Vorauszahlung, Warmmiete je Stand */}
      {tab === "overview" && unit.leases.length > 0 && (
        <Card data-testid="unit-rent-history">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="size-4" />
              {t("unitDetail.rentHistory")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {(() => {
              // Stufenlinie: je Stand bis zum nächsten bzw. Vertragsende (offen = heute); Kaltmiete je m², ohne Fläche absolut
              const area = Number(unit.area);
              const today = new Date();
              const series = [...unit.leases]
                .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
                .map((l) => {
                  const st = rentHistory(l);
                  const end = l.endDate && l.endDate < today ? l.endDate : today;
                  return {
                    label: l.renters.map((r) => [r.person.lastName, r.person.firstName].filter(Boolean).join(", ")).join("; ") || t("common.none"),
                    stages: st
                      .filter((x) => x.from <= end)
                      .map((x, i) => ({ from: x.from.toISOString(), to: (st[i + 1] && st[i + 1].from < end ? st[i + 1].from : end).toISOString(), value: area > 0 ? x.cold / area : x.cold, cold: x.cold })),
                  };
                })
                .filter((s) => s.stages.length);
              return <RentHistoryChart series={series} perSqm={area > 0} fmt={{ locale, currency }} labels={{ cold: t("unitDetail.rhCold") }} />;
            })()}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("unitDetail.rhFrom")}</TableHead>
                  <TableHead>{t("unitDetail.rhReason")}</TableHead>
                  <TableHead className="text-right">{t("unitDetail.rhCold")}</TableHead>
                  <TableHead className="text-right">€/m²</TableHead>
                  <TableHead className="text-right">{t("unitDetail.rhChange")}</TableHead>
                  <TableHead className="text-right">{t("unitDetail.rhPrepayment")}</TableHead>
                  <TableHead className="text-right">{t("unitDetail.rhWarm")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(() => {
                  // Veränderung der Kaltmiete zum zeitlich vorigen Stand, auch über den Mieterwechsel hinweg
                  const area = Number(unit.area);
                  const flat = unit.leases.flatMap((l) => rentHistory(l).map((st) => ({ key: `${l.id}-${st.from.toISOString()}`, from: st.from, cold: st.cold })));
                  flat.sort((a, b) => a.from.getTime() - b.from.getTime());
                  const prev = new Map(flat.map((x, i) => [x.key, i > 0 ? flat[i - 1].cold : null]));
                  const sqm = (v: number) => new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
                  const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${sqm(Math.abs(v))}`;
                  const change = (key: string, cold: number) => {
                    const p = prev.get(key);
                    if (p == null || p <= 0 || Math.abs(cold - p) < 0.005) return "–";
                    const pct = signed(((cold - p) / p) * 100) + " %";
                    return area > 0 ? `${pct} · ${signed((cold - p) / area)} €/m²` : pct;
                  };
                  return unit.leases.map((l) => {
                  const stages = rentHistory(l).reverse(); // neuester Stand oben
                  return [
                    <TableRow key={l.id} className="bg-muted/40 hover:bg-muted/40">
                      <TableCell colSpan={7} className="font-medium">
                        <Link href={`/leases/${l.id}`} className="hover:underline">
                          {l.renters.map((r) => [r.person.lastName, r.person.firstName].filter(Boolean).join(", ")).join("; ") || t("common.none")}
                        </Link>
                        <span className="ml-2 font-normal text-muted-foreground">
                          {date(l.startDate, df)} – {l.endDate ? date(l.endDate, df) : t("leases.unlimited")}
                        </span>
                      </TableCell>
                    </TableRow>,
                    ...stages.map((st) => (
                      <TableRow key={`${l.id}-${st.from.toISOString()}`}>
                        <TableCell className="tabular-nums">{date(st.from, df)}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {st.reason === "START" ? t("leases.start") : st.reason === "COMPONENTS" ? t("unitDetail.rhComponents") : t(`adjustmentType.${st.reason}`)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{money(st.cold, locale, currency)}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">{area > 0 ? sqm(st.cold / area) : "–"}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground" data-testid="rh-change">{change(`${l.id}-${st.from.toISOString()}`, st.cold)}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(st.prepayment, locale, currency)}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{money(st.warm, locale, currency)}</TableCell>
                      </TableRow>
                    )),
                  ];
                  });
                })()}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {tab === "meters" && <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gauge className="size-4" />
            {t("unitDetail.meters")}
          </CardTitle>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {unit.meters.some((m) => m.removedAt) && (["active", "removed", "all"] as const).map((k) => (
              <Button key={k} size="sm" variant={k === meterFilter ? "default" : "outline"} aria-current={k === meterFilter} render={<Link href={`/units/${unit.id}?tab=meters${k === "active" ? "" : `&meters=${k}`}`} scroll={false} />}>
                {t(`meters.filter.${k}`)}
              </Button>
            ))}
            {canWrite && meters.length > 0 && (
              <Button size="sm" variant="outline" nativeButton={false} render={<a href={`/api/unit-file/${unit.id}/meters?status=${meterFilter}&locale=${locale}`} target="_blank" />} data-testid="meters-pdf">
                <FileText className="size-4" /> {t("leaseTabs.paymentsPdf")}
              </Button>
            )}
            <MeterDialog unitId={unit.id} />
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {meters.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t(unit.meters.length ? "meters.empty" : "unitDetail.noMeters")}</p>
          ) : (
            meters.map((m) => {
              const cons = consumptions(m.readings.map((r) => ({ id: r.id, date: r.date, value: Number(r.value) })));
              return (
              <div key={m.id} className="rounded-lg border">
                <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
                  <div className="flex items-center gap-2">
                    <MeterTypeBadge type={m.type} />
                    <span className="text-sm font-medium">{m.serialNo}</span>
                    {m.location && <span className="text-sm text-muted-foreground">{m.location}</span>}
                    {m.tags.map((tag) => (<Badge key={tag} variant="outline">{tag}</Badge>))}
                    {m.radioId && <span className="text-xs text-muted-foreground">{t("meters.radioId")}: {m.radioId}</span>}
                    {m.marketLocationId && <span className="text-xs text-muted-foreground">{t("meters.marketLocationId")}: {m.marketLocationId}</span>}
                    {!m.removedAt && <CalibrationBadge until={m.calibratedUntil} />}
                    {/* Zählerwechsel (#141) */}
                    {m.removedAt && (
                      <Badge variant="outline">
                        {t("unitDetail.removedOn", { date: date(m.removedAt, df) })}
                        {m.replacedBy ? ` → ${m.replacedBy.serialNo}` : ""}
                      </Badge>
                    )}
                    {m.replaces && (
                      <span className="text-xs text-muted-foreground">
                        {t("unitDetail.replaces", { serialNo: m.replaces.serialNo, date: m.installedAt ? date(m.installedAt, df) : "" })}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <ReadingDialog meterId={m.id} meter={m} />
                    <MeterDialog meter={m} />
                    {/* #324: Tauschen abgesetzt, damit es nicht mit „Neuer Stand“ verwechselt wird */}
                    {!m.removedAt && <span className="ml-2 border-l pl-2"><MeterExchangeDialog meterId={m.id} /></span>}
                    <DeleteButton action={deleteMeter} id={m.id} />
                  </div>
                </div>
                {m.readings.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-muted-foreground">
                    {t("unitDetail.noReadings")}
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("fields.date")}</TableHead>
                        <TableHead className="text-right">{t("fields.value")}</TableHead>
                        <TableHead className="text-right">{t("meters.consumption")}</TableHead>
                        <TableHead>{t("meters.reason")}</TableHead>
                        <TableHead className="w-16 text-right">{t("common.actions")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {m.readings.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>{date(r.date, df)}</TableCell>
                          <TableCell className="text-right">{Number(r.value).toLocaleString(locale, { maximumFractionDigits: 4 })}</TableCell>
                          <TableCell className="text-right"><ConsumptionCell c={cons.get(r.id)} locale={locale} /></TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {[r.reason ? t(`readingReason.${r.reason}`) : "", r.note ?? ""].filter(Boolean).join(" · ")}
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end">
                              <DeleteButton action={deleteReading} id={r.id} />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
              );
            })
          )}
        </CardContent>
      </Card>}

      {/* Wohnungsakte (Issue 07) */}
      {tab === "file" && <UnitFile unitId={unit.id} tenantId={user.tenantId} canWrite={canWrite} fmt={{ locale, currency, df }} />}

      {tab === "documents" && <Card data-testid="unit-documents">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">{t("documents.title")}</CardTitle>
          {canWrite && <DocumentDialog properties={[]} units={[]} persons={[]} dropTarget preset={{ link: "", propertyId: unit.building.propertyId, unitId: unit.id }} />}
        </CardHeader>
        <CardContent className="space-y-1.5"><DocumentList documents={unit.documents} df={df} /></CardContent>
      </Card>}

      {/* Notizen (#89) */}
      {tab === "notes" && <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">{t("notes.title")}</CardTitle>
          {canWrite && <NoteDialog preset={{ unitId: id }} />}
        </CardHeader>
        <CardContent>
          <NoteCards
            canWrite={canWrite}
            notes={notes.map((n) => ({ ...n, documentCount: n._count.documents }))}
          />
        </CardContent>
      </Card>}
    </div>
  );
}
