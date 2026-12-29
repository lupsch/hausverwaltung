import type { NextRequest } from "next/server";
import { auth } from "@/auth";
import { actingTenantId } from "@/lib/acting-tenant";
import { prisma } from "@/lib/prisma";
import { roleAllows, WRITE_ROLES } from "@/lib/rbac";

/** Dokumente als Anhang suchen (Mail- und Briefdialog): Name enthält q, neueste zuerst; ?pdf=1 nur PDFs. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user || !roleAllows(session.user.role, WRITE_ROLES)) return new Response("Unauthorized", { status: 401 });
  const tenantId = await actingTenantId(session.user);
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const pdf = req.nextUrl.searchParams.get("pdf") === "1";
  if (q.length < 2) return Response.json([]);
  const docs = await prisma.document.findMany({
    where: { tenantId, name: { contains: q, mode: "insensitive" }, ...(pdf ? { mime: "application/pdf" } : {}) },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, name: true, createdAt: true, property: { select: { name: true } } },
  });
  return Response.json(docs.map((d) => ({ id: d.id, name: d.name, hint: [d.property?.name, d.createdAt.toISOString().slice(0, 10)].filter(Boolean).join(" · ") })));
}
