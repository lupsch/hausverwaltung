import "server-only";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { atBuilding } from "@/lib/building-address";
import { date as fmtDate } from "@/lib/format";
import { defaultRooms, type ProtocolKey, type ProtocolMeter, type ProtocolRoom } from "@/lib/tenant-change";
import { signatureJpeg } from "@/server/wohnungsgeber";
import { handoverPdf } from "@/server/handover-pdf";

const name = (p: { firstName: string; lastName: string }) =>
  [p.firstName, p.lastName].filter(Boolean).join(" ");

/**
 * Übergabeprotokoll aus dem gespeicherten Stand als PDF. blank = zum Ausdrucken
 * (Fehlendes als Leerzeile, ohne erfasste Unterschriften).
 */
export async function renderProtocol(
  tenantId: string,
  id: string,
  opts: { blank: boolean; locale: string; dateLocale: string },
): Promise<{ pdf: Buffer; filename: string } | null> {
  const p = await prisma.handoverProtocol.findFirst({
    where: { id, tenantId },
    include: {
      lease: {
        include: {
          renters: { include: { person: true } },
          unit: {
            include: {
              building: {
                include: { property: { include: { tenant: { select: { name: true } } } } },
              },
            },
          },
        },
      },
    },
  });
  if (!p) return null;
  const unit = p.lease.unit;
  const property = atBuilding(unit.building);
  const meters = await prisma.meter.findMany({
    where: {
      tenantId,
      unitId: unit.id,
      AND: [
        { OR: [{ installedAt: null }, { installedAt: { lte: p.date } }] },
        { OR: [{ removedAt: null }, { removedAt: { gte: p.date } }] },
      ],
    },
    orderBy: [{ type: "asc" }, { serialNo: "asc" }],
  });
  const saved = (p.meters as ProtocolMeter[]) ?? [];
  const tm = await getTranslations({ locale: opts.locale, namespace: "meterType" });
  const kindTitle = p.kind === "AUSZUG" ? "Übergabeprotokoll Auszug" : "Übergabeprotokoll Einzug";
  const pdf = await handoverPdf({
    kind: p.kind as "AUSZUG" | "EINZUG",
    date: fmtDate(p.date, opts.dateLocale),
    manager: property.tenant.name,
    property: `${property.name}, ${property.street}, ${property.zip} ${property.city}`,
    unit: unit.label,
    renters: p.lease.renters.map((r) => name(r.person)).join(", ") || "–",
    participants: p.participants ?? "",
    newAddress: p.newAddress ?? "",
    meters: meters.map((m) => {
      const v = saved.find((x) => x.meterId === m.id)?.value;
      return {
        label: `${tm(m.type)} · Nr. ${m.serialNo}${m.location ? ` · ${m.location}` : ""}`,
        value: v != null ? String(v).replace(".", ",") : "",
      };
    }),
    keys: (p.keys as ProtocolKey[]) ?? [],
    rooms: (p.rooms as ProtocolRoom[])?.length ? (p.rooms as ProtocolRoom[]) : opts.blank ? defaultRooms() : [],
    measures: p.measures ?? "",
    signTenant: opts.blank ? null : (signatureJpeg(p.signTenant ?? undefined)?.jpeg ?? null),
    signLandlord: opts.blank ? null : (signatureJpeg(p.signLandlord ?? undefined)?.jpeg ?? null),
    blank: opts.blank,
  });
  return {
    pdf,
    filename: `${kindTitle} ${property.name} ${unit.label} ${p.date.toISOString().slice(0, 10)}.pdf`,
  };
}
