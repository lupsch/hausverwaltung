import "server-only";
import { cache } from "react";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";

const names = cache(async (tenantId: string) => {
  const rows = await prisma.costTypeSetting.findMany({ where: { tenantId, name: { not: null } }, select: { type: true, name: true } });
  return new Map(rows.map((r) => [r.type as string, r.name!]));
});

/** Bezeichnung einer Kostenart: eigener Name laut Kontenplan, sonst der übersetzte Standard. */
export async function costTypeLabels(tenantId: string, locale?: string): Promise<(type: string) => string> {
  const [own, t] = await Promise.all([names(tenantId), locale ? getTranslations({ locale, namespace: "costType" }) : getTranslations("costType")]);
  return (type) => own.get(type) ?? t(type);
}
