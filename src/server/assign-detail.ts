import "server-only";
import type { Prisma } from "@prisma/client";
import { getLocale, getTranslations } from "next-intl/server";
import { money, date } from "@/lib/format";
import { getDateLocale } from "@/lib/date-locale";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { billingPeriod, billingYearOf, serviceShare } from "@/lib/billing-period";
import { accountLabel, numbered } from "@/lib/cost-account";
import { placeLabel } from "@/lib/building-address";
import { loadCostTypes } from "@/server/cost-types";
import { costTypeLabels } from "@/server/cost-type-label";

// Ausführliche Zuordnung einer Bankbuchung: je Teil Ziel, Konto, Objekt/Wohnung, Schlüssel,
// Leistungszeitraum und Abrechnungszeitraum (mit Prozent, wenn auf mehrere verteilt).

const DETAIL_ENTRY = {
  select: {
    id: true, type: true, year: true, amount: true, method: true, umlagefaehig: true, serviceStart: true, serviceEnd: true, propertyId: true,
    account: { select: { id: true, number: true, name: true } }, key: { select: { name: true } },
    building: { select: { name: true } }, property: { select: { name: true, billingStartMonth: true } }, unitShares: { select: { unit: { select: { label: true } } } },
  },
} as const;
const DETAIL_CHARGE = {
  select: {
    type: true, period: true,
    lease: { select: { id: true, unit: { select: { label: true } }, renters: { select: { person: { select: { firstName: true, lastName: true } } } } } },
  },
} as const;

/** Was eine Buchung für die ausführliche Zuordnung mitladen muss. */
export const DETAIL_INCLUDE = {
  charge: DETAIL_CHARGE,
  splits: { select: { amount: true, charge: DETAIL_CHARGE } },
  costEntry: DETAIL_ENTRY,
  costBookings: { select: { amount: true, costEntry: DETAIL_ENTRY }, orderBy: [{ amount: "desc" }, { id: "asc" }] },
  measureCosts: { select: { amount: true, measure: { select: { title: true } } } },
  partnerEntry: { select: { type: true, partner: { select: { person: { select: { firstName: true, lastName: true } } } } } },
  loanPayment: { select: { interest: true, principal: true, loan: { select: { lender: true, accountNo: true, propertyId: true, property: { select: { name: true } } } } } },
  transferAccount: { select: { name: true } },
} satisfies Prisma.PaymentInclude;

type DetailRow = Prisma.PaymentGetPayload<{ include: typeof DETAIL_INCLUDE }>;
type Entry = NonNullable<DetailRow["costEntry"]>;

export type DetailLine = {
  /** rent | cost | measure | loan | partner | transfer */
  kind: string;
  title: string;
  amount: string;
  /** Objekt, Wohnung, Schlüssel, umlagefähig … */
  facts: string[];
  /** Leistungszeitraum */
  service?: string;
  /** Abrechnungszeiträume; mehrere nur bei Verteilung, dann mit Prozent und Betrag */
  periods: { label: string; text: string; href: string }[];
  href?: string;
};

/** Filter „Zuordnung“ in den Kontobewegungen. */
export const ASSIGN_KINDS = ["rent", "cost", "measure", "loan", "partner", "transfer", "none"] as const;
export type AssignKind = (typeof ASSIGN_KINDS)[number];

export function assignWhere(kind: string | undefined, year: string | undefined): Prisma.PaymentWhereInput {
  const and: Prisma.PaymentWhereInput[] = [];
  const cost: Prisma.PaymentWhereInput = { OR: [{ costEntry: { isNot: null } }, { costBookings: { some: {} } }] };
  if (kind === "rent") and.push({ OR: [{ chargeId: { not: null } }, { splits: { some: { chargeId: { not: null } } } }] });
  if (kind === "cost") and.push(cost);
  if (kind === "measure") and.push({ measureCosts: { some: {} } });
  if (kind === "loan") and.push({ loanPayment: { isNot: null } });
  if (kind === "partner") and.push({ partnerEntry: { isNot: null } });
  if (kind === "transfer") and.push({ transferAccountId: { not: null } });
  if (kind === "none")
    and.push({
      chargeId: null, splits: { none: { chargeId: { not: null } } }, costEntry: { is: null }, costBookings: { none: {} },
      measureCosts: { none: {} }, loanPayment: { is: null }, partnerEntry: { is: null }, transferAccountId: null,
    });
  const y = Number(year);
  if (Number.isInteger(y) && y > 1990) {
    // Abrechnungsjahr wie in der Abrechnung: ohne Leistungszeitraum das Jahr der Kostenposition, sonst Überschneidung mit dem Jahr
    const entry: Prisma.CostEntryWhereInput = {
      OR: [{ serviceStart: null, year: y }, { serviceStart: { lte: new Date(Date.UTC(y, 11, 31)) }, serviceEnd: { gte: new Date(Date.UTC(y, 0, 1)) } }],
    };
    and.push({ OR: [{ costEntry: entry }, { costBookings: { some: { costEntry: entry } } }] });
  }
  return and.length ? { AND: and } : {};
}

