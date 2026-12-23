// Handwerker: Zuordnung der Bankbuchungen über den Namen, unter dem er in den Buchungen steht.

/** Suchbegriffe aus „Name in Bankbuchungen“ (kommagetrennt); zu kurze Begriffe entfallen. */
export function bankTerms(bankName: string | null | undefined): string[] {
  return [
    ...new Set(
      (bankName ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length >= 3),
    ),
  ];
}

/** Passt eine Buchung zu einem der Begriffe (Gegenpartei oder Buchungstext, ohne Groß-/Kleinschreibung)? */
export function matchesTerms(
  p: { counterparty: string | null; note: string | null; reference: string | null },
  terms: string[],
): boolean {
  const hay = [p.counterparty, p.note, p.reference].filter(Boolean).join("\n").toLowerCase();
  return terms.some((t) => hay.includes(t.toLowerCase()));
}

/** Ausgaben minus Erstattungen, auf den Cent. */
export function paymentBalance(ps: { amount: number; direction: string }[]): number {
  return Math.round(ps.reduce((s, p) => s + (p.direction === "AUSGANG" ? p.amount : -p.amount), 0) * 100) / 100;
}

type DoneMeasure = { contractorId: string; title: string; startDate: Date; endDate: Date | null; sum: number };

/** Je Handwerker: Anzahl und Summe seiner Maßnahmen, letztes Datum; Titel neueste zuerst. */
export function contractorSummary(measures: DoneMeasure[]): Map<string, { count: number; sum: number; last: Date; titles: string[] }> {
  const out = new Map<string, { count: number; sum: number; last: Date; titles: string[] }>();
  const at = (m: DoneMeasure) => m.endDate ?? m.startDate;
  for (const m of [...measures].sort((a, b) => +at(b) - +at(a))) {
    const d = out.get(m.contractorId) ?? { count: 0, sum: 0, last: at(m), titles: [] };
    d.count++;
    d.sum = Math.round((d.sum + m.sum) * 100) / 100;
    d.titles.push(m.title);
    out.set(m.contractorId, d);
  }
  return out;
}
