import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser, roleAllows, WRITE_ROLES } from "@/lib/rbac";
import { getDateLocale } from "@/lib/date-locale";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { Button } from "@/components/ui/button";
import { PropertyNav } from "@/components/property-nav";
import { PropertyFile } from "@/components/unit-file";

/** Hausakte eines Objekts als Reiter. */
export default async function PropertyFilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const t = await getTranslations();
  const locale = await getLocale();
  const property = await prisma.property.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, name: true } });
  if (!property) notFound();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Button variant="ghost" size="sm" render={<Link href="/properties" />}>
          <ArrowLeft className="size-4" />
          {t("properties.title")}
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">{property.name}</h1>
      </div>
      <PropertyNav propertyId={id} active="file" />
      <PropertyFile
        propertyId={id}
        tenantId={user.tenantId}
        canWrite={roleAllows(user.role, WRITE_ROLES)}
        fmt={{ locale, currency: await getTenantCurrency(user.tenantId), df: await getDateLocale(locale) }}
      />
    </div>
  );
}
