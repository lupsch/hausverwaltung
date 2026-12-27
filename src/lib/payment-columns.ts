/** Wählbare Spalten der Umsatzliste; Datum, Betrag und Aktionen sind immer da. Auswahl je Browser im Cookie. */
export const PAYMENT_COLUMNS = ["account", "counterparty", "iban", "reference", "note", "booked", "documents"] as const;
export type PaymentColumn = (typeof PAYMENT_COLUMNS)[number];
export const PAYMENT_COLUMNS_COOKIE = "payCols";

export function paymentColumns(cookie: string | undefined, manyAccounts: boolean): Set<PaymentColumn> {
  if (cookie === undefined) {
    return new Set<PaymentColumn>([...(manyAccounts ? (["account"] as const) : []), "counterparty", "reference", "booked"]);
  }
  return new Set(cookie.split(",").filter((c): c is PaymentColumn => (PAYMENT_COLUMNS as readonly string[]).includes(c)));
}
