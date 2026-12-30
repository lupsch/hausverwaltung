"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { countStepsAfterEnd, dropStepsAfterEnd, endBeforeStart, END_BEFORE_START } from "@/lib/lease-end";
import { leaseConfirm } from "@/server/lease-confirm";
import { requireWriter } from "@/lib/rbac";
import { saveFile } from "@/lib/storage";
import { getDateLocale } from "@/lib/date-locale";
import type { ActionState } from "@/lib/schemas";
import {
  checklistRows,
  checklistTemplates,
  rowsForChange,
  parseChecklistRows,
  parseTemplates,
  PRESETS,
  PHASES,
  type Phase,
  dueFor,
  noticeEnd,
  parseKeys,
  parseMeterValues,
  parseRooms,
  prefillFrom,
  type ProtocolKey,
  type ProtocolMeter,
  type ProtocolRoom,
} from "@/lib/tenant-change";
import { BRAKE_EXEMPTIONS } from "@/lib/new-letting";
import { signatureJpeg } from "@/server/wohnungsgeber";
import { renderProtocol } from "@/server/handover-render";
import { queueOcr } from "@/lib/ocr";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "@/lib/upload-limit";

const str = (v: FormDataEntryValue | null) => String(v ?? "").trim();
const day = (v: FormDataEntryValue | null) => {
  const s = str(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return isNaN(+d) ? null : d;
};
const revalidate = () => revalidatePath("/", "layout");

/** Messgeräte der Einheit, die am Tag eingebaut sind. */
const metersAt = (tenantId: string, unitId: string, at: Date) =>
  prisma.meter.findMany({
    where: {
      tenantId,
      unitId,
      AND: [
        { OR: [{ installedAt: null }, { installedAt: { lte: at } }] },
        { OR: [{ removedAt: null }, { removedAt: { gte: at } }] },
      ],
    },
    orderBy: [{ type: "asc" }, { serialNo: "asc" }],
  });

/** Hat ein Mieter des Vertrags ein aktives Lastschriftmandat? Sonst gibt es beim Auszug keins zu beenden. */
async function leaseHasMandate(tenantId: string, leaseId: string | null): Promise<boolean> {
  if (!leaseId) return false;
  const n = await prisma.sepaMandate.count({
    where: { tenantId, active: true, person: { renters: { some: { leaseId } } } },
  });
  return n > 0;
}

/** Mieterwechsel starten: Kündigungstermin berechnen, Checkliste als Aufgaben anlegen, optional Vertragsende setzen. */
export async function startTenantChange(
  _p: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const user = await requireWriter();
  const t = await getTranslations("tenantChange");
  const lease = await prisma.lease.findFirst({
    where: { id: str(fd.get("leaseId")), tenantId: user.tenantId },
    include: { unit: { include: { building: { select: { property: { select: { changeChecklist: true } } } } } } },
  });
  if (!lease) return { error: "Mietvertrag nicht gefunden" };
  const template = str(fd.get("template")) || null;
  const rows = rowsForChange(
    checklistRows(lease.unit.building.property.changeChecklist, (k) => t(`item.${k}`), template),
    await leaseHasMandate(user.tenantId, lease.id),
  );
  const received = str(fd.get("noticeReceived"))
    ? day(fd.get("noticeReceived"))
    : null;
  if (str(fd.get("noticeReceived")) && !received)
    return { error: "Ungültiges Datum" };
  const end =
    day(fd.get("noticeEnd")) ??
    (received ? noticeEnd(received, lease.noticePeriodM ?? undefined) : lease.endDate);
  const moveOut = day(fd.get("moveOut")) ?? end;
  if (!moveOut)
    return { error: "Bitte Kündigungseingang oder Auszugstermin angeben" };
  if (fd.get("setEnd") === "1" && end) {
    const leaseEnd = lease.endDate ?? end; // ein vorhandenes Vertragsende bleibt
    if (endBeforeStart(lease.startDate, leaseEnd)) return { error: END_BEFORE_START };
    const confirm = await leaseConfirm(user.tenantId, fd, { steps: await countStepsAfterEnd(user.tenantId, lease.id, leaseEnd) });
    if (confirm) return { confirm };
  }
  const dates = { received, moveOut, moveIn: null };
  const change = await prisma.$transaction(async (tx) => {
    const c = await tx.tenantChange.create({
      data: {
        tenantId: user.tenantId,
        unitId: lease.unitId,
        oldLeaseId: lease.id,
        noticeReceived: received,
        noticeEnd: end,
        moveOut,
        note: str(fd.get("note")) || null,
        checklistTemplate: template,
      },
    });
    // Vorlage des Objekts; createdAt je Zeile um 1 ms versetzt = feste Reihenfolge
    const base = Date.now();
    await tx.task.createMany({
      data: rows.map((i, n) => ({
        tenantId: user.tenantId,
        changeId: c.id,
        phase: i.phase,
        itemKey: i.key,
        title: `${i.title} (${lease.unit.label})`,
        dueDate: dueFor(i, dates),
        createdAt: new Date(base + n),
      })),
    });
    if (fd.get("setEnd") === "1" && end && !lease.endDate)
      await tx.lease.update({
        where: { id: lease.id },
        data: { endDate: end },
      });
    return c;
  });
  if (fd.get("setEnd") === "1" && end) await dropStepsAfterEnd(user.tenantId, lease.id);
  revalidate();
  redirect(`/${await getLocale()}/tenant-changes/${change.id}`);
}

/** Termine, Nachmieter-Vertrag und Notiz ändern; Fälligkeiten offener Punkte folgen den Terminen. */
export async function updateTenantChange(
  _p: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const user = await requireWriter();
  const c = await prisma.tenantChange.findFirst({
    where: { id: str(fd.get("id")), tenantId: user.tenantId },
    include: { tasks: true, unit: { select: { building: { select: { property: { select: { changeChecklist: true } } } } } } },
  });
  if (!c) return { error: "Nicht gefunden" };
  const tc = await getTranslations("tenantChange");
  const rows = checklistRows(c.unit.building.property.changeChecklist, (k) => tc(`item.${k}`), c.checklistTemplate);
  const opt = (k: string) => (str(fd.get(k)) ? day(fd.get(k)) : null);
  const newLeaseId = str(fd.get("newLeaseId")) || null;
  if (
    newLeaseId &&
    !(await prisma.lease.findFirst({
      where: { id: newLeaseId, tenantId: user.tenantId, unitId: c.unitId },
    }))
  )
    return { error: "Der neue Vertrag gehört nicht zu dieser Einheit" };
  const data = {
    noticeReceived: opt("noticeReceived"),
    noticeEnd: opt("noticeEnd"),
    moveOut: opt("moveOut"),
    moveIn: opt("moveIn"),
    newLeaseId,
    note: str(fd.get("note")) || null,
  };
  const dates = {
    received: data.noticeReceived,
    moveOut: data.moveOut,
    moveIn: data.moveIn,
  };
  await prisma.$transaction([
    prisma.tenantChange.update({ where: { id: c.id }, data }),
    ...c.tasks
      .filter((tk) => !tk.done && tk.itemKey)
      .flatMap((tk) => {
        const item = rows.find((i) => i.key === tk.itemKey);
        return item
          ? [
              prisma.task.update({
                where: { id: tk.id },
                data: { dueDate: dueFor(item, dates) },
              }),
            ]
          : [];
      }),
  ]);
  revalidate();
  return { ok: true };
}

export async function toggleChangeTask(fd: FormData): Promise<void> {
  const user = await requireWriter();
  await prisma.task.updateMany({
    where: {
      id: str(fd.get("id")),
      tenantId: user.tenantId,
      changeId: { not: null },
    },
    data: { done: fd.get("done") === "1" },
  });
  revalidate();
}

/**
 * Checklisten-Vorlage eines Objekts speichern (id = gewählte Vorlage). asNew=1: als neue Vorlage, remove=1: eigene
 * Vorlage löschen. apply=1: auch laufende Mieterwechsel mit dieser Vorlage anpassen – offene Punkte der Vorlage
 * bekommen Text, Phase und Fälligkeit neu, fehlende kommen dazu, gestrichene offene entfallen. Erledigte und eigene
 * Punkte bleiben.
 */
export async function saveChecklistTemplate(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireWriter();
  const t = await getTranslations("tenantChange");
  const property = await prisma.property.findFirst({ where: { id: str(fd.get("propertyId")), tenantId: user.tenantId }, select: { id: true, changeChecklist: true } });
  if (!property) return { error: "Objekt nicht gefunden" };
  const own = parseTemplates(property.changeChecklist) ?? [];
  let id = str(fd.get("templateId")) || "standard";
  const isPreset = PRESETS.some((p) => p.id === id);
  const save = async (list: typeof own) =>
    prisma.property.update({ where: { id: property.id }, data: { changeChecklist: { templates: list } as Prisma.InputJsonValue } });
  if (fd.get("remove") === "1") {
    if (isPreset) return { error: "Mitgelieferte Vorlagen lassen sich nicht löschen" };
    await save(own.filter((x) => x.id !== id));
    revalidate();
    return { ok: true };
  }
  const all = parseChecklistRows(str(fd.get("rows")));
  if (!all) return { error: "Bitte jede Zeile mit Text ausfüllen" };
  const name = str(fd.get("name")).slice(0, 100);
  if (!name) return { error: "Bitte einen Namen angeben" };
  const asNew = fd.get("asNew") === "1";
  if (asNew) {
    const known = checklistTemplates(property.changeChecklist, (k) => t(`item.${k}`), (x) => t(`tplName.${x}`));
    if (known.some((x) => x.name.toLowerCase() === name.toLowerCase())) return { error: "Eine Vorlage mit diesem Namen gibt es schon" };
    id = `t${Date.now().toString(36)}`;
    await save([...own, { id, name, rows: all }]);
  } else {
    const entry = { id, name, rows: all };
    await save(own.some((x) => x.id === id) ? own.map((x) => (x.id === id ? entry : x)) : [...own, entry]);
  }
  let changed = 0;
  if (fd.get("apply") === "1" && !asNew) {
    const changes = await prisma.tenantChange.findMany({
      where: {
        tenantId: user.tenantId,
        closedAt: null,
        unit: { building: { propertyId: property.id } },
        ...(id === "standard" ? { OR: [{ checklistTemplate: null }, { checklistTemplate: id }] } : { checklistTemplate: id }),
      },
      include: { tasks: true, unit: { select: { label: true } } },
    });
    for (const c of changes) {
      const rows = rowsForChange(all, await leaseHasMandate(user.tenantId, c.oldLeaseId));
      const dates = { received: c.noticeReceived, moveOut: c.moveOut, moveIn: c.moveIn };
      const base = c.createdAt.getTime();
      const ops: Prisma.PrismaPromise<unknown>[] = [];
      for (const tk of c.tasks) {
        if (!tk.itemKey || tk.done) continue;
        if (!rows.some((r) => r.key === tk.itemKey)) ops.push(prisma.task.delete({ where: { id: tk.id } }));
      }
      rows.forEach((r, n) => {
        const tk = c.tasks.find((x) => x.itemKey === r.key);
        const createdAt = new Date(base + n);
        const data = { phase: r.phase, title: `${r.title} (${c.unit.label})`, dueDate: dueFor(r, dates), createdAt };
        if (!tk) ops.push(prisma.task.create({ data: { tenantId: user.tenantId, changeId: c.id, itemKey: r.key, ...data } }));
        else ops.push(prisma.task.update({ where: { id: tk.id }, data: tk.done ? { createdAt } : data }));
      });
      await prisma.$transaction(ops);
      changed++;
    }
  }
  revalidate();
  // ok + error = Zusammenfassung im Toast (wie Import)
  return { ok: true, error: changed ? `${changed} laufende Mieterwechsel angepasst` : undefined };
}

/** Eigener Punkt in der Checkliste eines Mieterwechsels */
export async function addChangeTask(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireWriter();
  const c = await prisma.tenantChange.findFirst({ where: { id: str(fd.get("changeId")), tenantId: user.tenantId }, select: { id: true } });
  const phase = str(fd.get("phase"));
  const title = str(fd.get("title"));
  if (!c || !PHASES.includes(phase as Phase)) return { error: "Nicht gefunden" };
  if (!title) return { error: "Bitte einen Text angeben" };
  await prisma.task.create({ data: { tenantId: user.tenantId, changeId: c.id, phase, title, dueDate: day(fd.get("dueDate")) } });
  revalidate();
  return { ok: true };
}

/** Punkt ändern: geänderter Text macht ihn zum eigenen Punkt (Fälligkeit folgt dann nicht mehr den Terminen) */
export async function updateChangeTask(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireWriter();
  const task = await prisma.task.findFirst({ where: { id: str(fd.get("id")), tenantId: user.tenantId, changeId: { not: null } } });
  if (!task) return { error: "Nicht gefunden" };
  const title = str(fd.get("title"));
  if (!title) return { error: "Bitte einen Text angeben" };
  const dueDate = day(fd.get("dueDate"));
  const own = title !== str(fd.get("origTitle")) || +(dueDate ?? 0) !== +(task.dueDate ?? 0);
  await prisma.task.update({ where: { id: task.id }, data: { title, dueDate, ...(own ? { itemKey: null } : {}) } });
  revalidate();
  return { ok: true };
}

export async function deleteChangeTask(fd: FormData): Promise<void> {
  const user = await requireWriter();
  await prisma.task.deleteMany({ where: { id: str(fd.get("id")), tenantId: user.tenantId, changeId: { not: null } } });
  revalidate();
}

export async function closeTenantChange(fd: FormData): Promise<void> {
  const user = await requireWriter();
  await prisma.tenantChange.updateMany({
    where: { id: str(fd.get("id")), tenantId: user.tenantId },
    data: { closedAt: fd.get("reopen") === "1" ? null : new Date() },
  });
  revalidate();
}

/** Vorgang löschen; Checklisten-Aufgaben gehen mit, Protokolle bleiben am Vertrag. */
export async function deleteTenantChange(fd: FormData): Promise<void> {
  const user = await requireWriter();
  await prisma.tenantChange.deleteMany({
    where: { id: str(fd.get("id")), tenantId: user.tenantId },
  });
  revalidate();
}

/** Protokoll anlegen: Auszug am alten, Einzug am neuen Vertrag; Einzug aus dem letzten Auszug vorbelegt. */
export async function createProtocol(fd: FormData): Promise<void> {
  const user = await requireWriter();
  const kind = str(fd.get("kind")) === "EINZUG" ? "EINZUG" : "AUSZUG";
  const c = await prisma.tenantChange.findFirst({
    where: { id: str(fd.get("changeId")), tenantId: user.tenantId },
    include: {
      protocols: {
        where: { kind: "AUSZUG" },
        orderBy: { date: "desc" },
        take: 1,
      },
    },
  });
  const leaseId = kind === "AUSZUG" ? c?.oldLeaseId : c?.newLeaseId;
  if (!c || !leaseId) return;
  const date =
    (kind === "AUSZUG" ? c.moveOut : c.moveIn) ??
    new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const last = c.protocols[0];
  const pre =
    kind === "EINZUG" && last
      ? prefillFrom(last.rooms as ProtocolRoom[], last.keys as ProtocolKey[])
      : null;
  const p = await prisma.handoverProtocol.create({
    data: {
      tenantId: user.tenantId,
      changeId: c.id,
      leaseId,
      kind,
      date,
      rooms: (pre?.rooms ?? []) as Prisma.InputJsonValue,
      keys: (pre?.keys ?? []) as Prisma.InputJsonValue,
    },
  });
  revalidate();
  redirect(`/${await getLocale()}/tenant-changes/protocol/${p.id}`);
}

/**
 * Protokoll speichern. Zählerstände werden als Ablesung „Mieterwechsel“ am Übergabetag gespeichert
 * (vorhandene Ablesung am selben Tag wird aktualisiert), Fotos als Dokumente am Vertrag.
 * Mit finalize=1: PDF erzeugen, in den Dokumenten des Vertrags ablegen, Checklistenpunkt erledigen.
 */
export async function saveProtocol(
  _p: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const user = await requireWriter();
  const p = await prisma.handoverProtocol.findFirst({
    where: { id: str(fd.get("id")), tenantId: user.tenantId },
    include: {
      lease: {
        include: {
          renters: { include: { person: true } },
          unit: {
            include: {
              building: {
                include: {
                  property: { include: { tenant: { select: { name: true } } } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!p) return { error: "Nicht gefunden" };
  if (p.finalizedAt) return { error: "Das Protokoll ist abgeschlossen" };
  const date = day(fd.get("date"));
  if (!date) return { error: "Datum fehlt" };
  const unit = p.lease.unit;
  const property = unit.building.property;
  const meters = await metersAt(user.tenantId, unit.id, date);
  const values = parseMeterValues(
    [...fd.entries()],
    meters.map((m) => m.id),
  );
  if ("error" in values) return { error: values.error };
  const rooms = parseRooms(str(fd.get("rooms")) || "[]");
  const keys = parseKeys(str(fd.get("keys")) || "[]");
  const prev = new Map(
    ((p.meters as ProtocolMeter[]) ?? []).map((m) => [m.meterId, m]),
  );
  const note =
    p.kind === "AUSZUG"
      ? "Übergabeprotokoll Auszug"
      : "Übergabeprotokoll Einzug";

  // Zählerstände als Ablesung
  const meterOut: ProtocolMeter[] = [];
  for (const m of meters) {
    const v = values.find((x) => x.meterId === m.id);
    const old = prev.get(m.id);
    let readingId = old?.readingId ?? null;
    if (v) {
      const own = readingId
        ? await prisma.meterReading.findFirst({
            where: { id: readingId, tenantId: user.tenantId },
          })
        : null;
      // Fremde Ablesung am selben Tag (z. B. Jahresablesung) nicht überschreiben: gleicher Stand → verknüpfen
      const other = own
        ? null
        : await prisma.meterReading.findFirst({
            where: { meterId: m.id, tenantId: user.tenantId, date },
          });
      if (other && Number(other.value) !== v.value)
        return {
          error: `Zähler ${m.serialNo}: Am ${date.toISOString().slice(0, 10)} gibt es schon eine Ablesung mit Stand ${String(Number(other.value)).replace(".", ",")}`,
        };
      if (own)
        await prisma.meterReading.update({
          where: { id: own.id },
          data: { value: v.value, date },
        });
      readingId =
        own?.id ??
        other?.id ??
        (
          await prisma.meterReading.create({
            data: {
              tenantId: user.tenantId,
              meterId: m.id,
              date,
              value: v.value,
              reason: "MIETERWECHSEL",
              note,
            },
          })
        ).id;
    }
    // Foto des Zählers
    let photoId = old?.photoId ?? null;
    const photo = fd.get(`meterPhoto.${m.id}`);
    if (photo instanceof File && photo.size > 0) {
      if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(photo.type) || photo.size > 15_000_000)
        return { error: "Zählerfoto: nur Bilder bis 15 MB" };
      const buf = Buffer.from(await photo.arrayBuffer());
      const doc = await prisma.document.create({
        data: {
          tenantId: user.tenantId,
          propertyId: property.id,
          unitId: unit.id,
          leaseId: p.leaseId,
          category: "PROTOKOLL",
          name: `Zählerfoto ${m.serialNo} ${date.toISOString().slice(0, 10)}${photo.name.match(/\.\w+$/)?.[0] ?? ".jpg"}`,
          mime: photo.type,
          size: photo.size,
          storageKey: await saveFile(buf, photo.name),
        },
      });
      photoId = doc.id;
    }
    if (v || readingId || photoId)
      meterOut.push({
        meterId: m.id,
        value: v?.value ?? null,
        readingId: v ? readingId : null,
        photoId,
      });
  }

  const signTenant = str(fd.get("signTenant")) || p.signTenant;
  const signLandlord = str(fd.get("signLandlord")) || p.signLandlord;
  const data = {
    date,
    participants: str(fd.get("participants")) || null,
    newAddress: str(fd.get("newAddress")) || null,
    measures: str(fd.get("measures")) || null,
    rooms: rooms as Prisma.InputJsonValue,
    keys: keys as Prisma.InputJsonValue,
    meters: meterOut as Prisma.InputJsonValue,
    signTenant: signatureJpeg(signTenant ?? undefined) ? signTenant : null,
    signLandlord: signatureJpeg(signLandlord ?? undefined)
      ? signLandlord
      : null,
  };
  await prisma.handoverProtocol.update({ where: { id: p.id }, data });

  const finalize = fd.get("finalize") === "1";
  const scan = fd.get("signedScan");
  const signed = scan instanceof File && scan.size > 0 ? scan : null;
  if (signed && signed.size > MAX_UPLOAD_BYTES)
    return { error: `Datei zu groß (max. ${MAX_UPLOAD_MB} MB)` };
  if (signed && !/^(application\/pdf|image\/(jpeg|png|webp|heic|heif))$/.test(signed.type))
    return { error: "Nur PDF oder Bild" };
  if (fd.get("print") === "1")
    return { ok: true, href: `/api/protocols/${p.id}/pdf` };

  if (finalize || signed) {
    const base = `${p.kind === "AUSZUG" ? "Übergabeprotokoll Auszug" : "Übergabeprotokoll Einzug"} ${property.name} ${unit.label} ${date.toISOString().slice(0, 10)}`;
    let file: { buf: Buffer; name: string; mime: string };
    if (signed) {
      // unterschriebener Scan ersetzt das erzeugte PDF
      file = {
        buf: Buffer.from(await signed.arrayBuffer()),
        name: `${base} unterschrieben${signed.name.match(/\.\w+$/)?.[0] ?? ".pdf"}`,
        mime: signed.type,
      };
    } else {
      const locale = await getLocale();
      const r = await renderProtocol(user.tenantId, p.id, {
        blank: false,
        locale,
        dateLocale: await getDateLocale(locale),
      });
      if (!r) return { error: "Nicht gefunden" };
      file = { buf: r.pdf, name: `${base}.pdf`, mime: "application/pdf" };
    }
    const doc = await prisma.document.create({
      data: {
        tenantId: user.tenantId,
        propertyId: property.id,
        unitId: unit.id,
        leaseId: p.leaseId,
        personId: p.lease.renters[0]?.personId ?? null,
        category: "PROTOKOLL",
        name: file.name,
        mime: file.mime,
        size: file.buf.length,
        storageKey: await saveFile(file.buf, signed?.name ?? "uebergabeprotokoll.pdf"),
      },
    });
    if (signed) queueOcr(user.tenantId, doc.id);
    await prisma.handoverProtocol.update({
      where: { id: p.id },
      data: {
        documentId: doc.id,
        finalizedAt: new Date(),
        signTenant: null,
        signLandlord: null,
      },
    });
    if (p.changeId) {
      const keysDone = [
        p.kind === "AUSZUG" ? "protocolOut" : "protocolIn",
        ...(p.kind === "AUSZUG" && data.newAddress ? ["newAddress"] : []),
      ];
      await prisma.task.updateMany({
        where: { changeId: p.changeId, itemKey: { in: keysDone } },
        data: { done: true },
      });
    }
  }
  revalidate();
  return { ok: true };
}

/**
 * Mangel aus dem Protokoll als Ticket an der Einheit anlegen. Raum, Bauteil und Notiz kommen aus dem
 * Formular (auch ungespeichert); ist der Punkt schon gespeichert, wird das Ticket dort vermerkt.
 */
export async function defectToTicket(
  id: string,
  room: string,
  part: string,
  note: string,
): Promise<{ ticketId?: string; error?: string }> {
  const user = await requireWriter();
  const p = await prisma.handoverProtocol.findFirst({
    where: { id, tenantId: user.tenantId },
    include: { lease: { include: { unit: { include: { building: true } } } } },
  });
  if (!p || !room.trim() || !part.trim()) return { error: "Nicht gefunden" };
  const ticket = await prisma.ticket.create({
    data: {
      tenantId: user.tenantId,
      propertyId: p.lease.unit.building.propertyId,
      unitId: p.lease.unitId,
      title: `Mangel ${p.lease.unit.label}, ${room.trim().slice(0, 80)}: ${part.trim().slice(0, 80)}`,
      description: [
        note.trim().slice(0, 500),
        `Aus dem Übergabeprotokoll (${p.kind === "AUSZUG" ? "Auszug" : "Einzug"}) vom ${p.date.toISOString().slice(0, 10)}.`,
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  });
  const rooms = p.rooms as ProtocolRoom[];
  const item = rooms
    .find((r) => r.name === room)
    ?.items.find((i) => i.part === part);
  if (item && !item.ticketId) {
    item.ticketId = ticket.id;
    await prisma.handoverProtocol.update({
      where: { id: p.id },
      data: { rooms: rooms as Prisma.InputJsonValue },
    });
  }
  revalidate();
  return { ticketId: ticket.id };
}

/** Protokoll löschen (das erzeugte PDF bleibt in den Dokumenten). */
export async function deleteProtocol(fd: FormData): Promise<void> {
  const user = await requireWriter();
  await prisma.handoverProtocol.deleteMany({
    where: { id: str(fd.get("id")), tenantId: user.tenantId },
  });
  revalidate();
}

/** Neue Miete aus dem Assistenten speichern (Entscheidung, Mietpreisbremse und Ausnahme nach § 556f). */
export async function saveNewRent(
  _p: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const user = await requireWriter();
  const c = await prisma.tenantChange.findFirst({
    where: { id: str(fd.get("id")), tenantId: user.tenantId },
  });
  if (!c) return { error: "Nicht gefunden" };
  const raw = str(fd.get("newRentCold")).replace(",", ".");
  const rent = raw ? Number(raw) : null;
  if (rent != null && !(Number.isFinite(rent) && rent > 0 && rent < 1e8))
    return { error: "Ungültige Miete" };
  const exempt = str(fd.get("newRentExempt"));
  if (exempt && !(BRAKE_EXEMPTIONS as readonly string[]).includes(exempt))
    return { error: "Ungültige Ausnahme" };
  await prisma.tenantChange.update({
    where: { id: c.id },
    data: {
      newRentCold: rent != null ? Math.round(rent * 100) / 100 : null,
      newRentExempt: exempt || null,
    },
  });
  revalidate();
  return { ok: true };
}

/** Entschiedene Miete in den neuen Vertrag übernehmen (nur ohne Mietänderungen am Vertrag). */
export async function applyNewRent(fd: FormData): Promise<void> {
  const user = await requireWriter();
  const c = await prisma.tenantChange.findFirst({
    where: { id: str(fd.get("id")), tenantId: user.tenantId },
    include: { newLease: { include: { adjustments: { select: { id: true } } } } },
  });
  if (!c?.newLease || c.newRentCold == null || c.newLease.adjustments.length) return;
  await prisma.lease.update({
    where: { id: c.newLease.id },
    data: { rentCold: c.newRentCold },
  });
  revalidate();
}
