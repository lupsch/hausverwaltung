import { prisma } from "@/lib/prisma";

// Termin ↔ Objekt/Einheit/Mietvertrag: der Vertrag bestimmt die Einheit, die Einheit das Objekt.
// Fehlende Angaben werden ergänzt, widersprüchliche abgelehnt.

export type AppointmentLinks = { propertyId: string | null; unitId: string | null; leaseId: string | null };

export async function resolveAppointmentLinks(
  tenantId: string,
  input: { propertyId?: string | null; unitId?: string | null; leaseId?: string | null },
): Promise<AppointmentLinks | { error: string }> {
  let propertyId = input.propertyId || null;
  let unitId = input.unitId || null;
  const leaseId = input.leaseId || null;
  if (leaseId) {
    const lease = await prisma.lease.findFirst({ where: { id: leaseId, tenantId }, select: { unitId: true } });
    if (!lease) return { error: "Mietvertrag nicht gefunden" };
    if (unitId && unitId !== lease.unitId) return { error: "Mietvertrag gehört zu einer anderen Einheit" };
    unitId = lease.unitId;
  }
  if (unitId) {
    const unit = await prisma.unit.findFirst({ where: { id: unitId, tenantId }, select: { building: { select: { propertyId: true } } } });
    if (!unit) return { error: "Einheit nicht gefunden" };
    if (propertyId && propertyId !== unit.building.propertyId) return { error: "Einheit gehört zu einem anderen Objekt" };
    propertyId = unit.building.propertyId;
  }
  if (propertyId && !(await prisma.property.findFirst({ where: { id: propertyId, tenantId }, select: { id: true } })))
    return { error: "Objekt nicht gefunden" };
  return { propertyId, unitId, leaseId };
}
