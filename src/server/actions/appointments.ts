"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { placeBuilding } from "@/lib/building-scope";
import { requireWriter } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { appointmentSchema, END_BEFORE_BEGIN, type ActionState } from "@/lib/schemas";
import { resolveAppointmentLinks } from "@/lib/appointment-links";

/** Prüft Objekt/Einheit/Vertrag, Teilnehmer und Unterlagen auf Mandantenzugehörigkeit (#74). */
async function resolveLinks(tenantId: string, fd: FormData, place: { propertyId?: string; buildingId?: string; unitId?: string; leaseId?: string }) {
  // im Dialog gilt die genaueste Angabe: Vertrag vor Einheit vor Objekt
  const where = await resolveAppointmentLinks(
    tenantId,
    place.leaseId ? { leaseId: place.leaseId } : place.unitId ? { unitId: place.unitId } : { propertyId: place.propertyId },
  );
  if ("error" in where) return where;
  const building = await placeBuilding(tenantId, { ...where, buildingId: place.buildingId });
  if ("error" in building) return building;
  const ids = (name: string) => [...new Set(fd.getAll(name).map(String).filter(Boolean))];
  const [persons, documents] = await Promise.all([
    prisma.person.findMany({ where: { id: { in: ids("personIds") }, tenantId }, select: { id: true } }),
    prisma.document.findMany({ where: { id: { in: ids("documentIds") }, tenantId }, select: { id: true } }),
  ]);
  return { where: { ...where, ...building }, persons: { set: persons }, documents: { set: documents } };
}

export async function createAppointment(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireWriter();
  const r = appointmentSchema.safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: r.error.issues[0]?.message ?? "Ungültige Eingabe" };
  if (r.data.end && r.data.end < r.data.start) return { error: END_BEFORE_BEGIN };
  const links = await resolveLinks(user.tenantId, fd, r.data);
  if ("error" in links) return { error: links.error };

  const appt = await prisma.appointment.create({
    data: {
      ...r.data, ...links.where, tenantId: user.tenantId,
      persons: { connect: links.persons.set }, documents: { connect: links.documents.set },
    },
  });
  await audit(user, "CREATE", "Appointment", appt.id, r.data.title);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateAppointment(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireWriter();
  const id = String(fd.get("id") ?? "");
  const r = appointmentSchema.safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: r.error.issues[0]?.message ?? "Ungültige Eingabe" };
  if (r.data.end && r.data.end < r.data.start) return { error: END_BEFORE_BEGIN };
  const appt = await prisma.appointment.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true } });
  if (!appt) return { error: "Termin nicht gefunden" };
  const links = await resolveLinks(user.tenantId, fd, r.data);
  if ("error" in links) return { error: links.error };
  await prisma.appointment.update({
    where: { id: appt.id },
    data: {
      ...r.data, end: r.data.end ?? null, location: r.data.location ?? null, note: r.data.note ?? null,
      ...links.where, persons: links.persons, documents: links.documents,
    },
  });
  await audit(user, "UPDATE", "Appointment", id, r.data.title);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteAppointment(fd: FormData): Promise<void> {
  const user = await requireWriter();
  const id = String(fd.get("id") ?? "");
  const res = await prisma.appointment.deleteMany({ where: { id, tenantId: user.tenantId } });
  if (res.count > 0) await audit(user, "DELETE", "Appointment", id);
  revalidatePath("/", "layout");
}
