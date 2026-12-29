// Teilbeträge eines Bankumsatzes auf Maßnahmen. Ausgang = Kosten (positiv), Eingang = Gutschrift (negativ).

const cents = (n: number) => Math.round(n * 100) / 100;

type Booking = { amount: unknown; direction: string; measureCosts: { amount: unknown }[] };

/** Betrag des Umsatzes mit Vorzeichen, der noch keiner Maßnahme zugeordnet ist. */
export function measureRest(p: Booking): number {
  const total = Number(p.amount) * (p.direction === "EINGANG" ? -1 : 1);
  return cents(total - p.measureCosts.reduce((s, c) => s + Number(c.amount), 0));
}

/** Zuzuordnender Betrag mit Vorzeichen; ohne Eingabe der ganze Rest, null, wenn er nicht hineinpasst. */
export function measurePart(p: Booking, input: number | null): number | null {
  const rest = measureRest(p);
  const sign = p.direction === "EINGANG" ? -1 : 1;
  const left = rest * sign;
  const part = input == null ? left : cents(Math.abs(input));
  if (!(part >= 0.005) || part > left + 0.004) return null;
  return cents(part * sign);
}
