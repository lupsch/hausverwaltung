import type { Prisma } from "@prisma/client";
import type { SortState } from "@/lib/data-table";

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

// Sortierbare Spalten → Prisma-Sortierung (auf dem Server, über alle Seiten)
const PAYMENT_ORDER: Record<string, (dir: "asc" | "desc") => Prisma.PaymentOrderByWithRelationInput> = {
  date: (dir) => ({ date: dir }),
  account: (dir) => ({ account: { name: dir } }),
  counterparty: (dir) => ({ counterparty: { sort: dir, nulls: "last" } }),
  reference: (dir) => ({ reference: { sort: dir, nulls: "last" } }),
  amount: (dir) => ({ amount: dir }),
};

/** Reihenfolge der Umsatzliste; Standard und bei unbekannter Spalte: neueste zuerst. */
export function paymentOrder(sort: SortState | null | undefined): Prisma.PaymentOrderByWithRelationInput[] {
  const by = sort && Object.hasOwn(PAYMENT_ORDER, sort.col) ? PAYMENT_ORDER[sort.col](sort.dir) : PAYMENT_ORDER.date("desc");
  return [by, { date: "desc" }, { id: "asc" }];
}

// Umsatzliste als PDF: Spaltenbreiten in mm
const DATE = 21;
const AMOUNT = 27;
const IBAN = 44;
// Anteile am übrigen Platz
const SHARE: Record<Exclude<PaymentColumn, "iban">, number> = { account: 38, counterparty: 52, reference: 62, note: 45, booked: 60, documents: 40 };

/** Spaltenbreiten in mm, zusammen so breit wie die Seite. */
export function transactionCols(cols: PaymentColumn[], width: number): { w: number; align?: "right" }[] {
  const free = width - DATE - AMOUNT - (cols.includes("iban") ? IBAN : 0);
  const sum = cols.reduce((s, c) => s + (c === "iban" ? 0 : SHARE[c]), 0);
  // ohne breite Spalte nimmt der Betrag den Rest
  return [{ w: DATE }, ...cols.map((c) => ({ w: c === "iban" ? IBAN : (SHARE[c] * free) / sum })), { w: sum ? AMOUNT : AMOUNT + free, align: "right" }];
}
