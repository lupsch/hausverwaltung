import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { unitSortKey } from "@/lib/data-table";
import { defaultPlates, layoutPlate, plateLines, PT, readNameplates, textX, type Plate, type PlatePerson } from "@/lib/nameplates";

const FONTS = path.join(process.cwd(), "src/assets/fonts");

export interface NameplateLease { id: string; unit: string; persons: PlatePerson[]; text: string; future: boolean }

/** Laufende und künftige Mietverträge des Objekts mit den Namen für die Schilder, dazu Maße und Stile. */
export async function loadNameplates(tenantId: string, propertyId: string, locale?: string): Promise<{ name: string; plates: Plate[]; leases: NameplateLease[] } | null> {
  const today = new Date(new Date().toISOString().slice(0, 10));
  const property = await prisma.property.findFirst({ where: { id: propertyId, tenantId }, select: { name: true, nameplates: true } });
  if (!property) return null;
  const t = locale ? await getTranslations({ locale, namespace: "nameplates" }) : await getTranslations("nameplates");
  const saved = readNameplates(property.nameplates);
  const leases = await prisma.lease.findMany({
    where: { tenantId, unit: { building: { propertyId } }, OR: [{ endDate: null }, { endDate: { gte: today } }] },
    select: {
      id: true, startDate: true,
      unit: { select: { label: true, building: { select: { name: true } } } },
      renters: { select: { moveOut: true, person: { select: { firstName: true, lastName: true } } }, orderBy: { id: "asc" } },
    },
  });
  const key = (l: (typeof leases)[number]) => unitSortKey(l.unit.building.name, l.unit.label);
  return {
    name: property.name,
    plates: saved.plates ?? defaultPlates(t("bell"), t("mailbox")),
    leases: leases
      .sort((a, b) => key(a).localeCompare(key(b), "de", { numeric: true }) || +a.startDate - +b.startDate)
      .map((l) => ({
        id: l.id, unit: l.unit.label, future: l.startDate > today, text: saved.texts[l.id] ?? "",
        persons: l.renters.filter((r) => !r.moveOut || r.moveOut >= today).map((r) => r.person),
      })),
  };
}

/** Druckbogen A4 in Originalgröße: je Schild alle Mietverträge, mit Schnittlinien und Maßstab zur Kontrolle. */
export function nameplatesPdf(title: string, plates: Plate[], leases: NameplateLease[], hint: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 0, font: path.join(FONTS, "LiberationSans-Regular.ttf"), info: { Title: title, Creator: "HaVeWa" } });
  doc.registerFont("SANS", path.join(FONTS, "LiberationSans-Regular.ttf"));
  doc.registerFont("SANS-B", path.join(FONTS, "LiberationSans-Bold.ttf"));
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const LEFT = 15, RIGHT = 195, TOP = 15, BOTTOM = 277, GAP = 4;
  const footer = () => {
    doc.font("SANS").fontSize(7).fillColor("#666666").text(hint, LEFT * PT, 288 * PT, { lineBreak: false });
    // 50 mm zum Nachmessen
    doc.lineWidth(0.5).strokeColor("#666666").moveTo(145 * PT, 288 * PT).lineTo(195 * PT, 288 * PT).stroke();
    for (const x of [145, 195]) doc.moveTo(x * PT, 286.5 * PT).lineTo(x * PT, 289.5 * PT).stroke();
    doc.text("50 mm", 165 * PT, 289 * PT, { lineBreak: false });
  };
  const fontOf = (p: Plate, text: string) => {
    // Standardschriften können nur westeuropäische Zeichen, sonst die eingebettete Schrift
    const western = [...text].every((c) => c.codePointAt(0)! <= 0xff || "–—’‘“”„…€ŠšŽžŒœŸ".includes(c));
    if (p.font === "SANS" || !western) return p.bold ? "SANS-B" : "SANS";
    return p.font === "SERIF" ? (p.bold ? "Times-Bold" : "Times-Roman") : p.bold ? "Courier-Bold" : "Courier";
  };
  let y = TOP;
  footer();
  const page = () => { doc.addPage(); footer(); y = TOP; };
  for (const p of plates) {
    const items = leases.flatMap((l) => Array.from({ length: p.count }, () => plateLines(p, l))).filter((x) => x.length);
    if (!items.length) continue;
    if (y + 6 + p.height > BOTTOM) page();
    doc.font("SANS").fontSize(8).fillColor("#666666").text(`${p.name} · ${String(p.width).replace(".", ",")} × ${String(p.height).replace(".", ",")} mm`, LEFT * PT, y * PT, { lineBreak: false });
    y += 6;
    let x = LEFT;
    for (const lines of items) {
      if (x + p.width > RIGHT + 0.01) { x = LEFT; y += p.height + GAP; }
      if (y + p.height > BOTTOM) { page(); x = LEFT; }
      doc.rect(x * PT, y * PT, p.width * PT, p.height * PT).fill(p.background);
      if (p.border) doc.lineWidth(p.border * PT).strokeColor(p.color).rect((x + p.border / 2) * PT, (y + p.border / 2) * PT, (p.width - p.border) * PT, (p.height - p.border) * PT).stroke();
      else doc.lineWidth(0.25).strokeColor("#999999").dash(2, { space: 2 }).rect(x * PT, y * PT, p.width * PT, p.height * PT).stroke().undash();
      doc.font(fontOf(p, lines.join("")));
      const measure = (s: string) => doc.fontSize(100).widthOfString(s) / 100;
      const l = layoutPlate(p, lines, measure);
      lines.forEach((s, i) => {
        const w = measure(s) * l.size;
        const at = (x + textX(p, l.pad)) * PT - (p.align === "center" ? w / 2 : p.align === "right" ? w : 0);
        doc.fontSize(l.size).fillColor(p.color).text(s, at, (y + l.baselines[i]) * PT, { lineBreak: false, baseline: "alphabetic" });
      });
      x += p.width + GAP;
    }
    y += p.height + GAP + 4;
  }
  doc.end();
  return done;
}
