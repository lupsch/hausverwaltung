"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { requireWriter } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { saveFile } from "@/lib/storage";
import { money, date } from "@/lib/format";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { rentColdAt } from "@/lib/rent-components";
import { initialRent } from "@/lib/rent-increase-db";
import { rentIncreaseText, type RentStep } from "@/lib/rent-increase";
import { planRentIncrease, type RentPlanOption } from "@/lib/rent-increase-plan";
import { rentIncreaseCandidates, type RentCheck } from "@/server/rent-index";
import { reasonFor } from "@/components/rent-index-check";
import { partnerMemoPdf } from "@/server/partner-memo-pdf";
import { activePartners } from "@/server/partners";

export type PartnerMemoState = { ok?: boolean; error?: string; documentId?: string };

function stepsOf(c: RentCheck): RentStep[] {
  return c.lease.adjustments
    .filter((a) => a.applied || a.type === "STAFFEL" || (a.type === "ZUSTIMMUNG" && a.status === "ZUGESTIMMT"))
    .map((a) => ({ effectiveDate: a.effectiveDate, newRentCold: Number(a.newRentCold) }));
}

/**
 * Entscheidungsvorlage für die Gesellschafter eines Objekts: gewählte Mieterhöhungen mit Empfehlung (sofort
 * oder warten), Zustimmungsfeldern und den Texten der Verlangen als Anlage. Als PDF am Objekt abgelegt;
 * an den Verträgen wird nichts angefragt oder geändert.
 */
