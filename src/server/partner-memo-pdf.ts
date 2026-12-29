import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";

// Entscheidungsvorlage für Gesellschafter (A4): Übersicht der Mieterhöhungen, Empfehlung je Einheit,
// Zustimmung der Gesellschafter, als Anlage die Texte der Erhöhungsverlangen.

const FONTS = path.join(process.cwd(), "src/assets/fonts");
const mm = (v: number) => v * 2.834645669;

export type PartnerMemoPdfInput = {
  title: string;
  subtitle: string; // Objekt, Stand
  facts: [string, string][]; // z. B. Hausdurchschnitt, Kappungsgrenze
  table: { head: string[]; rows: string[][]; total?: string[] };
  recommendations: { unit: string; lines: string[] }[];
  partners: { name: string; share: string }[];
  letters: { unit: string; subject: string; paragraphs: string[] }[];
  labels: { recommendations: string; partners: string; consent: string; signature: string; annex: string };
  page: (n: number, of: number) => string;
};

// Spaltenbreiten in mm (Summe 170), passend zu acht Spalten der Übersicht
const COLS8 = [24, 30, 21, 21, 16, 18, 18, 22];

export function partnerMemoPdf(p: PartnerMemoPdfInput): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: mm(18), bottom: mm(20), left: mm(20), right: mm(20) },
    font: path.join(FONTS, "LiberationSans-Regular.ttf"),
    info: { Title: p.title, Creator: "HaVeWa" },
    bufferPages: true,
  });
  doc.registerFont("R", path.join(FONTS, "LiberationSans-Regular.ttf"));
  doc.registerFont("B", path.join(FONTS, "LiberationSans-Bold.ttf"));
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const W = mm(170);
  const X = mm(20);
  const bottom = () => doc.page.height - doc.page.margins.bottom;

  const heading = (s: string) => {
    if (doc.y > mm(250)) doc.addPage();
    doc.moveDown(0.8).font("B").fontSize(11).text(s, X, doc.y, { width: W }).moveDown(0.3).font("R").fontSize(9.5);
  };
  const table = (head: string[], rows: string[][], total?: string[]) => {
    const cols = head.length === 8 ? COLS8 : Array(head.length).fill(170 / head.length);
    const draw = (cells: string[], bold: boolean, line = true) => {
      doc.font(bold ? "B" : "R").fontSize(8.5);
      const h = Math.max(...cells.map((c, i) => doc.heightOfString(c || " ", { width: mm(cols[i]) - 4 }))) + 4;
      if (doc.y + h > bottom()) doc.addPage();
      const y = doc.y;
      let x = X;
      cells.forEach((c, i) => {
        doc.text(c || " ", x + 2, y + 2, { width: mm(cols[i]) - 4, align: i >= 2 ? "right" : "left" });
        x += mm(cols[i]);
      });
      if (line) doc.moveTo(X, y + h).lineTo(X + W, y + h).lineWidth(0.3).strokeColor("#999").stroke().strokeColor("black");
      doc.y = y + h;
      doc.x = X;
    };
    draw(head, true);
    rows.forEach((r) => draw(r, false));
    if (total) draw(total, true, false);
  };

  doc.font("B").fontSize(16).text(p.title, X, mm(18), { width: W });
  doc.font("R").fontSize(10).text(p.subtitle, X, doc.y + 2, { width: W }).moveDown(0.8);
  for (const [k, v] of p.facts) {
    const y = doc.y;
    doc.font("B").fontSize(9.5).text(k, X, y, { width: mm(85) });
    const yk = doc.y;
    doc.font("R").text(v, X + mm(88), y, { width: W - mm(88) });
    doc.y = Math.max(doc.y, yk) + 1;
  }
  doc.moveDown(0.6);
  table(p.table.head, p.table.rows, p.table.total);

  heading(p.labels.recommendations);
  for (const r of p.recommendations) {
    if (doc.y > mm(260)) doc.addPage();
    doc.font("B").fontSize(9.5).text(r.unit, X, doc.y, { width: W });
    doc.font("R");
    for (const l of r.lines) doc.text(l, X + mm(4), doc.y, { width: W - mm(4) });
    doc.moveDown(0.4);
  }

  heading(p.labels.partners);
  for (const g of p.partners) {
    if (doc.y > mm(262)) doc.addPage();
    const y = doc.y + 4;
    doc.font("B").fontSize(9.5).text(`${g.name} (${g.share})`, X, y, { width: mm(60) });
    doc.font("R").text(p.labels.consent, X + mm(62), y, { width: mm(40) });
    doc.moveTo(X + mm(105), y + mm(6)).lineTo(X + W, y + mm(6)).lineWidth(0.4).strokeColor("#666").stroke().strokeColor("black");
    doc.fontSize(7.5).fillColor("#666").text(p.labels.signature, X + mm(105), y + mm(7), { width: W - mm(105) }).fillColor("black");
    doc.y = y + mm(12);
  }

  if (p.letters.length) {
    doc.addPage();
    doc.font("B").fontSize(13).text(p.labels.annex, X, mm(18), { width: W }).moveDown(0.6);
    p.letters.forEach((l, i) => {
      if (i > 0) {
        if (doc.y > mm(220)) doc.addPage();
        else doc.moveDown(1);
      }
      doc.font("B").fontSize(10).text(l.unit, X, doc.y, { width: W });
      doc.font("B").fontSize(9.5).text(l.subject, X, doc.y + 2, { width: W }).moveDown(0.4);
      doc.font("R").fontSize(9.5);
      for (const para of l.paragraphs) doc.text(para, X, doc.y, { width: W, align: "left" }).moveDown(0.5);
    });
  }

  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.font("R").fontSize(8).text(`${p.title} · ${p.page(i + 1, count)}`, X, mm(285), { width: W, align: "right" });
  }
  doc.end();
  return done;
}
