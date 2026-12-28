/** Höchstens so viele Tage Lücke zwischen Ende und Beginn des Folgevertrags (z. B. Renovierung) */
export const SUCCESSOR_GAP_DAYS = 31;

/**
 * Gibt es für den endenden Vertrag schon einen Folgevertrag in derselben Einheit?
 * Dann ist das Vertragsende keine Warnung (kein Leerstand, nichts zu tun).
 */
export function hasSuccessor(
  lease: { id: string; startDate: Date; endDate: Date | null },
  unitLeases: { id: string; startDate: Date }[],
): boolean {
  if (!lease.endDate) return false;
  const latest = lease.endDate.getTime() + (SUCCESSOR_GAP_DAYS + 1) * 86_400_000;
  return unitLeases.some((o) => o.id !== lease.id && o.startDate > lease.startDate && o.startDate.getTime() <= latest);
}
