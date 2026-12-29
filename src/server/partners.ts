import "server-only";
import { prisma } from "@/lib/prisma";

/** Gesellschafter, die an einem Tag beteiligt sind (ohne Ende oder Ende ab heute). */
export async function activePartners(tenantId: string, propertyId: string, now = new Date()) {
  return prisma.propertyPartner.findMany({
    where: { tenantId, propertyId, AND: [{ OR: [{ validFrom: null }, { validFrom: { lte: now } }] }, { OR: [{ validTo: null }, { validTo: { gte: now } }] }] },
    select: { share: true, person: { select: { id: true, firstName: true, lastName: true, salutation: true, email: true } } },
    orderBy: { share: "desc" },
  });
}