/** Baut die ausführliche Zuordnung; einmal je Seite laden, dann je Buchung aufrufen. */
export async function detailFormatter(tenantId: string, lang?: string) {
  const locale = lang ?? (await getLocale());
  const [t, costLabel, types] = await Promise.all([getTranslations({ locale }), costTypeLabels(tenantId, locale), loadCostTypes(tenantId)]);
  const typeNumber = new Map(types.map((x) => [x.type as string, x.number]));
  const [df, currency] = await Promise.all([getDateLocale(locale), getTenantCurrency(tenantId)]);
  const m = (x: number) => money(x, locale, currency);
  const month = (d: Date) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(d);
  const person = (x: { firstName: string | null; lastName: string }) => [x.firstName, x.lastName].filter(Boolean).join(" ");
  const cents = (n: number) => Math.round(n * 100) / 100;

  const chargeLine = (c: NonNullable<DetailRow["charge"]>, amount: number): DetailLine => ({
    kind: "rent",
    title: `${t(`chargeType.${c.type}`)} ${month(c.period)}`,
    amount: m(amount),
    facts: c.lease ? [c.lease.unit.label, c.lease.renters.map((r) => person(r.person)).join(", ")].filter(Boolean) : [],
    periods: [],
    href: c.lease ? `/leases/${c.lease.id}?tab=payments` : undefined,
  });

  const periodsOf = (c: Entry, amount: number): DetailLine["periods"] => {
    const start = c.property.billingStartMonth;
    const link = (y: number) => `/statements?propertyId=${c.propertyId}&year=${y}`;
    const one = (y: number) => [{ label: `${t("assign.nkPeriod")} ${billingPeriod(y, start).label}`, text: "", href: link(y) }];
    if (!c.serviceStart || !c.serviceEnd) return one(c.year);
    const first = billingYearOf(c.serviceStart, start);
    const last = billingYearOf(c.serviceEnd, start);
    if (first === last) return one(first);
    const rows = [];
    for (let y = first; y <= last; y++) {
      const s = serviceShare(c.serviceStart, c.serviceEnd, billingPeriod(y, start));
      if (s.days) rows.push({ y, s });
    }
    return rows.map(({ y, s }) => ({
      label: `${t("assign.nkPeriod")} ${billingPeriod(y, start).label}`,
      text: `${(s.fraction * 100).toLocaleString(locale, { maximumFractionDigits: 1 })} % · ${s.text} · ${m(cents(amount * s.fraction))}`,
      href: link(y),
    }));
  };

  // Konto in der E/A-Übersicht: Objekt, Jahr der Zahlung, Gruppe Konto bzw. Kostenart
  const eaHref = (c: Entry, year: number) =>
    `/finances?tab=ea&prop=${c.propertyId}&y=${year}&g=${encodeURIComponent(c.account ? `acc:${c.account.id}` : `type:${c.type}`)}#ea-journal`;

  const costLine = (c: Entry, amount: number, year: number): DetailLine => {
    const method = c.method === "KEY" && c.key ? c.key.name : t(`allocationMethod.${c.method}`);
    const units = c.method === "CUSTOM" ? c.unitShares.map((u) => u.unit.label).join(", ") : "";
    return {
      kind: "cost",
      title: c.account ? accountLabel(c.account) : numbered(typeNumber.get(c.type), costLabel(c.type)),
      amount: m(amount),
      facts: [placeLabel(c), units, `${t("assign.key")}: ${method}`, t(c.umlagefaehig ? "review.umlageYes" : "review.umlageNo")].filter(Boolean),
      service: c.serviceStart && c.serviceEnd ? `${t("assign.service")}: ${date(c.serviceStart, df)} – ${date(c.serviceEnd, df)}` : undefined,
      periods: periodsOf(c, amount),
      href: eaHref(c, year),
    };
  };

  return (p: DetailRow): DetailLine[] => {
    const sign = p.direction === "EINGANG" ? -1 : 1;
    const out: DetailLine[] = [];
    if (p.charge) out.push(chargeLine(p.charge, Number(p.amount)));
    for (const s of p.splits) if (s.charge) out.push(chargeLine(s.charge, Number(s.amount)));
    const entries = [
      ...(p.costEntry ? [{ c: p.costEntry, amount: Number(p.costEntry.amount) }] : []),
      ...p.costBookings.filter((b) => b.costEntry.id !== p.costEntry?.id).map((b) => ({ c: b.costEntry, amount: Number(b.amount) })),
    ];
    for (const { c, amount } of entries) out.push(costLine(c, cents(amount * sign), p.date.getUTCFullYear()));
    for (const x of p.measureCosts) out.push({ kind: "measure", title: `${t("review.measure")}: ${x.measure.title}`, amount: m(cents(Number(x.amount) * sign)), facts: [], periods: [] });
    // Zins steht als Kosten darüber; hier die ergebnisneutrale Tilgung bzw. Auszahlung
    if (p.loanPayment && (sign < 0 || Number(p.loanPayment.principal)))
      out.push({
        kind: "loan", title: `${[p.loanPayment.loan.accountNo, t(sign < 0 ? "review.loanPayout" : "review.principal")].filter(Boolean).join(" ")} · ${p.loanPayment.loan.lender}`,
        amount: m(sign < 0 ? Number(p.amount) : Number(p.loanPayment.principal)), facts: [p.loanPayment.loan.property.name], periods: [], href: `/properties/${p.loanPayment.loan.propertyId}`,
      });
    if (p.partnerEntry)
      out.push({ kind: "partner", title: `${t(`partners.type.${p.partnerEntry.type}`)} · ${person(p.partnerEntry.partner.person)}`, amount: m(Number(p.amount)), facts: [], periods: [] });
    if (p.transferAccount) out.push({ kind: "transfer", title: `${t("review.transfer")}: ${p.transferAccount.name}`, amount: m(Number(p.amount)), facts: [], periods: [] });
    return out;
  };
}
