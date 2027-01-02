import { getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { actingTenantId } from "@/lib/acting-tenant";
import { roleAllows, WRITE_ROLES } from "@/lib/rbac";
import { loadNameplates, nameplatesPdf } from "@/server/nameplates";

// Briefkasten- und Klingelschilder als Druckbogen: ?propertyId=…, leaseIds und plates (kommagetrennt) grenzen ein.
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  if (!roleAllows(session.user.role, WRITE_ROLES)) return new Response("Forbidden", { status: 403 });
  const q = new URL(req.url).searchParams;
  const list = (k: string) => q.get(k)?.split(",").filter(Boolean) ?? null;
  const lang = q.get("locale");
  const locale = lang === "en" || lang === "pt-BR" ? lang : "de";
  const data = await loadNameplates(await actingTenantId(session.user), q.get("propertyId") ?? "", locale);
  if (!data) return new Response("Not found", { status: 404 });
  const t = await getTranslations({ locale, namespace: "nameplates" });
  const leaseIds = list("leaseIds"), plates = list("plates");
  const pdf = await nameplatesPdf(
    `${t("title")} ${data.name}`,
    data.plates.filter((p) => !plates || plates.includes(p.id)),
    data.leases.filter((l) => !leaseIds || leaseIds.includes(l.id)),
    t("printHint"),
  );
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`${t("title")} ${data.name}.pdf`)}` },
  });
}
