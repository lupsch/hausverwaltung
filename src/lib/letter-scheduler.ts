import { prisma } from "@/lib/prisma";
import { lettersInTransit, refreshLetterStatus } from "@/server/letters";
import { remindProofs } from "@/server/letter-proof";

// Stündlicher Abruf des Briefstatus beim Anbieter (#65), je Mandant abschaltbar; fragt nur
// Briefe ab, die noch unterwegs sind (eingereicht/versendet), sonst passiert nichts.
// ponytail: ein Prozess, sequentiell (wie Bank-/IMAP-Job); bei mehreren Instanzen Lock nötig.

const TICK_MS = 60 * 60_000;
const g = globalThis as unknown as { __havewaLetterTimer?: ReturnType<typeof setInterval>; __havewaLetterRunning?: boolean };

async function tick() {
  if (g.__havewaLetterRunning) return;
  g.__havewaLetterRunning = true;
  try {
    const tenants = await prisma.tenant.findMany({ where: { letterAutoRefresh: true }, select: { id: true, letterAutoRefreshAt: true } });
    for (const t of tenants) {
      const open = await prisma.letter.count({ where: lettersInTransit(t.id) });
      if (!open) continue;
      await prisma.tenant.update({ where: { id: t.id }, data: { letterAutoRefreshAt: new Date() } });
      const changed = await refreshLetterStatus(t.id);
      if (changed) console.log(`[letters] Mandant ${t.id}: ${changed} Briefstatus aktualisiert`);
    }
    // Auslieferungsbeleg fehlt (#389): auch ohne automatischen Abruf erinnern
    for (const t of await prisma.tenant.findMany({ select: { id: true } })) await remindProofs(t.id);
  } catch (e) {
    console.warn("[letters] Status-Abruf fehlgeschlagen:", e instanceof Error ? e.message : e);
  } finally {
    g.__havewaLetterRunning = false;
  }
}

/** Startet den stündlichen Briefstatus-Abruf genau einmal pro Prozess. */
export function startLetterScheduler() {
  if (g.__havewaLetterTimer) return;
  g.__havewaLetterTimer = setInterval(() => void tick(), TICK_MS);
  g.__havewaLetterTimer.unref?.();
  setTimeout(() => void tick(), 90_000).unref?.();
}
