// Darlehen: Annuitäten- oder endfälliges Darlehen, Zins und Tilgung je Kalenderjahr.
// Monatlich nachschüssig: erste Rate im Monat nach der Auszahlung, Zins = Restschuld × Satz / 12.

export type LoanLike = {
  amount: unknown; // Darlehensbetrag
  interestRate: unknown; // Sollzins % p. a.
  monthlyPayment: unknown; // Rate (Zins + Tilgung) pro Monat; 0 = endfällig (nur Zins)
  startDate: Date; // Auszahlung
};

export type LoanYear = { interest: number; principal: number; balanceEnd: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Zahlungsplan bis einschließlich Monat (0–11); meldet jede Rate und liefert die Restschuld danach. */
function schedule(loan: LoanLike, year: number, month: number, each?: (y: number, interest: number, principal: number) => void): number {
  const rate = Number(loan.interestRate) / 100 / 12;
  const pay = Number(loan.monthlyPayment);
  let balance = Number(loan.amount);
  const first = loan.startDate.getUTCFullYear() * 12 + loan.startDate.getUTCMonth() + 1;
  for (let n = first; n <= year * 12 + month && balance > 0.005; n++) {
    const i = r2(balance * rate);
    const p = pay > 0 ? Math.min(balance, r2(pay - i)) : 0;
    if (pay > 0 && p <= 0) throw new Error("Rate deckt den Zins nicht");
    balance = r2(balance - p);
    each?.(Math.floor(n / 12), i, p);
  }
  return balance;
}

/** Zins, Tilgung und Restschuld zum Jahresende für ein Kalenderjahr. */
export function loanYear(loan: LoanLike, year: number): LoanYear {
  let interest = 0;
  let principal = 0;
  const balance = schedule(loan, year, 11, (y, i, p) => {
    if (y !== year) return;
    interest += i;
    principal += p;
  });
  // Auszahlung im Dezember: erste Rate erst im Folgejahr
  const first = loan.startDate.getUTCFullYear();
  if (year < first) return { interest: 0, principal: 0, balanceEnd: 0 };
  return { interest: r2(interest), principal: r2(principal), balanceEnd: r2(balance) };
}

/** Gebuchter Bankumsatz eines Darlehens. */
export type LoanBooking = { date: Date; interest: unknown; principal: unknown };
export type TrackedLoan = LoanLike & { knownBalance?: unknown; knownBalanceDate?: Date | null; payments: LoanBooking[] };

/** Formel, wenn die Rate den Zins nicht deckt (z. B. per API angelegt): ohne Tilgung statt Fehler. */
const safe = <T>(loan: LoanLike, f: (l: LoanLike) => T): T => {
  try {
    return f(loan);
  } catch {
    return f({ ...loan, monthlyPayment: 0 });
  }
};

/**
 * Tatsächliche Restschuld zu einem Zeitpunkt. Ausgangspunkt ist die Restschuld laut Bank, sonst der Darlehensbetrag;
 * beginnen die Buchungen erst später, die Restschuld laut Zahlungsplan vor der ersten Buchung. Davon gehen alle
 * gebuchten Tilgungen ab, auch Sondertilgungen.
 */
export function loanBalance(loan: TrackedLoan, at: Date): number {
  const repaid = (after: Date | null, until: Date) =>
    loan.payments.filter((p) => (!after || p.date > after) && p.date <= until).reduce((s, p) => s + Number(p.principal), 0);
  if (loan.knownBalance != null && loan.knownBalanceDate) {
    const from = loan.knownBalanceDate;
    if (loan.payments.length) return r2(Number(loan.knownBalance) + (at >= from ? -repaid(from, at) : repaid(at, from)));
    // ohne Buchungen ab dem bekannten Stand nach Plan weiter
    return safe({ ...loan, ...(at >= from ? { amount: loan.knownBalance, startDate: from } : {}) }, (l) => schedule(l, at.getUTCFullYear(), at.getUTCMonth()));
  }
  // Auszahlungen zählen nicht: der Betrag steht schon im Darlehen
  const booked = loan.payments.filter((p) => Number(p.interest) || Number(p.principal));
  if (!booked.length) return safe(loan, (l) => schedule(l, at.getUTCFullYear(), at.getUTCMonth()));
  const first = new Date(Math.min(...booked.map((p) => +p.date)));
  if (at < first) return safe(loan, (l) => schedule(l, at.getUTCFullYear(), at.getUTCMonth()));
  return r2(safe(loan, (l) => schedule(l, first.getUTCFullYear(), first.getUTCMonth() - 1)) - repaid(null, at));
}

/**
 * Kalenderjahr eines Darlehens: ab der ersten Buchung Ist-Werte, davor bzw. ganz ohne Buchungen nach Zahlungsplan.
 * Im Jahr der ersten Buchung zählen die Monate davor nach Plan mit, bei bekannter Restschuld nur bis zu deren Stand.
 */
export function loanActualYear(loan: TrackedLoan, year: number): LoanYear {
  const booked = loan.payments.filter((p) => Number(p.interest) || Number(p.principal));
  const plan = safe(loan, (l) => loanYear(l, year));
  if (year < loan.startDate.getUTCFullYear()) return plan;
  const balanceEnd = loanBalance(loan, new Date(Date.UTC(year + 1, 0, 1) - 1));
  if (!booked.length || year < Math.min(...booked.map((p) => p.date.getUTCFullYear()))) {
    const known = loan.knownBalance != null && loan.knownBalanceDate && year > loan.knownBalanceDate.getUTCFullYear()
      ? safe({ ...loan, amount: loan.knownBalance, startDate: loan.knownBalanceDate }, (l) => loanYear(l, year)) : plan;
    return { ...known, balanceEnd };
  }
  const own = booked.filter((p) => p.date.getUTCFullYear() === year);
  const first = new Date(Math.min(...booked.map((p) => +p.date)));
  const before = { interest: 0, principal: 0 };
  if (first.getUTCFullYear() === year) {
    const known = loan.knownBalance != null && loan.knownBalanceDate && loan.knownBalanceDate < first ? loan.knownBalanceDate : null;
    const month = Math.min(first.getUTCMonth() - 1, known ? (known.getUTCFullYear() - year) * 12 + known.getUTCMonth() : 11);
    safe(loan, (l) => {
      Object.assign(before, { interest: 0, principal: 0 });
      return schedule(l, year, month, (y, i, p) => {
        if (y !== year) return;
        before.interest += i;
        before.principal += p;
      });
    });
  }
  const sum = (k: "interest" | "principal") => r2(before[k] + own.reduce((s, p) => s + Number(p[k]), 0));
  return { interest: sum("interest"), principal: sum("principal"), balanceEnd };
}

/** Monatsrate aus anfänglicher Tilgung: Betrag × (Zins + Tilgung) / 12. */
export function annuityFromInitialRepayment(amount: number, interestPct: number, repaymentPct: number): number {
  return r2((amount * (interestPct + repaymentPct)) / 100 / 12);
}

/** Kaufpreisrente: gezahlte Rente eines Jahres in Zinsanteil (Ertragsanteil %) und Tilgung. */
export function annuityYear(paid: number, sharePct: unknown): { interest: number; principal: number } {
  const interest = r2((paid * Number(sharePct)) / 100);
  return { interest, principal: r2(paid - interest) };
}
