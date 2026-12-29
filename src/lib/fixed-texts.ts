import { htmlToText } from "@/lib/mail-html";
import { renderTemplate } from "@/lib/template";

// Feste Texte mit Platzhaltern, die unter „Vorlagen“ überschrieben werden können: Mieterhöhungsverlangen,
// Anpassung der Betriebskosten-Vorauszahlung und das Anschreiben an die Gesellschafter. Ohne eigene Vorlage
// gilt der Standardtext.

export const FIXED_TEXT_CATEGORIES = ["MIETERHOEHUNG", "NK_ANPASSUNG", "GESELLSCHAFTER"] as const;
export type FixedTextCategory = (typeof FIXED_TEXT_CATEGORIES)[number];
export type FixedText = { subject: string; body: string };

export const FIXED_TEXT_PLACEHOLDERS: Record<FixedTextCategory, string[]> = {
  MIETERHOEHUNG: [
    "mieter.anrede", "mieter.name", "einheit.bezeichnung", "objekt.name", "objekt.anschrift",
    "miete.alt", "miete.seit", "miete.neu", "miete.neu_qm", "erhoehung.betrag", "erhoehung.prozent",
    "wirksam_ab", "frist_zustimmung", "begruendung", "nk_anpassung",
  ],
  NK_ANPASSUNG: ["nk.alt", "nk.neu", "nk.ab", "nk.abrechnung"],
  GESELLSCHAFTER: ["gesellschafter.anrede", "objekt.name", "objekt.anschrift", "frist_rueckmeldung", "anmerkung", "datum"],
};

export const DEFAULT_FIXED_TEXTS: Record<FixedTextCategory, FixedText> = {
  MIETERHOEHUNG: {
    subject: "Mieterhöhung nach § 558 BGB – {{einheit.bezeichnung}}, {{objekt.anschrift}}",
    body: [
      "{{mieter.anrede}},",
      "für die von Ihnen gemietete Einheit {{einheit.bezeichnung}} ({{objekt.anschrift}}) beträgt die Nettokaltmiete seit dem {{miete.seit}} unverändert {{miete.alt}} monatlich. " +
        "Wir bitten Sie, einer Erhöhung der Nettokaltmiete um {{erhoehung.betrag}} ({{erhoehung.prozent}}) auf {{miete.neu}} monatlich nach § 558 BGB zuzustimmen.",
      "Begründung: {{begruendung}}",
      "Die erhöhte Miete ist ab dem {{wirksam_ab}} zu zahlen, frühestens ab Beginn des dritten Kalendermonats nach Zugang dieses Schreibens. " +
        "Bitte teilen Sie uns Ihre Zustimmung bis zum {{frist_zustimmung}} mit, spätestens bis zum Ablauf des zweiten Kalendermonats nach Zugang (§ 558b BGB).",
      "{{nk_anpassung}}",
      "Mit freundlichen Grüßen",
    ].join("\n\n"),
  },
  NK_ANPASSUNG: {
    subject: "Anpassung der Betriebskosten-Vorauszahlung",
    body:
      "Unabhängig von der Mieterhöhung passen wir nach § 560 Abs. 4 BGB auf Grundlage der Betriebskostenabrechnung {{nk.abrechnung}} " +
      "die monatliche Vorauszahlung auf die Betriebskosten von {{nk.alt}} auf {{nk.neu}} an. Die neue Vorauszahlung ist ab dem {{nk.ab}} zu zahlen.",
  },
  GESELLSCHAFTER: {
    subject: "Entscheidungsvorlage Mieterhöhung – {{objekt.name}}",
    body: [
      "{{gesellschafter.anrede}},",
      "für {{objekt.anschrift}} werden die folgenden Mieterhöhungen vorgeschlagen. Die Übersicht zeigt je Einheit die heutige und die vorgeschlagene Kaltmiete " +
        "mit der Empfehlung zum Zeitpunkt; die Schreiben an die Mieter liegen als Anlage bei.",
      "{{anmerkung}}",
      "Bitte geben Sie Ihre Rückmeldung bis zum {{frist_rueckmeldung}}.",
      "Mit freundlichen Grüßen",
    ].join("\n\n"),
  },
};

