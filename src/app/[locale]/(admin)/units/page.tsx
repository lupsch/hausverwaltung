import { getTranslations, getLocale } from "next-intl/server";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { money, decimal } from "@/lib/format";
import { rentColdAt, type RentComponentLike } from "@/lib/rent-components";
import { requireUser } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { DataTable, DataBody, DataRow, SortHead } from "@/components/data-table";
import { csvMoney, csvNumber, unitSortKey } from "@/lib/data-table";
import { customColumns, extraColumns, leaseColumns } from "@/components/extra-columns";
import { getDateLocale } from "@/lib/date-locale";
import { UnitDialog } from "@/components/entity-dialogs";
import { LeaseDialog } from "@/components/lease-dialogs";
import { ImportDialog } from "@/components/import-dialog";
import { DeleteButton } from "@/components/delete-button";
import { deleteUnit } from "@/server/actions/objects";

export default async function UnitsPage() {
  const user = await requireUser();
  const t = await getTranslations();
  const locale = await getLocale();
  const currency = await getTenantCurrency(user.tenantId);
  const df = await getDateLocale(locale);

  const [units, customDefs, leaseDefs, persons, properties] = await Promise.all([
    prisma.unit.findMany({
      where: { tenantId: user.tenantId },
      include: {
        building: { include: { property: true } },
        leases: {
          select: {
            startDate: true,
            endDate: true,
            rentCold: true,
            rentColdStart: true,
            adjustments: { select: { type: true, effectiveDate: true, newRentCold: true, applied: true, status: true } },
            components: { select: { type: true, amount: true, effectiveDate: true, endDate: true } },
            renters: { include: { person: { select: { firstName: true, lastName: true } } } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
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
    prisma.person.findMany({
      where: { tenantId: user.tenantId },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: { id: true, firstName: true, lastName: true },
    }),
    prisma.property.findMany({
      where: { tenantId: user.tenantId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, buildings: { select: { id: true, name: true }, orderBy: { createdAt: "asc" } } },
    }),
  ]);
  // Auswahl für „Neue Einheit“: jedes Gebäude; Objekte ohne Gebäude bekommen beim Anlegen das Standardgebäude.
  const buildingOpts = properties.flatMap((p) =>
    p.buildings.length
      ? p.buildings.map((b) => ({ value: b.id, label: `${p.name} · ${b.name}` }))
      : [{ value: `property:${p.id}`, label: `${p.name} · ${t("buildings.defaultName")}` }],
  );
  // Objekt und Gebäude nur zeigen, wenn es mehrere gibt
  const manyProperties = properties.length > 1;
  const manyBuildings = manyProperties || properties.some((p) => p.buildings.length > 1);
  const importPresets = (
    await prisma.importPreset.findMany({ where: { tenantId: user.tenantId, entity: "unit" }, orderBy: { createdAt: "asc" } })
  ).map((p) => ({ id: p.id, name: p.name, mapping: p.mapping as Record<string, number> }));

  const personOpts = persons.map((p) => ({ value: p.id, label: `${p.lastName}${p.firstName ? `, ${p.firstName}` : ""}` }));
  const now = new Date();
  type LeaseRow = {
    startDate: Date;
    endDate: Date | null;
    rentCold: unknown;
    rentColdStart: unknown;
    adjustments: Parameters<typeof rentColdAt>[1];
    components: RentComponentLike[];
    renters: { person: { firstName: string; lastName: string } }[];
  };
  const activeLease = (leases: LeaseRow[]) =>
    leases.find((l) => l.startDate <= now && (!l.endDate || l.endDate >= now));
  const occupied = (leases: LeaseRow[]) => !!activeLease(leases);
  // nicht selbst vermietet und ohne Vertrag: kein Leerstand (#369)
  const status = (u: { leases: LeaseRow[]; excludeFromOccupancy: boolean }) => (occupied(u.leases) ? "occupied" : u.excludeFromOccupancy ? "excluded" : "vacant");
  const tenantNames = (leases: LeaseRow[]) => {
    const l = activeLease(leases);
    return l ? l.renters.map((r) => `${r.person.firstName} ${r.person.lastName}`.trim()).join(", ") : "";
  };
  // Aktuelle Kaltmiete inkl. fälliger Staffel-/Index-/Zustimmungsanpassungen, und je m² Wohnfläche.
  const currentRent = (leases: LeaseRow[]) => {
    const l = activeLease(leases);
    return l ? rentColdAt(l.rentCold, l.adjustments, now, l.rentColdStart) : null;
  };
  const perSqm = (rent: number | null, area: unknown) => (rent != null && Number(area) > 0 ? rent / Number(area) : null);

  // Zusatzspalten, über die Spaltenauswahl einblendbar
  const fmt = { locale, currency, df };
  type Row = (typeof units)[number];
  const size = extraColumns<Row>([
    { col: "rooms", label: t("fields.rooms"), kind: "number", value: (u) => (u.rooms ? Number(u.rooms) : null) },
    { col: "heatingArea", label: t("fields.heatingArea"), kind: "number", value: (u) => (u.heatingArea != null ? Number(u.heatingArea) : null) },
    { col: "mea", label: "MEA", kind: "number", value: (u) => u.mea },
  ], fmt);
  const more = extraColumns<Row>([
    ...leaseColumns<Row>(t, now, (u) => activeLease(u.leases)),
    ...customColumns<Row>(customDefs),
  ], fmt);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 sm:flex-nowrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("units.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("units.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ImportDialog entity="unit" presets={importPresets} />
          {buildingOpts.length > 0 && <UnitDialog buildings={buildingOpts} customDefs={customDefs} />}
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {units.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">{t("units.empty")}</p>
          ) : (
            <DataTable name="units" off={[...size.off, ...more.off]} csvName={t("units.title")} csvColumns={[t("units.property"), t("units.building"), t("fields.label"), t("fields.type"), t("fields.area"), t("units.status"), t("units.tenant"), t("units.rentCold"), t("units.rentPerSqm"), ...size.labels, ...more.labels]} defaultSort="unit:asc" filters={[...(manyProperties ? [{ col: "property", label: t("units.property"), options: properties.map((x) => ({ value: x.id, label: x.name })) }] : []), { col: "type", label: t("fields.type"), options: [...new Set(units.map((u) => u.type))].map((k) => ({ value: k, label: t(`unitType.${k}`) })) }, { col: "status", label: t("units.status"), options: [{ value: "occupied", label: t("units.occupied") }, { value: "vacant", label: t("units.vacant") }, { value: "excluded", label: t("units.excludeFromOccupancy") }] }]}>
<Table>
              <TableHeader>
                <TableRow>
                  <SortHead fixed col="unit">{t("fields.label")}</SortHead>
                  <SortHead col="type">{t("fields.type")}</SortHead>
                  {manyProperties && <SortHead col="property">{t("units.property")}</SortHead>}
                  {manyBuildings && <SortHead col="building">{t("units.building")}</SortHead>}
                  <SortHead col="area" firstDir="desc" className="text-right">{t("fields.area")}</SortHead>
                  {size.heads}
                  <SortHead col="status">{t("units.status")}</SortHead>
                  <SortHead col="tenant">{t("units.tenant")}</SortHead>
                  <SortHead col="rent" firstDir="desc" className="text-right">{t("units.rentCold")}</SortHead>
                  <SortHead col="sqm" firstDir="desc" className="text-right">{t("units.rentPerSqm")}</SortHead>
                  {more.heads}
                  <SortHead csv={false} className="w-24 text-right">{t("common.actions")}</SortHead>
                </TableRow>
              </TableHeader>
              <DataBody colSpan={10 + size.off.length + more.off.length}>
                {units.map((u) => {
                  const rent = currentRent(u.leases);
                  const sqm = perSqm(rent, u.area);
                  return (
                  <DataRow key={u.id} sort={{ unit: unitSortKey(`${u.building.property.name} ${u.building.name}`, u.label), type: t(`unitType.${u.type}`), property: unitSortKey(u.building.property.name, u.label), building: unitSortKey(`${u.building.name}`, u.label), area: Number(u.area), status: { occupied: 0, vacant: 1, excluded: 2 }[status(u)], tenant: tenantNames(u.leases) || null, rent, sqm, ...size.sort(u), ...more.sort(u) }} search={`${u.label} ${u.building.property.name} ${u.building.name} ${t(`unitType.${u.type}`)} ${tenantNames(u.leases)}`} filter={{ property: u.building.property.id, type: u.type, status: status(u) }}
                    csv={[
                      u.building.property.name, u.building.name, u.label, t(`unitType.${u.type}`), csvNumber(Number(u.area), locale),
                      t({ occupied: "units.occupied", vacant: "units.vacant", excluded: "units.excludeFromOccupancy" }[status(u)]), tenantNames(u.leases), csvMoney(rent, locale), csvMoney(sqm, locale), ...size.csv(u), ...more.csv(u),
                    ]}>
                    <TableCell className="font-medium">
                      <Link href={`/units/${u.id}`} className="hover:underline">
                        {u.label}
                      </Link>
                    </TableCell>
                    <TableCell col="type">{t(`unitType.${u.type}`)}</TableCell>
                    {manyProperties && <TableCell col="property" className="text-muted-foreground">{u.building.property.name}</TableCell>}
                    {manyBuildings && <TableCell col="building" className="text-muted-foreground">{u.building.name}</TableCell>}
                    <TableCell col="area" className="text-right">{decimal(Number(u.area), locale)}</TableCell>
                    {size.cells(u)}
                    <TableCell col="status">
                      {occupied(u.leases) ? (
                        <Badge variant="secondary">{t("units.occupied")}</Badge>
                      ) : (
                        <Badge variant="outline">{t(status(u) === "excluded" ? "units.excludeFromOccupancy" : "units.vacant")}</Badge>
                      )}
                    </TableCell>
                    <TableCell col="tenant" className="min-w-32 whitespace-normal text-muted-foreground">
                      {tenantNames(u.leases) || <span className="text-xs">{t("common.none")}</span>}
                    </TableCell>
                    <TableCell col="rent" className="text-right tabular-nums">{rent != null ? money(rent, locale, currency) : <span className="text-muted-foreground">–</span>}</TableCell>
                    <TableCell col="sqm" className="text-right tabular-nums">{sqm != null ? money(sqm, locale, currency) : <span className="text-muted-foreground">–</span>}</TableCell>
                    {more.cells(u)}
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {!occupied(u.leases) && (
                          <LeaseDialog
                            presetUnitId={u.id}
                            persons={personOpts}
                            customDefs={leaseDefs}
                            triggerLabel={t("units.assignTenant")}
                          />
                        )}
                        <UnitDialog
                          buildingId={u.buildingId}
                          customDefs={customDefs}
                          unit={{
                            id: u.id,
                            label: u.label,
                            type: u.type,
                            area: String(u.area),
                            rooms: u.rooms ? String(u.rooms) : undefined,
                            heatingArea: u.heatingArea != null ? String(u.heatingArea) : undefined,
                            mea: u.mea != null ? String(u.mea) : undefined,
                            excludeFromOccupancy: u.excludeFromOccupancy,
                            wohnlage: u.wohnlage,
                            rentIndexAdjust: u.rentIndexAdjust != null ? String(u.rentIndexAdjust) : undefined,
                            rentIndexNote: u.rentIndexNote,
                            compRentSqm: u.compRentSqm != null ? String(u.compRentSqm) : undefined,
                            compRentSource: u.compRentSource,
                            compRentDate: u.compRentDate,
                            custom: (u.custom as Record<string, string>) ?? {},
                          }}
                        />
                        <DeleteButton action={deleteUnit} id={u.id} />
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
