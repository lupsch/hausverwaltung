import "server-only";
import { prisma } from "@/lib/prisma";
import { DEFAULT_FIXED_TEXTS, type FixedText, type FixedTextCategory } from "@/lib/fixed-texts";

/** Fester Text des Mandanten: erste eigene Vorlage der Kategorie (nach Name), sonst der Standardtext. */
export async function fixedText(tenantId: string, category: FixedTextCategory): Promise<FixedText> {
  const tpl = await prisma.template.findFirst({
    where: { tenantId, category },
    orderBy: { name: "asc" },
    select: { subject: true, body: true },
  });
  const def = DEFAULT_FIXED_TEXTS[category];
  return tpl ? { subject: tpl.subject?.trim() || def.subject, body: tpl.body } : def;
}

/**
 * Vorschlag für die neue NK-Vorauszahlung aus der letzten festgeschriebenen Abrechnung des Vertrags:
 * umgelegte Kosten je aktivem Monat, auf volle Euro aufgerundet (wie im Abrechnungstext).
 */
export async function nkSuggestion(tenantId: string, leaseIds: string[]) {
  const lines = await prisma.statementRunLine.findMany({
    where: { leaseId: { in: leaseIds }, flatRate: false, run: { tenantId, active: true } },
    select: { leaseId: true, allocated: true, run: { select: { year: true } }, lease: { select: { startDate: true, endDate: true } } },
    orderBy: { run: { year: "desc" } },
  });
  const out = new Map<string, { year: number; amount: number }>();
  for (const l of lines) {
    if (!l.leaseId || out.has(l.leaseId) || !l.lease) continue;
    const y = l.run.year;
    const from = l.lease.startDate.getUTCFullYear() === y ? l.lease.startDate.getUTCMonth() : 0;
    const to = l.lease.endDate && l.lease.endDate.getUTCFullYear() === y ? l.lease.endDate.getUTCMonth() : 11;
    const months = Math.max(to - from + 1, 1);
    out.set(l.leaseId, { year: y, amount: Math.ceil(Number(l.allocated) / months - 1e-9) });
  }
  return out;
}