/** Vorlagentext (Editor-HTML oder Klartext) als Klartext mit Absätzen. */
export function templatePlainText(body: string): string {
  return (/<[a-z][^>]*>/i.test(body) ? htmlToText(body) : body).replace(/\r\n/g, "\n").trim();
}

/**
 * Festen Text füllen: Platzhalter ersetzen, leere Absätze (z. B. ohne Anmerkung oder ohne NK-Anpassung)
 * entfernen. Ergebnis als Absätze, für Brief und E-Mail.
 */
export function renderFixedText(t: FixedText, ctx: Record<string, string>): { subject: string; paragraphs: string[] } {
  return {
    subject: renderTemplate(t.subject, ctx).replace(/\s+/g, " ").trim(),
    paragraphs: renderTemplate(templatePlainText(t.body), ctx)
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean),
  };
}

/**
 * Mieterhöhungsverlangen mit optionaler NK-Anpassung: steht {{nk_anpassung}} nicht im Text, kommt der
 * NK-Absatz vor die Grußformel (letzter Absatz).
 */
export function renderRentIncrease(
  tpl: FixedText,
  ctx: Record<string, string>,
  nk?: { tpl: FixedText; ctx: Record<string, string> } | null,
): { subject: string; paragraphs: string[] } {
  const nkText = nk ? renderFixedText(nk.tpl, nk.ctx).paragraphs.join("\n\n") : "";
  const hasSlot = /\{\{\s*nk_anpassung\s*\}\}/.test(tpl.body);
  const r = renderFixedText(tpl, { ...ctx, nk_anpassung: nkText });
  if (nkText && !hasSlot) r.paragraphs.splice(Math.max(r.paragraphs.length - 1, 0), 0, ...nkText.split("\n\n"));
  return r;
}

const num2 = (x: number) => x.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dayStr = (d: Date) => d.toLocaleDateString("de-DE", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });

/** Platzhalter des Mieterhöhungsverlangens; Frist zur Zustimmung = Tag vor dem Wirksamwerden. */
export function rentIncreaseContext(o: {
  greeting: string;
  names: string;
  unit: string;
  propertyName: string;
  address: string;
  oldRent: number;
  since?: Date | null; // letzte Änderung der Kaltmiete (Vertragsbeginn oder Anpassung)
  newRent: number;
  area?: number | null;
  effective: Date;
  reason: string;
  money: (x: number) => string;
}): Record<string, string> {
  const deadline = new Date(o.effective.getTime() - 86_400_000);
  return {
    "mieter.anrede": o.greeting,
    "mieter.name": o.names,
    "einheit.bezeichnung": o.unit,
    "objekt.name": o.propertyName,
    "objekt.anschrift": o.address,
    "miete.alt": o.money(o.oldRent),
    "miete.seit": o.since ? dayStr(o.since) : "",
    "miete.neu": o.money(o.newRent),
    "miete.neu_qm": o.area && o.area > 0 ? `${num2(o.newRent / o.area)} €/m²` : "",
    "erhoehung.betrag": o.money(o.newRent - o.oldRent),
    "erhoehung.prozent": o.oldRent > 0 ? `${num2(((o.newRent - o.oldRent) / o.oldRent) * 100)} %` : "",
    wirksam_ab: dayStr(o.effective),
    frist_zustimmung: dayStr(deadline),
    begruendung: o.reason,
  };
}

/** Platzhalter der NK-Anpassung (§ 560 Abs. 4 BGB). */
export function nkContext(o: { old: number; next: number; from: Date; year?: number | null; money: (x: number) => string }): Record<string, string> {
  return { "nk.alt": o.money(o.old), "nk.neu": o.money(o.next), "nk.ab": dayStr(o.from), "nk.abrechnung": o.year ? String(o.year) : "" };
}
