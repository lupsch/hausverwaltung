import "server-only";
import { zebra, mm, openLetter, type LetterInput } from "@/server/letter-pdf";

// Entscheidungsvorlage für Gesellschafter: Brief mit Briefkopf und Fußzeile des Mandanten (wie alle Briefe),
// darin Anschreiben, Übersicht der Mieterhöhungen, Empfehlung je Einheit und Zustimmung der Gesellschafter.
// Die Schreiben an die Mieter hängen als eigene Briefe an (pdf-merge).

export type PartnerMemoPdfInput = Omit<LetterInput, "body"> & {
  intro: string[]; // Absätze des Anschreibens (Vorlage), Grußformel als letzter Absatz
  facts: [string, string][]; // z. B. Hausdurchschnitt, Kappungsgrenze
  table: { head: string[]; rows: string[][]; total?: string[] };
  recommendations: { unit: string; lines: string[] }[];
  partners: { name: string; share: string }[];
  annex: string[]; // Liste der angehängten Schreiben
  labels: { overview: string; recommendations: string; partners: string; consent: string; signature: string; annex: string };
};

// Spaltenbreiten in mm (Summe 165 = Textbreite des Briefs), passend zu acht Spalten der Übersicht
const COLS8 = [23, 29, 20, 21, 16, 18, 17, 21];

export function partnerMemoPdf(p: PartnerMemoPdfInput): Promise<Buffer> {
  const { doc, finish } = openLetter(p);
  const X = mm(25);
  const W = mm(165);
  const limit = () => doc.page.height - mm(30); // Platz für Fußzeile und Seitenzahl

  const ensure = (h: number) => {
    if (doc.y + h > limit()) doc.addPage();
  };
  const heading = (s: string) => {
    ensure(mm(25));
    doc.moveDown(0.8).font("B").fontSize(11).text(s, X, doc.y, { width: W }).moveDown(0.3).font("R").fontSize(10);
  };
  const table = (head: string[], rows: string[][], total?: string[]) => {
    const cols = head.length === 8 ? COLS8 : Array(head.length).fill(165 / head.length);
    const draw = (cells: string[], bold: boolean, line = true, row = 0) => {
      doc.font(bold ? "B" : "R").fontSize(8.5);
      const h = Math.max(...cells.map((c, i) => doc.heightOfString(c || " ", { width: mm(cols[i]) - 4 }))) + 4;
      ensure(h);
      const y = doc.y;
      zebra(doc, row, X, y, W, h);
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
    rows.forEach((r, i) => draw(r, false, true, i));
    if (total) draw(total, true, false);
  };

  // Anschreiben
  doc.font("R").fontSize(11).moveDown(1.2);
  p.intro.forEach((para, i) => {
    doc.text(para, X, doc.y, { width: W, lineGap: 2 });
    if (i < p.intro.length - 1) doc.moveDown(0.8);
  });

  heading(p.labels.overview);
  for (const [k, v] of p.facts) {
    ensure(mm(8));
    const y = doc.y;
    doc.font("B").fontSize(10).text(k, X, y, { width: mm(85) });
    const yk = doc.y;
    doc.font("R").text(v, X + mm(88), y, { width: W - mm(88) });
    doc.y = Math.max(doc.y, yk) + 1;
  }
  doc.moveDown(0.6);
  table(p.table.head, p.table.rows, p.table.total);

  heading(p.labels.recommendations);
  for (const r of p.recommendations) {
    ensure(mm(15));
    doc.font("B").fontSize(10).text(r.unit, X, doc.y, { width: W });
    doc.font("R");
    for (const l of r.lines) doc.text(l, X + mm(4), doc.y, { width: W - mm(4) });
    doc.moveDown(0.4);
  }

  heading(p.labels.partners);
  for (const g of p.partners) {
    ensure(mm(14));
    const y = doc.y + 4;
    doc.font("B").fontSize(10).text(`${g.name} (${g.share})`, X, y, { width: mm(58) });
    doc.font("R").text(p.labels.consent, X + mm(60), y, { width: mm(40) });
    doc.moveTo(X + mm(102), y + mm(6)).lineTo(X + W, y + mm(6)).lineWidth(0.4).strokeColor("#666").stroke().strokeColor("black");
    doc.fontSize(7.5).fillColor("#666").text(p.labels.signature, X + mm(102), y + mm(7), { width: W - mm(102) }).fillColor("black");
    doc.y = y + mm(12);
    doc.x = X;
  }

  if (p.annex.length) {
    heading(p.labels.annex);
    for (const a of p.annex) {
      ensure(mm(6));
      doc.text(`– ${a}`, X, doc.y, { width: W });
    }
  }

  return finish();
}
