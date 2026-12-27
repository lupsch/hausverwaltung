import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Reiter des Finanzbereichs; dieselben Punkte und dieselbe Reihenfolge wie im Menü. */
export const FINANCE_TABS = [
  { key: "payments", href: "/finances?tab=payments", label: "finances.tab_payments" },
  { key: "review", href: "/finances/review", label: "finances.tab_review" },
  { key: "charges", href: "/finances?tab=charges", label: "finances.tab_charges" },
  { key: "dunning", href: "/dunning", label: "nav.dunning" },
  { key: "invoices", href: "/finances?tab=invoices", label: "finances.tab_invoices" },
  { key: "recurring", href: "/finances?tab=recurring", label: "finances.tab_recurring" },
  { key: "ea", href: "/finances?tab=ea", label: "finances.tab_ea" },
  { key: "setup", href: "/finances?tab=accounts", label: "finances.setup" },
] as const;
export type FinanceTab = (typeof FINANCE_TABS)[number]["key"];

export async function FinanceTabs({ active, reviewCount, aside }: { active: FinanceTab; reviewCount?: number; aside?: React.ReactNode }) {
  const t = await getTranslations();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b">
      <nav className="flex max-w-full gap-1 overflow-x-auto overflow-y-hidden" data-testid="finance-tabs">
        {FINANCE_TABS.map((tb) => (
          <Link
            key={tb.key}
            href={tb.href}
            aria-current={tb.key === active ? "page" : undefined}
            data-testid={`finance-tab-${tb.key}`}
            className={cn(
              "-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
              tb.key === active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(tb.label)}
            {tb.key === "review" && !!reviewCount && (
              <span className="rounded-full bg-primary px-1.5 text-xs tabular-nums text-primary-foreground">{reviewCount}</span>
            )}
          </Link>
        ))}
      </nav>
      {aside}
    </div>
  );
}
