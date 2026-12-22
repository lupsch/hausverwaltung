import { ArrowLeft, ChevronRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser, roleAllows, WRITE_ROLES } from "@/lib/rbac";
import { getDateLocale } from "@/lib/date-locale";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeleteButton } from "@/components/delete-button";
import { PropertyNav } from "@/components/property-nav";
import { KeyDialog, KeySettingDialog, KeyValueDialog, PersonsDialog, fixed } from "@/components/allocation-keys";
import { deleteAllocationKey } from "@/server/actions/allocation-keys";
import { loadKeyOverview } from "@/server/key-overview";
import { loadAccountContext } from "@/server/cost-types";
import { accountDefaults, accountOptions, defaultValues, type KeyDefault } from "@/lib/cost-account";

export default async function PropertyKeysPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ at?: string }> }) {
  const { id } = await params;
  const { at: atParam } = await searchParams;
  const user = await requireUser();
  const canWrite = roleAllows(user.role, WRITE_ROLES);
  const t = await getTranslations();
  const locale = await getLocale();
  const df = await getDateLocale(locale);
  const property = await prisma.property.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, name: true } });
  if (!property) notFound();

  const parsed = atParam ? new Date(`${atParam}T00:00:00Z`) : null;
  const at = parsed && !Number.isNaN(parsed.getTime()) ? parsed : new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const [ov, ctx] = await Promise.all([loadKeyOverview(user.tenantId, id, at), loadAccountContext(user.tenantId, id)]);

  const n = (v: number | null | undefined, digits = 2) => (v == null ? "–" : fixed(v, locale, digits));
  const pct = (v: number | null | undefined, total: number) => (v != null && total > 0 ? `${fixed((v / total) * 100, locale, 1)} %` : "");
  // Schlüssel je Konto: Vorgabe laut Kontenplan und wirksam in diesem Objekt
  const base = accountDefaults(ctx.accounts, ctx.types);
  const keyNames = new Map(ctx.keys.map((k) => [k.id, k.name]));
  const keyLabel = (enc: string | null | undefined) =>
    !enc ? "–" : enc.startsWith("KEY:") ? (keyNames.get(enc.slice(4)) ?? t("allocationMethod.KEY")) : t(`allocationMethod.${enc}`);
  const keyText = (d: KeyDefault | undefined) => {
    if (!d?.method) return "–";
    if (!d.method2) return keyLabel(d.method);
    const p = Number(d.share1Pct ?? 50);
    return `${p} % ${keyLabel(d.method)} / ${100 - p} % ${keyLabel(d.method2)}`;
  };
  const overridden = new Set(ctx.overrides.map((o) => o.choice));
  const accounts = accountOptions(ctx.accounts, (k) => t(`costType.${k}`), null, ctx.types);

  // Schlüssel oben, die Anteile der Einheiten darunter zum Aufklappen
  type Row = (typeof ov.rows)[number];
  type KeyLine = { enc: string; label: string; unitLabel?: string | null; digits: number; total: number; value: (r: Row) => number | null | undefined; cell?: (r: Row) => React.ReactNode; own?: (typeof ov.keys)[number] };
  const lines: KeyLine[] = [
    { enc: "AREA", label: t("allocationMethod.AREA"), unitLabel: "m²", digits: 2, total: ov.totals.area, value: (r) => r.area },
    {
      enc: "HEATING_AREA", label: t("allocationMethod.HEATING_AREA"), unitLabel: "m²", digits: 2, total: ov.totals.heatingArea, value: (r) => r.heatingArea ?? r.area,
      cell: (r) => (r.heatingArea == null ? <span className="text-muted-foreground">{n(r.area)}</span> : n(r.heatingArea)),
    },
    { enc: "ROOMS", label: t("allocationMethod.ROOMS"), digits: 1, total: ov.totals.rooms, value: (r) => r.rooms },
    { enc: "UNITS", label: t("allocationMethod.UNITS"), digits: 0, total: ov.totals.units, value: () => 1 },
    {
      enc: "PERSONS", label: t("allocationMethod.PERSONS"), digits: 0, total: ov.totals.persons, value: (r) => r.persons,
      cell: (r) => (r.lease && canWrite ? <PersonsDialog lease={r.lease} current={r.persons} title={`${t("allocationMethod.PERSONS")} · ${r.label}`} df={df} /> : n(r.persons, 0)),
    },
    { enc: "MEA", label: t("allocationMethod.MEA"), digits: 2, total: ov.totals.mea, value: (r) => r.mea },
    ...ov.keys.map((k): KeyLine => ({
      enc: `KEY:${k.id}`, label: k.name, unitLabel: k.unitLabel, digits: k.decimals, total: ov.totals.keys[k.id], own: k, value: (r) => r.keys[k.id]?.value,
      cell: (r) =>
        canWrite ? (
          <KeyValueDialog
            keyId={k.id} unitId={r.id} title={`${k.name} · ${r.label}`} history={r.keys[k.id]?.history ?? []}
            current={r.keys[k.id]?.value ?? null} decimals={k.decimals} df={df} locale={locale}
          />
        ) : (
          n(r.keys[k.id]?.value, k.decimals)
        ),
    })),
  ];
  const usedBy = (enc: string) => accounts.filter((a) => ctx.defaults[a.value]?.method === enc || ctx.defaults[a.value]?.method2 === enc);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Button variant="ghost" size="sm" render={<Link href="/properties" />}>
          <ArrowLeft className="size-4" />
          {t("properties.title")}
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">{property.name}</h1>
      </div>
      <PropertyNav propertyId={id} active="keys" />

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">{t("propertyNav.keys")}</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <form className="flex items-center gap-2 text-sm">
              <label htmlFor="at" className="text-muted-foreground">{t("allocKeys.at")}</label>
              <input id="at" name="at" type="date" defaultValue={at.toISOString().slice(0, 10)} className="h-8 rounded-md border bg-transparent px-2" />
              <Button type="submit" size="sm" variant="outline">{t("common.apply")}</Button>
            </form>
            {canWrite && <KeyDialog propertyId={id} />}
          </div>
        </CardHeader>
        <CardContent className="p-0" data-testid="key-list">
          {lines.map((k) => {
            const used = usedBy(k.enc);
            return (
              <details key={k.enc} className="group border-t" data-testid={`key-${k.enc}`}>
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                  <span className="min-w-0 flex-1 font-medium">
                    {k.label}
                    {k.own && <Badge variant="secondary" className="ml-2">{t("allocKeys.ownBadge")}</Badge>}
                  </span>
                  <span className="text-sm text-muted-foreground">{used.length > 0 ? t("allocKeys.accounts", { count: used.length }) : ""}</span>
                  <span className="w-32 shrink-0 text-right tabular-nums">
                    {k.total > 0 ? n(k.total, k.digits) : "–"}
                    {k.total > 0 && k.unitLabel ? ` ${k.unitLabel}` : ""}
                  </span>
                </summary>
                <div className="space-y-2 px-4 pb-4 pl-11">
                  {(used.length > 0 || (k.own && canWrite)) && (
                    <div className="flex items-start justify-between gap-4 text-sm text-muted-foreground">
                      <span>{used.map((a) => a.label).join(", ")}</span>
                      {k.own && canWrite && (
                        <span className="flex shrink-0">
                          <KeyDialog propertyId={id} value={k.own} />
                          <DeleteButton action={deleteAllocationKey} id={k.own.id} description={k.own.used ? t("allocKeys.deleteUsed", { count: k.own.used }) : undefined} />
                        </span>
                      )}
                    </div>
                  )}
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("allocKeys.unit")}</TableHead>
                        <TableHead className="w-32 text-right">{t("allocKeys.value")}</TableHead>
                        <TableHead className="w-24 text-right">{t("allocKeys.share")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ov.rows.map((r) => (
                        <TableRow key={r.id} data-testid={`key-row-${r.id}`}>
                          <TableCell>
                            <Link href={`/units/${r.id}`} className="font-medium hover:underline">{r.label}</Link>
                            <span className="ml-2 text-xs text-muted-foreground">{r.lease ? r.lease.renters || t("allocKeys.leased") : t("allocKeys.vacant")}</span>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{k.cell ? k.cell(r) : n(k.value(r), k.digits)}</TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">{pct(k.value(r), k.total)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </details>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-0">
          <CardTitle className="text-base">{t("allocKeys.perAccount")}</CardTitle>
        </CardHeader>
        <CardContent className="max-h-[32rem] overflow-y-auto p-0">
          <Table data-testid="key-accounts">
            <TableHeader>
              <TableRow>
                <TableHead>{t("costAccounts.account")}</TableHead>
                <TableHead>{t("allocKeys.planDefault")}</TableHead>
                <TableHead>{t("allocKeys.inProperty")}</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {accounts.map((a) => {
                const own = overridden.has(a.value);
                return (
                  <TableRow key={a.value} data-testid={`keyacc-${a.value}`}>
                    <TableCell>{a.label}</TableCell>
                    <TableCell className="text-muted-foreground">{keyText(base[a.value])}</TableCell>
                    <TableCell>
                      {own ? (
                        <span className="inline-flex items-center gap-1.5">
                          {keyText(ctx.defaults[a.value])}
                          <Badge variant="secondary">{t("allocKeys.overridden")}</Badge>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{t("allocKeys.asPlan")}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {canWrite && (
                        <KeySettingDialog
                          propertyId={id} choice={a.value} title={a.label} keys={ctx.keys}
                          value={defaultValues(ctx.defaults[a.value]) ?? {}} overridden={own}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
