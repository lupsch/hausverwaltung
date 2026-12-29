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
import { mergeLetterPdf } from "@/lib/pdf-merge";
import { nkContext, renderFixedText, renderRentIncrease, rentIncreaseContext } from "@/lib/fixed-texts";
import type { RentPlanOption } from "@/lib/rent-increase-plan";
import { rentIncreaseCandidates } from "@/server/rent-index";
import { reasonFor } from "@/components/rent-index-check";
import { partnerMemoPdf } from "@/server/partner-memo-pdf";
import { activePartners } from "@/server/partners";
import { memoUnits, renterNames } from "@/server/partner-memo-units";
import { fixedText } from "@/server/fixed-texts";
import { buildLetterPdf, letterRecipients, letterSender, serialLetters, tenantGreeting } from "@/server/letters";
import { placeAndDate } from "@/server/letter-drafts";

export type PartnerMemoState = { ok?: boolean; error?: string; documentId?: string };

const amount = (v: FormDataEntryValue | null) => {
  // Zahlenfeld liefert „463.03“; deutsch getippt „1.234,56“
  const raw = String(v ?? "").trim();
  const s = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

/**
 * Entscheidungsvorlage für die Gesellschafter eines Objekts: gewählte Mieterhöhungen (Betrag und Zeitpunkt aus
 * dem Dialog, NK-Anpassung optional) mit Empfehlung, Zustimmungsfeldern und den Schreiben an die Mieter als
 * angehängte Briefe. Texte aus den Vorlagen (Mieterhöhung, NK-Anpassung, Gesellschafter), Briefkopf des Mandanten.
 * Als PDF am Objekt abgelegt; an den Verträgen wird nichts angefragt oder geändert.
 */
export async function createPartnerMemo(_p: PartnerMemoState, fd: FormData): Promise<PartnerMemoState> {
  const user = await requireWriter();
  const t = await getTranslations("partnerMemo");
  const propertyId = String(fd.get("propertyId") ?? "");
  const leaseIds = fd.getAll("leaseId").map(String);
  const showPath = fd.get("showPath") === "on";
  const note = String(fd.get("note") ?? "").trim();
  const deadlineRaw = String(fd.get("deadline") ?? "").trim();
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
  const address = [property.name !== property.street ? property.name : null, property.street, `${property.zip} ${property.city}`].filter(Boolean).join(", ");

  // Auswahl aus dem Dialog prüfen, bevor etwas erzeugt wird
  const units = await memoUnits(user.tenantId, chosen, now);
  const picks = [];
  for (const u of units) {
    const id = u.c.lease.id;
    const option = fd.get(`when_${id}`) === "now" ? u.plan.now : u.plan.best;
    const raise = option.raises[0];
    if (!raise) continue;
    const rent = amount(fd.get(`rent_${id}`)) ?? raise.rent;
    if (Number.isNaN(rent) || rent <= u.c.current) return { error: `${u.c.lease.unit.label}: Betrag muss über der heutigen Kaltmiete liegen` };
    if (rent > raise.rent + 0.005) return { error: `${u.c.lease.unit.label}: höchstens ${m(raise.rent)}` };
    const nk = amount(fd.get(`nk_${id}`));
    if (nk != null && (Number.isNaN(nk) || nk < 0)) return { error: `${u.c.lease.unit.label}: NK-Vorauszahlung ungültig` };
    picks.push({ u, option, date: raise.date, rent, nk: nk != null && Math.abs(nk - u.nkCurrent) >= 0.005 ? nk : null });
  }
  if (!picks.length) return { error: "Keine Einheit mit möglicher Erhöhung ausgewählt" };

  // Hausdurchschnitt: Kaltmiete je m² aller heute laufenden Verträge des Objekts
  const running = await prisma.lease.findMany({
    where: { tenantId: user.tenantId, unit: { building: { propertyId: property.id } }, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] },
    select: { rentCold: true, rentColdStart: true, unit: { select: { area: true } }, adjustments: { select: { type: true, effectiveDate: true, newRentCold: true, applied: true, status: true } } },
  });
  const rentSum = running.reduce((s, l) => s + rentColdAt(l.rentCold, l.adjustments, now, l.rentColdStart), 0);
  const areaSum = running.reduce((s, l) => s + Number(l.unit.area ?? 0), 0);
  const avg = areaSum > 0 ? rentSum / areaSum : null;

  const [tplRent, tplNk, tplIntro, sender, pd] = await Promise.all([
    fixedText(user.tenantId, "MIETERHOEHUNG"),
    fixedText(user.tenantId, "NK_ANPASSUNG"),
    fixedText(user.tenantId, "GESELLSCHAFTER"),
    letterSender(user.tenantId),
    placeAndDate(user.tenantId),
  ]);

  // Mieter mit Anrede und Anschrift für Begrüßung und Anschriftfeld
  const renters = await prisma.renter.findMany({
    where: { leaseId: { in: picks.map((p) => p.u.c.lease.id) }, lease: { tenantId: user.tenantId } },
    select: { leaseId: true, person: { select: { id: true, firstName: true, lastName: true, salutation: true } } },
  });
  const addressees = new Map((await letterRecipients(user.tenantId, renters.map((r) => r.person.id))).map((r) => [r.id, r]));

  const rows: string[][] = [];
  const recommendations: { unit: string; lines: string[] }[] = [];
  const letters: Buffer[] = [];
  const annex: string[] = [];
  let plusMonth = 0;
  for (const { u, option, date: from, rent, nk } of picks) {
    const c = u.c;
    const l = c.lease;
    const unit = l.unit.label;
    const names = renterNames(c);
    const plan = u.plan;
    const limitBy = (o: RentPlanOption) => {
      const r = o.raises[0];
      if (!r || c.comp == null) return t("limitCap");
      return Math.abs(r.rent - Math.floor(c.comp.monthly.mid * 100) / 100) < 0.01 ? t("limitIndex") : t("limitCap");
    };
    plusMonth += rent - c.current;
    rows.push([
      unit,
      names,
      `${m(c.current)}\n${sqm(c.current, c.area)}`,
      `${m(rent)}\n${sqm(rent, c.area)}`,
      m(rent - c.current),
      m((rent - c.current) * 12),
      day(from),
      limitBy(option),
    ]);

    const lines: string[] = [];
    const first = plan.best.raises[0];
    const nowFirst = plan.now.raises[0];
    if (plan.best === plan.now) {
      lines.push(t("recNow", { date: day(first.date), rent: m(first.rent), plus: m(first.rent - c.current) }));
      lines.push(t("recNowNoBetter"));
    } else {
      lines.push(t("recWait", { date: day(first.date), rent: m(first.rent), plus: m(first.rent - c.current), nowDate: nowFirst ? day(nowFirst.date) : "–", nowRent: nowFirst ? m(nowFirst.rent) : "–" }));
      lines.push(t("recGain", { years: plan.horizonMonths / 12, gain: m(plan.waitGain), n: plan.best.raises.length, m: plan.now.raises.length }));
    }
    if (option !== plan.best || Math.abs(rent - option.raises[0].rent) >= 0.005) lines.push(t("recChosen", { date: day(from), rent: m(rent) }));
    if (nk != null) lines.push(t("recNk", { old: m(u.nkCurrent), next: m(nk), date: day(from) }));
    const later = option.raises.slice(1);
    if (showPath && later.length) lines.push(t("recPath", { list: later.map((r) => `${month(r.date)} ${m(r.rent)}`).join(", ") }));
    recommendations.push({ unit: `${unit} · ${names}`, lines });

    // Schreiben an die Mieter: Vorlage, Begrüßung nach Anrede, Anschrift wie im Serienbrief
    const persons = renters.filter((r) => r.leaseId === l.id).map((r) => r.person);
    const text = renderRentIncrease(
      tplRent,
      rentIncreaseContext({
        greeting: await tenantGreeting(user.tenantId, persons),
        names,
        unit,
        propertyName: property.name,
        address,
        oldRent: c.current,
        newRent: rent,
        area: c.area,
        effective: from,
        reason: reasonFor(c, locale, currency, rent) ?? "",
        money: m,
      }),
      nk != null ? { tpl: tplNk, ctx: nkContext({ old: u.nkCurrent, next: nk, from, year: u.nkSuggest?.year, money: m }) } : null,
    );
    const { letters: addr } = serialLetters([persons.map((p) => p.id)], addressees);
    const body = [...text.paragraphs.slice(0, -1), `${text.paragraphs.at(-1) ?? ""}\n${sender.name}`].join("\n\n");
    letters.push(await buildLetterPdf(user.tenantId, { recipient: addr[0]?.recipient ?? [names], subject: text.subject, body, ...pd }));
    annex.push(`${unit} · ${names}: ${text.subject}`);
  }

  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(deadlineRaw) ? day(new Date(`${deadlineRaw}T00:00:00Z`)) : "";
  const intro = renderFixedText(tplIntro, {
    "gesellschafter.anrede": await tenantGreeting(user.tenantId, partners.map((p) => p.person)),
    "objekt.name": property.name,
    "objekt.anschrift": address,
    frist_rueckmeldung: deadline,
    anmerkung: note,
    datum: day(now),
  });
  const partnerNames = partners.map((p) => [p.person.firstName, p.person.lastName].filter(Boolean).join(" "));
  const memo = await partnerMemoPdf({
    sender,
    recipient: [t("recipient"), ...partnerNames].slice(0, 4),
    ...pd,
    subject: intro.subject,
    intro: [...intro.paragraphs.slice(0, -1), `${intro.paragraphs.at(-1) ?? ""}\n${sender.name}`],
    facts: [
      ...(avg != null ? [[t("avg"), `${avg.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/m²`] as [string, string]] : []),
      [t("cap"), t("capValue", { pct: property.rentCapPercent })],
    ],
    table: {
      head: [t("unit"), t("tenant"), t("current"), t("proposed"), t("perMonth"), t("perYear"), t("from"), t("limit")],
      rows,
      total: picks.length > 1 ? [t("total"), "", "", "", m(plusMonth), m(plusMonth * 12), "", ""] : undefined,
    },
    recommendations,
    partners: partners.map((p, i) => ({ name: partnerNames[i], share: `${Number(p.share).toLocaleString("de-DE")} %` })),
    annex,
    labels: { overview: t("overview"), recommendations: t("recTitle"), partners: t("partners"), consent: t("consent"), signature: t("signature"), annex: t("annex") },
  });
  const pdf = await mergeLetterPdf(memo, letters);

  const name = `${t("fileName", { date: now.toISOString().slice(0, 10) })}.pdf`;
  const doc = await prisma.document.create({
    data: { tenantId: user.tenantId, propertyId: property.id, category: "SONSTIGES", name, mime: "application/pdf", size: pdf.length, storageKey: await saveFile(pdf, name) },
  });
  await audit(user, "CREATE", "Document", doc.id, name);
  revalidatePath("/", "layout");
  return { ok: true, documentId: doc.id };
}
