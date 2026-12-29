"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createPartnerMemo, type PartnerMemoState } from "@/server/actions/partner-memo";

/**
 * Entscheidungsvorlage für die Gesellschafter eines Objekts. Die Häkchen der Einheiten stehen in der Tabelle
 * und gehören über das form-Attribut zu diesem Formular (id `partner-memo-<Objekt>`).
 */
export function PartnerMemoForm({ propertyId, label }: { propertyId: string; label: string }) {
  const t = useTranslations("rentIndex");
  const [state, action, pending] = useActionState<PartnerMemoState, FormData>(createPartnerMemo, {});
  return (
    <form id={`partner-memo-${propertyId}`} action={action} className="flex flex-wrap items-center gap-2" data-testid="partner-memo-form">
      <input type="hidden" name="propertyId" value={propertyId} />
      <Button type="submit" size="sm" variant="outline" disabled={pending} data-testid="partner-memo-submit">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}
        {label}
      </Button>
      {state.documentId && (
        <a href={`/api/documents/${state.documentId}?inline=1`} target="_blank" rel="noopener noreferrer" className="text-sm underline" data-testid="partner-memo-open">
          {t("memoOpen")}
        </a>
      )}
      {state.error && <span className="text-sm text-destructive" data-testid="partner-memo-error">{state.error}</span>}
    </form>
  );
}
