import { prisma } from "@/lib/prisma";
import { atBuilding, BUILDING_PLACE } from "@/lib/building-address";
import { rentColdAt } from "@/lib/rent-components";
import { lastRentChange, type RentStep } from "@/lib/rent-increase";
import { capBaseFor, initialRent } from "@/lib/rent-increase-db";
import {
  comparativeRent,
  findRentIndexField,
  manualComp,
  increasePct,
  rentLimit,
  suggestRent,
} from "@/lib/rent-index";

const addMonths = (d: Date, n: number) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate()));

/** Gültiger Mietspiegel für einen Ort an einem Tag (neuester zuerst). */
export async function rentIndexFor(tenantId: string, city: string, at: Date) {
  return prisma.rentIndex.findFirst({
    where: {
      tenantId,
      city: { equals: city.trim(), mode: "insensitive" },
      validFrom: { lte: at },
      OR: [{ validTo: null }, { validTo: { gte: at } }],
    },
    include: { fields: true },
    orderBy: { validFrom: "desc" },
  });
}

const leaseSelect = {
  id: true,
  startDate: true,
  endDate: true,
  rentCold: true,
  rentColdStart: true,
  indexBase: true,
  renters: {
    select: { person: { select: { firstName: true, lastName: true } } },
  },
  adjustments: {
    select: {
      type: true,
      effectiveDate: true,
      newRentCold: true,
      applied: true,
      status: true,
    },
  },
  unit: {
    select: {
      id: true,
      label: true,
      type: true,
      area: true,
      wohnlage: true,
      rentIndexAdjust: true,
      compRentSqm: true,
      compRentSource: true,
      compRentDate: true,
      building: {
        select: {
          ...BUILDING_PLACE,
          property: {
            select: {
              id: true,
              name: true,
              city: true,
              buildYear: true,
              rentCapPercent: true,
              management: true,
              wohnlage: true,
            },
          },
        },
      },
    },
  },
} as const;

type LeaseRow = NonNullable<Awaited<ReturnType<typeof loadLease>>>;
const loadLease = (tenantId: string, id: string) =>
  prisma.lease.findFirst({ where: { id, tenantId }, select: leaseSelect });

/**
 * Prüfung einer Mieterhöhung nach § 558 BGB für einen Vertrag: aktuelle Miete, Vergleichsmiete laut
 * Mietspiegel, Sperrfristen, Kappungsgrenze und Vorschlag. Null bei Indexmiete (§ 557b) und während einer
 * laufenden Staffelmiete (§ 557a Abs. 2); nach der letzten Staffelstufe ist § 558 wieder möglich, die Stufen
 * zählen dann für Sperrfrist und Kappungsgrenze.
 */
function evaluate(
  l: LeaseRow,
  index: Awaited<ReturnType<typeof rentIndexFor>>,
  now: Date,
) {
  if (l.indexBase != null || l.adjustments.some((a) => a.type === "INDEX" || (a.type === "STAFFEL" && a.effectiveDate > now)))
    return null;
  const p = atBuilding(l.unit.building);
  const area = Number(l.unit.area);
  const current = rentColdAt(l.rentCold, l.adjustments, now, l.rentColdStart);
  const steps: RentStep[] = l.adjustments
    .filter(
      (a) =>
        a.applied || a.type === "STAFFEL" || (a.type === "ZUSTIMMUNG" && a.status === "ZUGESTIMMT"),
    )
    .map((a) => ({
      effectiveDate: a.effectiveDate,
      newRentCold: Number(a.newRentCold),
    }));
  const last = lastRentChange(l.startDate, steps, new Date(8.64e15));
  const requestFrom = addMonths(last, 12); // Verlangen frühestens (§ 558 Abs. 1 S. 2)
  // Wirksam frühestens: Sperrfrist 15 Monate, und nach Zugang 3. Monat (bei Zugang heute)
  const inThree = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 3, 1),
  );
  const lockEnd = addMonths(last, 15);
  const effectiveFrom = lockEnd > inThree ? lockEnd : inThree;
  const capBase = capBaseFor(
    effectiveFrom,
    steps,
    initialRent(Number(l.rentCold), l.adjustments, l.rentColdStart),
  );
  const capMax =
    capBase != null
      ? Math.floor(capBase * (100 + p.rentCapPercent)) / 100
      : null;
  const pending = l.adjustments.some(
    (a) =>
      a.type === "ZUSTIMMUNG" &&
      (a.status === "ENTWURF" || a.status === "ANGEFRAGT"),
  );
  const traits = { buildYear: p.buildYear, area, location: l.unit.wohnlage ?? p.wohnlage };
  // eigene Vergleichsmiete der Einheit nur, wenn kein Mietspiegel bzw. kein passendes Feld da ist
  const field = index ? findRentIndexField(index.fields, traits) : null;
  const manual = field ? null : manualComp(l.unit);
  const adjust =
    !manual && l.unit.rentIndexAdjust != null ? Number(l.unit.rentIndexAdjust) : null;
  const comp = field
    ? comparativeRent(field, area, adjust)
    : manual ? comparativeRent({ low: manual.sqm, mid: manual.sqm, high: manual.sqm }, area, null) : null;
  const suggestion = comp ? suggestRent(current, comp.monthly.mid, capMax) : null;
  return {
    lease: l,
    area,
    current,
    perM2: area > 0 ? Math.round((current / area) * 100) / 100 : null,
    lastChange: last,
    requestFrom,
    effectiveFrom,
    capBase,
    capMax,
    pending,
    index,
    field,
    adjust,
    traits,
    manual,
    comp,
    suggestion,
    increasePct: suggestion != null ? increasePct(current, suggestion) : null,
    limit: comp ? rentLimit(current, comp.monthly.mid, capMax) : null,
  };
}

