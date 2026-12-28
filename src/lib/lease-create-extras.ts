// Zusätze beim Anlegen eines Mietvertrags: Mietart (Staffel/Index), Vorauszahlungen, weitere
// Bestandteile, Kaution und Notizen. Reine Auswertung der Formularfelder, damit testbar.

type Fields = { get(k: string): unknown; getAll(k: string): unknown[] };

export type ComponentIn = { type: "NEBENKOSTEN" | "HEIZKOSTEN" | "PAUSCHALE" | "STELLPLATZ" | "MODERNISIERUNG" | "SONSTIGES"; amount: number; note: string | null };
export type LeaseExtras = {
  components: ComponentIn[];
  staffel: { effectiveDate: Date; newRentCold: number }[];
  index: { indexBase: number; indexBaseDate: Date | null } | null;
  deposit: { type: "BAR" | "BUERGSCHAFT" | "VERPFAENDET" | "KAUTIONSKONTO"; amount: number; receivedDate: Date | null; rates: 0 | 1 | 2 | 3 } | null;
  notes: { title: string; text: string; pinned: boolean }[];
};

const EXTRA_TYPES = ["PAUSCHALE", "STELLPLATZ", "MODERNISIERUNG", "SONSTIGES"] as const;
const DEPOSIT_TYPES = ["BAR", "BUERGSCHAFT", "VERPFAENDET", "KAUTIONSKONTO"] as const;

const str = (v: unknown) => (v == null ? "" : String(v)).trim();
/** Betrag mit Komma oder Punkt; leer = null, ungültig = NaN */
export function money(v: unknown): number | null {
  const s = str(v).replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n < 1e7 ? Math.round(n * 100) / 100 : NaN;
}
const day = (v: unknown) => {
  const s = str(v);
  if (!s) return null;
  const d = new Date(`${s.length === 7 ? `${s}-01` : s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

export function parseLeaseExtras(fd: Fields, startDate: Date): { error: string } | LeaseExtras {
  const components: ComponentIn[] = [];
  for (const [key, type] of [["prepayNk", "NEBENKOSTEN"], ["prepayHk", "HEIZKOSTEN"]] as const) {
    const amount = money(fd.get(key));
    if (Number.isNaN(amount)) return { error: "Ungültige Vorauszahlung" };
    if (amount) components.push({ type, amount, note: null });
  }
  const xTypes = fd.getAll("extra.type").map(str);
  const xAmounts = fd.getAll("extra.amount");
  const xNotes = fd.getAll("extra.note").map(str);
  for (const [i, type] of xTypes.entries()) {
    const amount = money(xAmounts[i]);
    if (!(EXTRA_TYPES as readonly string[]).includes(type) || amount == null || Number.isNaN(amount)) return { error: "Ungültiger Mietbestandteil" };
    if (amount > 0) components.push({ type: type as ComponentIn["type"], amount, note: xNotes[i] || null });
  }

  const rentType = str(fd.get("rentType")) || "FEST";
  const staffel: LeaseExtras["staffel"] = [];
  let index: LeaseExtras["index"] = null;
  if (rentType === "STAFFEL") {
    const dates = fd.getAll("staffel.date");
    const rents = fd.getAll("staffel.rent");
    for (const [i, raw] of dates.entries()) {
      const effectiveDate = day(raw);
      const newRentCold = money(rents[i]);
      if (!effectiveDate || newRentCold == null || Number.isNaN(newRentCold)) return { error: "Staffel: Datum und Miete angeben" };
      if (effectiveDate <= startDate) return { error: "Staffel: Stufen müssen nach Vertragsbeginn liegen" };
      staffel.push({ effectiveDate, newRentCold });
    }
    if (!staffel.length) return { error: "Staffel: mindestens eine Stufe angeben" };
    staffel.sort((a, b) => a.effectiveDate.getTime() - b.effectiveDate.getTime());
    if (new Set(staffel.map((s) => s.effectiveDate.getTime())).size !== staffel.length) return { error: "Staffel: jedes Datum nur einmal" };
  } else if (rentType === "INDEX") {
    const indexBase = money(fd.get("indexBase"));
    const indexBaseDate = day(fd.get("indexBaseDate"));
    if (!indexBase || Number.isNaN(indexBase) || indexBaseDate === undefined) return { error: "Indexmiete: Basisindex angeben" };
    index = { indexBase, indexBaseDate };
  } else if (rentType !== "FEST") return { error: "Ungültige Mietart" };

  let deposit: LeaseExtras["deposit"] = null;
  const depAmount = money(fd.get("depositAmount"));
  if (Number.isNaN(depAmount)) return { error: "Ungültige Kaution" };
  if (depAmount) {
    const type = str(fd.get("depositType")) || "BAR";
    const receivedDate = day(fd.get("depositReceived"));
    const rates = Number(str(fd.get("depositRates")) || 0);
    if (!(DEPOSIT_TYPES as readonly string[]).includes(type) || receivedDate === undefined || ![0, 1, 2, 3].includes(rates)) return { error: "Ungültige Kaution" };
    deposit = { type: type as NonNullable<LeaseExtras["deposit"]>["type"], amount: depAmount, receivedDate, rates: rates as 0 | 1 | 2 | 3 };
  }

  const titles = fd.getAll("noteRow.title").map(str);
  const bodies = fd.getAll("noteRow.body").map(str);
  const pins = fd.getAll("noteRow.pinned").map(str);
  const notes: LeaseExtras["notes"] = [];
  for (const [i, title] of titles.entries()) {
    if (!title && !bodies[i]) continue;
    if (!title) return { error: "Notiz: Titel fehlt" };
    notes.push({ title: title.slice(0, 200), text: bodies[i] ?? "", pinned: pins[i] === "1" });
  }
  return { components, staffel, index, deposit, notes };
}

/** Klartext aus dem Dialog als Notiz-HTML (Absätze, Zeilenumbrüche) */
export function textToNoteHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}
