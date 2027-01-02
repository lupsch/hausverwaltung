// Briefkasten- und Klingelschilder: Maße und Stil je Fenster, Namen aus dem Mietvertrag.
// Gleiche Berechnung für Vorschau (SVG) und PDF; Längen in mm, Schriftgröße in pt.

export const PLATE_FONTS = ["SANS", "SERIF", "MONO"] as const;
export const PLATE_ALIGN = ["left", "center", "right"] as const;
export const PLATE_NAMES = ["LAST", "INITIAL", "FULL"] as const;
export const PLATE_JOIN = ["SLASH", "AND", "LINE"] as const;

export interface PlateStyle {
  font: (typeof PLATE_FONTS)[number];
  bold: boolean;
  align: (typeof PLATE_ALIGN)[number];
  color: string;
  background: string;
  /** Rahmen in mm, 0 = keiner (dann gestrichelte Schnittlinie) */
  border: number;
  /** größte Schrift in pt, 0 = so groß wie möglich; zu lange Namen werden immer verkleinert */
  size: number;
}
export interface Plate extends PlateStyle {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Stück je Mietvertrag */
  count: number;
  names: (typeof PLATE_NAMES)[number];
  join: (typeof PLATE_JOIN)[number];
  /** Bezeichnung der Wohnung als zweite Zeile */
  unit: boolean;
}

const CLASSIC: PlateStyle = { font: "SANS", bold: true, align: "center", color: "#000000", background: "#ffffff", border: 0, size: 0 };
export const PLATE_PRESETS: { id: string; style: PlateStyle }[] = [
  { id: "classic", style: CLASSIC },
  { id: "plain", style: { ...CLASSIC, bold: false, align: "left" } },
  { id: "elegant", style: { ...CLASSIC, font: "SERIF", bold: false, border: 0.3 } },
  { id: "engraved", style: { ...CLASSIC, color: "#ffffff", background: "#222222" } },
  { id: "brass", style: { ...CLASSIC, font: "SERIF", color: "#3a2a00", background: "#d9b65c", border: 0.4 } },
];

const plate = (id: string, name: string, width: number, height: number): Plate => ({ id, name, width, height, count: 1, names: "LAST", join: "SLASH", unit: false, ...CLASSIC });
export const defaultPlates = (bell: string, mailbox: string): Plate[] => [plate("bell", bell, 50, 12), plate("mailbox", mailbox, 70, 20)];

export const MAX_WIDTH = 180;
export const MAX_HEIGHT = 120;
const num = (v: unknown, min: number, max: number, def: number) => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
  return v !== "" && v != null && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 10) / 10)) : def;
};
const one = <T extends string>(v: unknown, list: readonly T[]): T => (list.includes(v as T) ? (v as T) : list[0]);
const color = (v: unknown, def: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : def);

/** Schilder aus Formular, API oder Datenbank; ungültige Angaben werden auf erlaubte Werte gesetzt. null = keine Liste. */
export function parsePlates(v: unknown): Plate[] | null {
  if (!Array.isArray(v)) return null;
  const seen = new Set<string>();
  const out: Plate[] = [];
  for (const x of v.slice(0, 20)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Record<string, unknown>;
    const name = String(r.name ?? "").trim().slice(0, 60);
    if (!name) continue;
    let id = /^[\w-]{1,40}$/.test(String(r.id ?? "")) ? String(r.id) : `p${out.length + 1}`;
    while (seen.has(id)) id += "x";
    seen.add(id);
    out.push({
      id, name,
      width: num(r.width, 10, MAX_WIDTH, 50),
      height: num(r.height, 5, MAX_HEIGHT, 12),
      count: Math.round(num(r.count, 0, 20, 1)),
      names: one(r.names, PLATE_NAMES), join: one(r.join, PLATE_JOIN), unit: r.unit === true,
      font: one(r.font, PLATE_FONTS), bold: r.bold !== false, align: r.align === undefined ? "center" : one(r.align, PLATE_ALIGN),
      color: color(r.color, "#000000"), background: color(r.background, "#ffffff"),
      border: num(r.border, 0, 3, 0), size: num(r.size, 0, 200, 0),
    });
  }
  return out;
}

export interface NameplateSettings {
  plates: Plate[] | null;
  /** eigener Text je Mietvertrag statt der Namen aus dem Vertrag */
  texts: Record<string, string>;
}
export function readNameplates(v: unknown): NameplateSettings {
  const o = (v && typeof v === "object" ? v : {}) as { plates?: unknown; texts?: unknown };
  const plates = parsePlates(o.plates);
  const texts = o.texts && typeof o.texts === "object" && !Array.isArray(o.texts) ? o.texts : {};
  return {
    plates: plates?.length ? plates : null,
    texts: Object.fromEntries(Object.entries(texts).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1].trim())),
  };
}

export interface PlatePerson { firstName: string; lastName: string }
const initial = (first: string) => first.trim().split(/\s+/)[0].split("-").filter(Boolean).map((p) => `${p[0].toUpperCase()}.`).join("-");

/** Namen auf dem Schild: gleicher Nachname nur einmal („A. & B. Muster“). Mehrzeilig mit "\n". */
export function plateText(persons: PlatePerson[], names: Plate["names"], join: Plate["join"]): string {
  const groups = new Map<string, string[]>();
  for (const p of persons) {
    const last = p.lastName.trim() || p.firstName.trim();
    if (!last) continue;
    const first = p.lastName.trim() ? p.firstName.trim() : "";
    groups.set(last, [...(groups.get(last) ?? []), names === "FULL" ? first : names === "INITIAL" && first ? initial(first) : ""]);
  }
  const parts = [...groups].map(([last, firsts]) => [[...new Set(firsts.filter(Boolean))].join(" & "), last].filter(Boolean).join(" "));
  return parts.join(join === "LINE" ? "\n" : join === "AND" ? " & " : " / ");
}

/** Zeilen eines Schilds: eigener Text oder Namen, darunter auf Wunsch die Wohnung. */
export function plateLines(p: Plate, lease: { persons: PlatePerson[]; unit: string; text?: string }): string[] {
  const text = lease.text?.trim() || plateText(lease.persons, p.names, p.join);
  return [...text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean), ...(p.unit && lease.unit ? [lease.unit] : [])];
}

export const PT = 72 / 25.4; // pt je mm
const LINE = 1.2;
const CAP = 0.36; // halbe Versalhöhe je pt: Zeile optisch mittig

/** Schriftgröße (pt) und Grundlinien (mm von oben). `measure` liefert die Breite (pt) des Texts bei 1 pt. */
export function layoutPlate(p: Plate, lines: string[], measure: (s: string) => number): { size: number; pad: number; baselines: number[] } {
  const pad = Math.min(3, p.height * 0.12, p.width * 0.06) + p.border;
  const widest = Math.max(0.001, ...lines.map(measure));
  const n = Math.max(1, lines.length);
  const fit = Math.min(((p.width - 2 * pad) * PT) / widest, ((p.height - 2 * pad) * PT) / (n * LINE - (LINE - 1)));
  const size = Math.floor(Math.min(p.size > 0 ? p.size : Infinity, fit) * 10) / 10;
  const baselines = lines.map((_, i) => p.height / 2 + ((i - (n - 1) / 2) * LINE + CAP) * (size / PT));
  return { size, pad, baselines };
}
export const textX = (p: Plate, pad: number) => (p.align === "left" ? pad : p.align === "right" ? p.width - pad : p.width / 2);
