import { describe, expect, it } from "vitest";
import { DEFAULT_FIXED_TEXTS, nkContext, renderFixedText, renderRentIncrease, rentIncreaseContext, templatePlainText } from "./fixed-texts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const m = (x: number) => `${x.toFixed(2).replace(".", ",")} €`;
const ctx = rentIncreaseContext({
  greeting: "Guten Tag Frau Beispiel",
  names: "Erika Beispiel",
  unit: "Whg 3",
  propertyName: "Haus A",
  address: "Ahornweg 7, 12345 Musterstadt",
  oldRent: 500,
  since: d("2024-07-01"),
  newRent: 550,
  area: 50,
  effective: d("2027-04-01"),
  reason: "Mietspiegel",
  money: m,
});

describe("feste Texte: Mieterhöhung", () => {
  it("Platzhalter: Betrag, Prozent, €/m², Frist am Vortag", () => {
    expect(ctx["erhoehung.betrag"]).toBe("50,00 €");
    expect(ctx["erhoehung.prozent"]).toBe("10,00 %");
    expect(ctx["miete.neu_qm"]).toBe("11,00 €/m²");
    expect(ctx.wirksam_ab).toBe("01.04.2027");
    expect(ctx.frist_zustimmung).toBe("31.03.2027");
  });

  it("Standardtext ohne NK: kein leerer Absatz, Begrüßung vorn, Gruß hinten", () => {
    const r = renderRentIncrease(DEFAULT_FIXED_TEXTS.MIETERHOEHUNG, ctx);
    expect(r.subject).toBe("Mieterhöhung nach § 558 BGB – Whg 3, Ahornweg 7, 12345 Musterstadt");
    expect(r.paragraphs[0]).toBe("Guten Tag Frau Beispiel,");
    expect(r.paragraphs.at(-1)).toBe("Mit freundlichen Grüßen");
    expect(r.paragraphs.join("\n")).not.toMatch(/\{\{|Betriebskosten/);
    expect(r.paragraphs[1]).toContain("seit dem 01.07.2024 unverändert 500,00 € monatlich");
    expect(r.paragraphs[1]).not.toMatch(/m²|%/);
  });

  it("mit NK-Anpassung: Absatz an der Stelle des Platzhalters", () => {
    const nk = { tpl: DEFAULT_FIXED_TEXTS.NK_ANPASSUNG, ctx: nkContext({ old: 100, next: 120, from: d("2027-04-01"), year: 2031, money: m }) };
    const r = renderRentIncrease(DEFAULT_FIXED_TEXTS.MIETERHOEHUNG, ctx, nk);
    expect(r.paragraphs.at(-2)).toContain("von 100,00 € auf 120,00 €");
    expect(r.paragraphs.at(-2)).toMatch(/abrechnung 2031/);
  });

  it("eigene Vorlage ohne NK-Platzhalter: NK-Absatz vor dem Gruß", () => {
    const own = { subject: "Mieterhöhung {{einheit.bezeichnung}}", body: "<p>{{mieter.anrede}},</p><p>neu: {{miete.neu}}</p><p>Viele Grüße</p>" };
    const nk = { tpl: DEFAULT_FIXED_TEXTS.NK_ANPASSUNG, ctx: nkContext({ old: 100, next: 120, from: d("2027-04-01"), money: m }) };
    const r = renderRentIncrease(own, ctx, nk);
    expect(r.paragraphs).toHaveLength(4);
    expect(r.paragraphs[1]).toBe("neu: 550,00 €");
    expect(r.paragraphs[2]).toContain("120,00 €");
    expect(r.paragraphs[3]).toBe("Viele Grüße");
  });
});

describe("feste Texte: Gesellschafter", () => {
  it("ohne Anmerkung entfällt der Absatz", () => {
    const base = { "gesellschafter.anrede": "Guten Tag", "objekt.name": "Haus A", "objekt.anschrift": "Ahornweg 7", frist_rueckmeldung: "15.01.2027", datum: "01.01.2027" };
    const without = renderFixedText(DEFAULT_FIXED_TEXTS.GESELLSCHAFTER, { ...base, anmerkung: "" });
    const withNote = renderFixedText(DEFAULT_FIXED_TEXTS.GESELLSCHAFTER, { ...base, anmerkung: "Bitte kurz prüfen." });
    expect(withNote.paragraphs.length).toBe(without.paragraphs.length + 1);
    expect(without.subject).toBe("Entscheidungsvorlage Mieterhöhung – Haus A");
  });

  it("Editor-HTML wird zu Absätzen", () => {
    expect(templatePlainText("<p>A</p><p>B</p>").split(/\n\s*\n/)).toEqual(["A", "B"]);
  });
});
