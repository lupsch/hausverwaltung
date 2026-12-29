"use client";

import { useActionState, useState, startTransition } from "react";
import { useTranslations } from "next-intl";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createPartnerMemo, type PartnerMemoState } from "@/server/actions/partner-memo";
import type { MemoUnitView } from "@/server/partner-memo-units";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC" });
const in14 = () => new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

/** Einstellungen einer Einheit: Betrag (höchstens der mögliche), Zeitpunkt, NK-Vorauszahlung. */
function UnitRow({ u, eur }: { u: MemoUnitView; eur: (x: number) => string }) {
  const t = useTranslations("partnerMemo");
  const differs = !!u.best && !!u.now && u.best.date !== u.now.date;
  const [when, setWhen] = useState<"best" | "now">("best");
  const [nkNew, setNkNew] = useState(false);
  const opt = when === "now" ? u.now : u.best;
  if (!opt) return null;
  return (
    <fieldset className="space-y-2 rounded-md border p-3" data-testid={`memo-unit-${u.leaseId}`}>
      <legend className="px-1 text-sm font-medium">
        {u.unit} · {u.tenant}
      </legend>
      <input type="hidden" name="leaseId" value={u.leaseId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">{t("dlgRent", { current: eur(u.current), max: eur(opt.rent) })}</span>
          <Input
            key={when}
            name={`rent_${u.leaseId}`}
            type="number"
            step="0.01"
            min={u.current + 0.01}
            max={opt.rent}
            defaultValue={opt.rent}
            data-testid={`memo-rent-${u.leaseId}`}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">{t("dlgWhen")}</span>
          <select
            name={`when_${u.leaseId}`}
            value={when}
            onChange={(e) => setWhen(e.target.value as "best" | "now")}
            disabled={!differs}
            className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
            data-testid={`memo-when-${u.leaseId}`}
          >
            <option value="best">{t("dlgBest", { date: day(u.best!.date) })}</option>
            {differs && <option value="now">{t("dlgNow", { date: day(u.now!.date) })}</option>}
          </select>
        </label>
      </div>
      {u.nkSuggest != null && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={nkNew} onChange={(e) => setNkNew(e.target.checked)} className="size-4" data-testid={`memo-nk-on-${u.leaseId}`} />
            {t("dlgNk", { current: eur(u.nkCurrent) })}
          </label>
          {nkNew && (
            <Input name={`nk_${u.leaseId}`} type="number" step="0.01" min={0} defaultValue={u.nkSuggest} className="w-32" data-testid={`memo-nk-${u.leaseId}`} />
          )}
        </div>
      )}
    </fieldset>
  );
}

/**
 * Entscheidungsvorlage für die Gesellschafter eines Objekts. Die Häkchen der Einheiten stehen in der Tabelle
 * (data-memo-property); der Dialog fragt je gewählter Einheit Betrag, Zeitpunkt und NK ab.
 */
export function PartnerMemoForm({ propertyId, label, units, currency }: { propertyId: string; label: string; units: MemoUnitView[]; currency: string }) {
  const eur = (x: number) => x.toLocaleString("de-DE", { style: "currency", currency });
  const t = useTranslations("partnerMemo");
  const tr = useTranslations("rentIndex");
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<MemoUnitView[]>([]);
  const [state, action, pending] = useActionState<PartnerMemoState, FormData>(async (prev, fd) => {
    const r = await createPartnerMemo(prev, fd);
    if (r.ok) setOpen(false);
    return r;
  }, {});

  const openDialog = () => {
    const ids = new Set(
      [...document.querySelectorAll<HTMLInputElement>(`input[data-memo-property="${propertyId}"]:checked`)].map((i) => i.value),
    );
    setPicked(units.filter((u) => ids.has(u.leaseId)));
    setOpen(true);
  };

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="partner-memo-form">
      <Button type="button" size="sm" variant="outline" onClick={openDialog} data-testid="partner-memo-submit">
        <FileText className="size-4" />
        {label}
      </Button>
      {state.documentId && !open && (
        <a href={`/api/documents/${state.documentId}?inline=1`} target="_blank" rel="noopener noreferrer" className="text-sm underline" data-testid="partner-memo-open">
          {tr("memoOpen")}
        </a>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
          </DialogHeader>
          {picked.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="partner-memo-none">{t("dlgNone")}</p>
          ) : (
            <form
              // kein automatisches Zurücksetzen nach einer Fehlermeldung: Eingaben bleiben stehen
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                startTransition(() => action(fd));
              }}
              className="space-y-4"
              data-testid="partner-memo-dialog"
            >
              <input type="hidden" name="propertyId" value={propertyId} />
              {picked.map((u) => (
                <UnitRow key={u.leaseId} u={u} eur={eur} />
              ))}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm">
                  <span className="text-muted-foreground">{t("dlgDeadline")}</span>
                  <Input name="deadline" type="date" defaultValue={in14()} data-testid="partner-memo-deadline" />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="text-muted-foreground">{t("dlgNote")}</span>
                <textarea name="note" rows={3} className="w-full rounded-md border bg-transparent px-3 py-2 text-sm" data-testid="partner-memo-note" />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="showPath" className="size-4" data-testid="partner-memo-path" />
                {t("dlgPath")}
              </label>
              {state.error && <p className="text-sm text-destructive" data-testid="partner-memo-error">{state.error}</p>}
              <DialogFooter>
                <Button type="submit" disabled={pending} data-testid="partner-memo-create">
                  {pending ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}
                  {t("dlgCreate")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
