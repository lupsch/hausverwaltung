"use server";

import { prisma } from "@/lib/prisma";
import { OFFICE_ROLES, requireUser, roleAllows } from "@/lib/rbac";
import { DOCUMENT_LINKS, parseDocumentLink } from "@/lib/document-links";

/** Dokumente eines Vorgangs für die Liste hinter der Büroklammer (ohne die ganze Dokumentseite). */
export async function linkedDocuments(link: string): Promise<{ id: string; name: string; mime: string; createdAt: string }[]> {
  const user = await requireUser();
  if (!roleAllows(user.role, OFFICE_ROLES)) return [];
  const l = parseDocumentLink(link);
  if (!l) return [];
  const docs = await prisma.document.findMany({
    where: { tenantId: user.tenantId, [DOCUMENT_LINKS[l.kind].column]: l.id },
    orderBy: { createdAt: "desc" }, take: 100,
    select: { id: true, name: true, mime: true, createdAt: true },
  });
  return docs.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() }));
}
