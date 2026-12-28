import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { NOT_PENDING_STATEMENT } from "@/server/statement-docs";

/**
 * Dokumente, die eine Portal-Person sehen darf (Liste und Download teilen diese Regel):
 * ihr ausdrücklich zugeordnete, Abrechnungen der eigenen Mietverträge (auch für Mitmieter, #198)
 * und, falls freigegeben, der Energieausweis des Hauses bzw. der eigenen Wohnung (#339).
 * Andere Objekt-/Wohnungsdokumente bleiben intern (Datenschutz).
 */
export async function portalDocumentWhere(tenantId: string, personId: string): Promise<Prisma.DocumentWhereInput> {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { portalEnergyCert: true } });
  const renter = { leases: { some: { renters: { some: { personId } } } } };
  return {
    tenantId,
    OR: [
      { personId },
      { category: "ABRECHNUNG", lease: { renters: { some: { personId } } } },
      ...(t?.portalEnergyCert
        ? ([
            { category: "ENERGIEAUSWEIS", unitId: null, property: { buildings: { some: { units: { some: renter } } } } },
            { category: "ENERGIEAUSWEIS", unit: renter },
          ] satisfies Prisma.DocumentWhereInput[])
        : []),
    ],
    ...NOT_PENDING_STATEMENT,
  };
}
