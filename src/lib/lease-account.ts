import { chargeOpen, isWaived, waivedRest } from "@/lib/charge-open";

/** Mietkonto eines Vertrags: Sollstellungen je Monat mit Soll, gezahlt und offen. */
export type AccountCharge = { id: string; type: string; period: Date; dueDate: Date; amount: unknown; waivedAmount: unknown; waivedNote: string | null; description: string | null; payments: { id: string; splitFromId: string | null; date: Date; amount: unknown }[] };

const cents = (n: number) => Math.round(n * 100) / 100;

export function leaseAccount(charges: AccountCharge[], now: Date) {
  const months = new Map<string, { month: string; rows: { id: string; type: string; description: string | null; due: number; paid: number; open: number; waived: string | null; waivedOpen: number }[]; payments: { id: string; date: Date; amount: number }[]; future: boolean }>();
  for (const c of charges) {
    const month = c.period.toISOString().slice(0, 7);
    const g = months.get(month) ?? { month, rows: [], payments: [], future: true };
    const due = cents(Number(c.amount));
    const paid = cents(c.payments.reduce((s, p) => s + Number(p.amount), 0));
    const open = chargeOpen(c);
    // nicht verfolgter Rest bleibt unbezahlt: zählt nicht zu offen, wird aber gezeigt
    const waivedOpen = waivedRest(c);
    g.rows.push({ id: c.id, type: c.type, description: c.description, due, paid, open, waived: isWaived(c) || waivedOpen > 0 ? (c.waivedNote ?? "") : null, waivedOpen });
    if (c.dueDate <= now) g.future = false;
    // Teilbeträge desselben Umsatzes (Kaltmiete/Nebenkosten) als eine Zahlung zeigen
    for (const p of c.payments) {
      const id = p.splitFromId ?? p.id;
      const same = g.payments.find((x) => x.id === id);
      if (same) same.amount = cents(same.amount + Number(p.amount));
      else g.payments.push({ id, date: p.date, amount: cents(Number(p.amount)) });
    }
    months.set(month, g);
  }
  const list = [...months.values()]
    .map((g) => ({
      ...g,
      due: cents(g.rows.reduce((s, r) => s + r.due, 0)),
      paid: cents(g.rows.reduce((s, r) => s + r.paid, 0)),
      open: cents(g.rows.reduce((s, r) => s + r.open, 0)),
      waivedOpen: cents(g.rows.reduce((s, r) => s + r.waivedOpen, 0)),
      payments: g.payments.sort((a, b) => a.date.getTime() - b.date.getTime()),
    }))
    .sort((a, b) => b.month.localeCompare(a.month));
  // offen zählt nur Fälliges; eine Überzahlung mindert keine andere Sollstellung
  const open = cents(
    charges.filter((c) => c.dueDate <= now).reduce((s, c) => s + Math.max(0, chargeOpen(c)), 0),
  );
  return { months: list, open };
}
