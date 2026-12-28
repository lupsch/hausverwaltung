import { describe, expect, it } from "vitest";
import { parseLeaseExtras, textToNoteHtml } from "./lease-create-extras";

const start = new Date("2026-03-01T00:00:00Z");
function fd(entries: [string, string][]) {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
}

describe("parseLeaseExtras", () => {
  it("leer: nichts anlegen", () => {
    expect(parseLeaseExtras(fd([]), start)).toEqual({ components: [], staffel: [], index: null, deposit: null, notes: [] });
  });

  it("Vorauszahlungen und weitere Bestandteile", () => {
    const r = parseLeaseExtras(fd([["prepayNk", "170,5"], ["prepayHk", ""], ["extra.type", "STELLPLATZ"], ["extra.amount", "40"], ["extra.note", "TG 3"]]), start);
    expect(r).toMatchObject({ components: [
      { type: "NEBENKOSTEN", amount: 170.5, note: null },
      { type: "STELLPLATZ", amount: 40, note: "TG 3" },
    ] });
  });

  it("Bestandteil mit unbekanntem Typ wird abgelehnt", () => {
    expect(parseLeaseExtras(fd([["extra.type", "NEBENKOSTEN"], ["extra.amount", "10"], ["extra.note", ""]]), start)).toHaveProperty("error");
  });

  it("Staffel: sortiert, nach Vertragsbeginn, ohne doppelte Daten", () => {
    const r = parseLeaseExtras(fd([["rentType", "STAFFEL"], ["staffel.date", "2028-03-01"], ["staffel.rent", "820"], ["staffel.date", "2027-03-01"], ["staffel.rent", "800"]]), start);
    expect("error" in r ? r : r.staffel.map((s) => s.newRentCold)).toEqual([800, 820]);
    expect(parseLeaseExtras(fd([["rentType", "STAFFEL"], ["staffel.date", "2026-03-01"], ["staffel.rent", "800"]]), start)).toHaveProperty("error");
    expect(parseLeaseExtras(fd([["rentType", "STAFFEL"]]), start)).toHaveProperty("error");
  });

  it("Index: Basis und Monat", () => {
    const r = parseLeaseExtras(fd([["rentType", "INDEX"], ["indexBase", "121,4"], ["indexBaseDate", "2026-01"]]), start);
    expect(r).toMatchObject({ index: { indexBase: 121.4, indexBaseDate: new Date("2026-01-01T00:00:00Z") } });
    expect(parseLeaseExtras(fd([["rentType", "INDEX"], ["indexBase", ""]]), start)).toHaveProperty("error");
  });

  it("Kaution mit Raten", () => {
    const r = parseLeaseExtras(fd([["depositType", "KAUTIONSKONTO"], ["depositAmount", "2400"], ["depositReceived", ""], ["depositRates", "3"]]), start);
    expect(r).toMatchObject({ deposit: { type: "KAUTIONSKONTO", amount: 2400, receivedDate: null, rates: 3 } });
    expect(parseLeaseExtras(fd([["depositAmount", "2400"], ["depositRates", "4"]]), start)).toHaveProperty("error");
  });

  it("Notizen: leere Zeilen übersprungen, Titel Pflicht", () => {
    const r = parseLeaseExtras(fd([
      ["noteRow.title", "Schlüssel"], ["noteRow.pinned", "1"], ["noteRow.body", "3 Stück"],
      ["noteRow.title", ""], ["noteRow.pinned", ""], ["noteRow.body", ""],
    ]), start);
    expect(r).toMatchObject({ notes: [{ title: "Schlüssel", text: "3 Stück", pinned: true }] });
    expect(parseLeaseExtras(fd([["noteRow.title", ""], ["noteRow.pinned", ""], ["noteRow.body", "x"]]), start)).toHaveProperty("error");
  });
});

describe("textToNoteHtml", () => {
  it("Absätze, Umbrüche, maskiert", () => {
    expect(textToNoteHtml("a <b>\nc\n\nd")).toBe("<p>a &lt;b&gt;<br>c</p><p>d</p>");
  });
});
