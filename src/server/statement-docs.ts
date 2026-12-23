import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { deleteDocumentStorage } from "@/lib/document-file";
import { statementPdfFor } from "@/server/statement-pdf";
import { statementFor } from "@/server/statement-runs";

// Einzelabrechnungen als Dokument am Mietvertrag: beim Festschreiben abgelegt, beim Versand wiederverwendet.

/**
 * Abrechnungen, die das Portal nicht zeigen darf: festgeschrieben, aber noch nicht versendet oder zugegangen.
 * Als Bedingung für Dokumente im Portal und beim Download durch Mieter.
 */
export const NOT_PENDING_STATEMENT: Prisma.DocumentWhereInput = { NOT: { statementLine: { is: { sentAt: null, deliveredAt: null } } } };

/** Je Mietverhältnis der festgeschriebenen Abrechnung ein PDF ablegen, vorhandene bleiben. Ergebnis: Zeilenschlüssel → Dokument. */
export async function ensureStatementDocs(tenantId: string, propertyId: string, year: number, only?: string[]): Promise<Map<string, string>> {
  const { st, run } = await statementFor(tenantId, propertyId, year);
  const out = new Map<string, string>();
  if (!run) return out;
  const lines = new Map(run.lines.map((l) => [l.key, l]));
  for (const u of st.units) {
    const line = lines.get(u.key);
    if (!line || !u.leaseId || u.flatRate || (only && !only.includes(u.key))) continue; // Pauschale: keine Abrechnung (#110)
    if (line.documentId) {
      out.set(u.key, line.documentId);
      continue;
    }
    const single = await statementPdfFor(tenantId, propertyId, year, u.key);
    if (!single) continue;
    const lease = await prisma.lease.findFirst({ where: { id: u.leaseId, tenantId }, select: { id: true } });
    const name = `Abrechnung ${st.period.label.replace("/", "-")} - ${u.label}.pdf`;
    const storageKey = await saveFile(single.pdf, name);
    const doc = await prisma.document.create({
      data: {
        tenantId, propertyId, unitId: u.id, personId: u.renterPersonIds[0] ?? null, leaseId: lease?.id ?? null, // alle Mieter über den Vertrag
        name, category: "ABRECHNUNG", mime: "application/pdf", size: single.pdf.length, storageKey,
      },
      select: { id: true },
    });
    await prisma.statementRunLine.update({ where: { id: line.id }, data: { documentId: doc.id } });
    out.set(u.key, doc.id);
  }
  return out;
}

/** Vor dem Aufheben der Festschreibung: abgelegte PDFs entfernen, die nie versendet wurden. Versendete bleiben als Nachweis. */
export async function dropUnsentStatementDocs(tenantId: string, runId: string) {
  const docs = await prisma.document.findMany({
    where: { tenantId, statementLine: { is: { runId, sentAt: null, deliveredAt: null } }, emailAttachments: { none: {} }, letters: { none: {} }, letterAttachments: { none: {} } },
    select: { id: true, storageKey: true },
  });
  for (const d of docs) {
    await prisma.document.delete({ where: { id: d.id } });
    await deleteDocumentStorage(d.storageKey).catch(() => {});
  }
}
