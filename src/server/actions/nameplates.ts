"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireWriter } from "@/lib/rbac";
import { parsePlates, readNameplates } from "@/lib/nameplates";
import type { ActionState } from "@/lib/schemas";

const parse = (v: FormDataEntryValue | null): unknown => {
  try {
    return v ? JSON.parse(String(v)) : null;
  } catch {
    return undefined;
  }
};

/** Schilder eines Objekts speichern: plates = alle Schilder (Maße, Stil), texts = eigener Text je Mietvertrag ("" = Namen aus dem Vertrag). */
export async function saveNameplates(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireWriter();
  const property = await prisma.property.findFirst({ where: { id: String(fd.get("propertyId") ?? ""), tenantId: user.tenantId }, select: { id: true, nameplates: true } });
  if (!property) return { error: "Objekt nicht gefunden" };
  const saved = readNameplates(property.nameplates);
  const rawPlates = parse(fd.get("plates"));
  const plates = rawPlates === null ? saved.plates : parsePlates(rawPlates);
  if (rawPlates !== null && !plates?.length) return { error: "Mindestens ein Schild mit Namen angeben" };
  const rawTexts = parse(fd.get("texts"));
  if (rawTexts === undefined || (rawTexts !== null && (typeof rawTexts !== "object" || Array.isArray(rawTexts)))) return { error: "Texte nicht lesbar" };
  const leases = await prisma.lease.findMany({ where: { tenantId: user.tenantId, unit: { building: { propertyId: property.id } } }, select: { id: true } });
  const known = new Set(leases.map((l) => l.id));
  const texts: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...saved.texts, ...((rawTexts ?? {}) as Record<string, unknown>) })) {
    const s = typeof v === "string" ? v.trim().slice(0, 200) : "";
    if (s && known.has(k)) texts[k] = s;
  }
  await prisma.property.update({ where: { id: property.id }, data: { nameplates: { plates, texts } as unknown as Prisma.InputJsonValue } });
  revalidatePath("/", "layout");
  return { ok: true };
}
