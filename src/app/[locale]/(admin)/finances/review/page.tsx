import { getTranslations } from "next-intl/server";
import { requireRole, WRITE_ROLES } from "@/lib/rbac";
import { ReviewWorkspace } from "@/components/review-workspace";
import { BankSyncAll } from "@/components/bank-sync-all";
import { FinanceTabs } from "@/components/finance-tabs";
import { reviewSelection } from "@/server/review-selection";
import { getLocale } from "next-intl/server";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { REVIEW_VIEWS, reviewList, reviewViewOf, type ReviewView } from "@/server/payment-review";

/** Umsatz-Assistent: links die Umsätze mit Status, rechts der gewählte Umsatz mit seiner Zuordnung. */
export default async function PaymentReviewPage({ searchParams }: { searchParams: Promise<{ view?: string; id?: string }> }) {
  const user = await requireRole(WRITE_ROLES);
  const sp = await searchParams;
  const t = await getTranslations();
  const locale = await getLocale();
  const currency = await getTenantCurrency(user.tenantId);
  const view: ReviewView = (REVIEW_VIEWS as readonly string[]).includes(sp.view ?? "") ? (sp.view as ReviewView) : ((sp.id ? await reviewViewOf(user.tenantId, sp.id) : null) ?? "open");
  const { counts, items } = await reviewList(user.tenantId, view, sp.id);
  const { list, selected } = await reviewSelection(user.tenantId, items, sp.id);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("finances.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("finances.subtitle")}</p>
        </div>
        <BankSyncAll tenantId={user.tenantId} />
      </div>
      <FinanceTabs active="review" reviewCount={counts.open} />
      <ReviewWorkspace
        view={view}
        counts={counts}
        items={list}
        locale={locale}
        currency={currency}
        selected={selected}
      />
    </div>
  );
}
