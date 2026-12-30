import { yearParam } from "@/lib/period-param";
import { costTypeLabels } from "@/server/cost-type-label";
import { getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { actingTenantId } from "@/lib/acting-tenant";
import { roleAllows } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { toCsv, csvResponse } from "@/lib/csv";
import { loadEa } from "@/server/ea";

// Einnahmen-Ausgaben-Journal (#202) als CSV: Datum; Art; Konto; Text; Einnahme; Ausgabe.
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  if (!roleAllows(session.user.role, ["VERWALTER", "BUCHHALTUNG"])) return new Response("Forbidden", { status: 403 });

  const q = new URL(req.url).searchParams;
  const tenantId = await actingTenantId(session.user);
  const year = yearParam(q.get("year"), new Date().getFullYear());
  const property = await prisma.property.findFirst({ where: { id: q.get("propertyId") ?? "", tenantId }, select: { id: true, name: true } });
  if (!property) return new Response("Not found", { status: 404 });

  const t = await getTranslations({ locale: "de" });
  const costLabel = await costTypeLabels(tenantId, "de");
  const ea = await loadEa(tenantId, property.id, year, { type: costLabel, income: (k) => t(`ea.kind.${k}`) });
  const decimal = (n: number) => n.toFixed(2).replace(".", ",");
  const rows = ea.rows.map((r) => [
    r.date.toISOString().slice(0, 10),
    r.kind === "IN" ? t("ea.in") : t("ea.out"),
    r.groupLabel,
    r.text,
    r.kind === "IN" ? decimal(r.amount) : "",
    r.kind === "OUT" ? decimal(r.amount) : "",
  ]);
  return csvResponse(`ea-${year}.csv`, toCsv(["Datum", "Art", "Konto", "Text", "Einnahme", "Ausgabe"], rows));
}
