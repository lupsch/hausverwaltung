import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/rbac";
import { money } from "@/lib/format";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { Button } from "@/components/ui/button";
import { RentIncreasePanel } from "@/components/rent-increase-panel";

/** Mieterhöhung eines Vertrags: Prüfung, Verlangen, Fristen und Status an einer Stelle (aus der Liste Mieterhöhung). */
export default async function RentIncreaseLeasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const t = await getTranslations();
  const locale = await getLocale();
  const currency = await getTenantCurrency(user.tenantId);
  const lease = await prisma.lease.findFirst({
    where: { id, tenantId: user.tenantId },
    select: {
      id: true, rentCold: true,
      unit: { select: { label: true, area: true, building: { select: { property: { select: { name: true } } } } } },
      renters: { select: { person: { select: { firstName: true, lastName: true } } } },
    },
  });
  if (!lease) notFound();
  const names = lease.renters.map((r) => [r.person.firstName, r.person.lastName].filter(Boolean).join(" ")).join(", ");
  const area = Number(lease.unit.area);
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Button variant="ghost" size="sm" render={<Link href="/rent-increases" />}>
          <ArrowLeft className="size-4" />
          {t("rentIndex.title")}
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">
          {lease.unit.building.property.name} · {lease.unit.label}
        </h1>
        <p className="text-sm text-muted-foreground">
          {names} · {t("rentIndex.current")} {money(Number(lease.rentCold), locale, currency)}
          {area > 0 && ` · ${money(Number(lease.rentCold) / area, locale, currency)}/m²`}
          {" · "}
          <Link href={`/leases/${lease.id}`} className="hover:underline">{t("rentIndex.lease")}</Link>
        </p>
      </div>
      <RentIncreasePanel tenantId={user.tenantId} leaseId={lease.id} />
    </div>
  );
}