export async function createPartnerMemo(_p: PartnerMemoState, fd: FormData): Promise<PartnerMemoState> {
  const user = await requireWriter();
  const t = await getTranslations("partnerMemo");
  const propertyId = String(fd.get("propertyId") ?? "");
  const leaseIds = fd.getAll("leaseId").map(String);
  const property = await prisma.property.findFirst({ where: { id: propertyId, tenantId: user.tenantId }, select: { id: true, name: true, street: true, zip: true, city: true, rentCapPercent: true } });
  if (!property) return { error: "Objekt nicht gefunden" };
  const now = new Date();
  const partners = await activePartners(user.tenantId, property.id, now);
  if (partners.length < 2) return { error: "Das Objekt hat keine Miteigentümer" };
  const { candidates } = await rentIncreaseCandidates(user.tenantId, now);
  const chosen = candidates.filter((c) => leaseIds.includes(c.lease.id) && c.lease.unit.building.property.id === property.id && c.suggestion != null);
  if (!chosen.length) return { error: "Keine Einheit mit möglicher Erhöhung ausgewählt" };

  const locale = "de";
  const currency = await getTenantCurrency(user.tenantId);
  const m = (x: number) => money(x, locale, currency, true);
  const day = (d: Date) => date(d, "de");
  const month = (d: Date) => `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
  const sqm = (x: number, area: number) => (area > 0 ? `${(x / area).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/m²` : "");

  // Hausdurchschnitt: Kaltmiete je m² aller heute laufenden Verträge des Objekts
  const running = await prisma.lease.findMany({
    where: { tenantId: user.tenantId, unit: { building: { propertyId: property.id } }, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] },
    select: { rentCold: true, rentColdStart: true, unit: { select: { area: true } }, adjustments: { select: { type: true, effectiveDate: true, newRentCold: true, applied: true, status: true } } },
  });
  const rentSum = running.reduce((s, l) => s + rentColdAt(l.rentCold, l.adjustments, now, l.rentColdStart), 0);
  const areaSum = running.reduce((s, l) => s + Number(l.unit.area ?? 0), 0);
  const avg = areaSum > 0 ? rentSum / areaSum : null;

  const rows: string[][] = [];
  const recommendations: { unit: string; lines: string[] }[] = [];
  const letters: { unit: string; subject: string; paragraphs: string[] }[] = [];
  let plusMonth = 0;
  chosen.sort((a, b) => a.lease.unit.label.localeCompare(b.lease.unit.label, "de", { numeric: true }));
  for (const c of chosen) {
    const l = c.lease;
    const unit = l.unit.label;
    const names = l.renters.map((r) => [r.person.firstName, r.person.lastName].filter(Boolean).join(" ")).join(", ");
    const plan = planRentIncrease({
      current: c.current,
      steps: stepsOf(c),
      initialRent: initialRent(Number(l.rentCold), l.adjustments, l.rentColdStart),
      lastChange: c.lastChange,
      earliest: c.effectiveFrom,
      compMid: c.comp?.monthly.mid ?? null,
      capPercent: property.rentCapPercent,
    });
    const first = plan.best.raises[0];
    const limitBy = (o: RentPlanOption) => {
      const r = o.raises[0];
      if (!r || c.comp == null) return t("limitCap");
      return Math.abs(r.rent - Math.floor(c.comp.monthly.mid * 100) / 100) < 0.01 ? t("limitIndex") : t("limitCap");
    };
    if (first) plusMonth += first.rent - c.current;
    rows.push([
      unit,
      names,
      `${m(c.current)}\n${sqm(c.current, c.area)}`,
      first ? `${m(first.rent)}\n${sqm(first.rent, c.area)}` : "–",
      first ? m(first.rent - c.current) : "–",
      first ? m((first.rent - c.current) * 12) : "–",
      first ? day(first.date) : "–",
      first ? limitBy(plan.best) : "–",
    ]);
    const lines: string[] = [];
    const nowFirst = plan.now.raises[0];
    if (!first) lines.push(t("recNone"));
    else if (plan.best === plan.now) {
      lines.push(t("recNow", { date: day(first.date), rent: m(first.rent), plus: m(first.rent - c.current) }));
      lines.push(t("recNowNoBetter"));
    } else {
      lines.push(t("recWait", { date: day(first.date), rent: m(first.rent), plus: m(first.rent - c.current), nowDate: nowFirst ? day(nowFirst.date) : "–", nowRent: nowFirst ? m(nowFirst.rent) : "–" }));
      lines.push(t("recGain", { years: plan.horizonMonths / 12, gain: m(plan.waitGain), n: plan.best.raises.length, m: plan.now.raises.length }));
    }
    const later = plan.best.raises.slice(1);
    if (later.length) lines.push(t("recPath", { list: later.map((r) => `${month(r.date)} ${m(r.rent)}`).join(", ") }));
    recommendations.push({ unit: `${unit} · ${names}`, lines });
    if (first) {
      const text = rentIncreaseText({
        names,
        unit,
        property: [property.name !== property.street ? property.name : null, property.street, `${property.zip} ${property.city}`].filter(Boolean).join(", "),
        oldRent: m(c.current),
        newRent: m(first.rent),
        reason: reasonFor(c, locale, currency, first.rent) ?? "",
      });
      letters.push({ unit: `${unit} · ${day(first.date)}`, subject: text.subject, paragraphs: text.paragraphs });
    }
  }

  const stamp = now.toISOString().slice(0, 10);
  const pdf = await partnerMemoPdf({
    title: t("title"),
    subtitle: t("subtitle", { property: `${property.name}, ${property.zip} ${property.city}`, date: day(now) }),
    facts: [
      ...(avg != null ? [[t("avg"), `${avg.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/m²`] as [string, string]] : []),
      [t("cap"), t("capValue", { pct: property.rentCapPercent })],
    ],
    table: {
      head: [t("unit"), t("tenant"), t("current"), t("proposed"), t("perMonth"), t("perYear"), t("from"), t("limit")],
      rows,
      total: chosen.length > 1 ? [t("total"), "", "", "", m(plusMonth), m(plusMonth * 12), "", ""] : undefined,
    },
    recommendations,
    partners: partners.map((p) => ({ name: [p.person.firstName, p.person.lastName].filter(Boolean).join(" "), share: `${Number(p.share).toLocaleString("de-DE")} %` })),
    letters,
    labels: { recommendations: t("recTitle"), partners: t("partners"), consent: t("consent"), signature: t("signature"), annex: t("annex") },
    page: (n, of) => t("page", { n, of }),
  });
  const name = `${t("fileName", { date: stamp })}.pdf`;
  const doc = await prisma.document.create({
    data: { tenantId: user.tenantId, propertyId: property.id, category: "SONSTIGES", name, mime: "application/pdf", size: pdf.length, storageKey: await saveFile(pdf, name) },
  });
  await audit(user, "CREATE", "Document", doc.id, name);
  revalidatePath("/", "layout");
  return { ok: true, documentId: doc.id };
}