export type RentCheck = NonNullable<ReturnType<typeof evaluate>>;

export async function rentCheckForLease(
  tenantId: string,
  leaseId: string,
  now = new Date(),
): Promise<RentCheck | null> {
  const l = await loadLease(tenantId, leaseId);
  if (
    !l ||
    !["WOHNUNG", "ZIMMER"].includes(l.unit.type) ||
    l.unit.building.property.management !== "MIET"
  )
    return null;
  return evaluate(
    l,
    await rentIndexFor(tenantId, atBuilding(l.unit.building).city, now),
    now,
  );
}

export type RentBlocked = { lease: LeaseRow; current: number; by: "INDEX" | "STAFFEL"; until: Date | null };

/** Alle laufenden Wohnraum-Mietverträge mit Prüfung, sortiert nach möglichem Mehrbetrag; dazu die mit Staffel- oder Indexmiete. */
export async function rentIncreaseCandidates(
  tenantId: string,
  now = new Date(),
): Promise<{ candidates: RentCheck[]; blocked: RentBlocked[] }> {
  const leases = await prisma.lease.findMany({
    where: {
      tenantId,
      startDate: { lte: now },
      OR: [{ endDate: null }, { endDate: { gte: now } }],
      unit: {
        type: { in: ["WOHNUNG", "ZIMMER"] },
        building: { property: { management: "MIET" } },
      },
    },
    select: leaseSelect,
  });
  const indexes = new Map<string, Awaited<ReturnType<typeof rentIndexFor>>>();
  const out: RentCheck[] = [];
  const blocked: RentBlocked[] = [];
  for (const l of leases) {
    const city = atBuilding(l.unit.building).city.trim().toLowerCase();
    if (!indexes.has(city))
      indexes.set(city, await rentIndexFor(tenantId, city, now));
    const r = evaluate(l, indexes.get(city)!, now);
    if (r) out.push(r);
    else {
      const steps = l.adjustments.filter((a) => a.type === "STAFFEL" && a.effectiveDate > now).map((a) => +a.effectiveDate);
      const index = l.adjustments.some((a) => a.type === "INDEX");
      blocked.push({ lease: l, current: rentColdAt(l.rentCold, l.adjustments, now, l.rentColdStart), by: index ? "INDEX" : "STAFFEL", until: !index && steps.length ? new Date(Math.max(...steps)) : null });
    }
  }
  const gain = (r: RentCheck) => (r.suggestion ?? r.current) - r.current;
  out.sort((a, b) => gain(b) - gain(a) || +a.requestFrom - +b.requestFrom);
  blocked.sort((a, b) => a.lease.unit.label.localeCompare(b.lease.unit.label, "de", { numeric: true }));
  return { candidates: out, blocked };
}

/**
 * Vergleichsmiete einer Einheit unabhängig vom Vertrag (Neuvermietung): Mietspiegelfeld nach Baujahr, Fläche und
 * Wohnlage (Einheit, sonst Objekt), einschließlich Zu-/Abschlag der Einheit. Null ohne Fläche oder passendes Feld.
 */
export async function unitComparative(tenantId: string, unitId: string, at = new Date()) {
  const u = await prisma.unit.findFirst({
    where: { id: unitId, tenantId },
    select: {
      area: true,
      wohnlage: true,
      rentIndexAdjust: true,
      compRentSqm: true,
      compRentSource: true,
      compRentDate: true,
      building: { select: { ...BUILDING_PLACE, property: { select: { city: true, buildYear: true, wohnlage: true } } } },
    },
  });
  const area = Number(u?.area ?? 0);
  if (!u || !(area > 0)) return null;
  const p = atBuilding(u.building);
  const index = await rentIndexFor(tenantId, p.city, at);
  const field = index ? findRentIndexField(index.fields, { buildYear: p.buildYear, area, location: u.wohnlage ?? p.wohnlage }) : null;
  // ohne Mietspiegel bzw. passendes Feld: eigene Vergleichsmiete der Einheit
  const manual = field ? null : manualComp(u);
  if (manual) return { area, index: index ? { name: index.name } : null, manual, comp: comparativeRent({ low: manual.sqm, mid: manual.sqm, high: manual.sqm }, area, null) };
  if (!index || !field) return { area, index: index ? { name: index.name } : null, comp: null };
  const adjust = u.rentIndexAdjust != null ? Number(u.rentIndexAdjust) : null;
  return { area, index: { name: index.name }, comp: comparativeRent(field, area, adjust) };
}
