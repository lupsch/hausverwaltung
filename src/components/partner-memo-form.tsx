"use client";

import { useActionState, useRef, useState, startTransition } from "react";
import { useTranslations } from "next-intl";
import { FileText, Loader2, Mail, Pencil, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createPartnerMemo, letterPartnerMemo, type PartnerMemoState } from "@/server/actions/partner-memo";
import { ShippingFields, type ProviderInfo } from "@/components/letter-dialogs";
import { EmailCompose } from "@/components/email-compose";
import { AttachmentPicker } from "@/components/attachment-picker";
import { outboxToast } from "@/components/outbox-toast";
import type { MemoUnitView } from "@/server/partner-memo-units";

const in14 = () => new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

/** Einstellungen einer Einheit: Betrag (höchstens der mögliche), Zeitpunkt, NK-Vorauszahlung. */
function UnitRow({ u, eur }: { u: MemoUnitView; eur: (x: number) => string }) {
  const t = useTranslations("partnerMemo");
  const bestMonth = u.best?.date.slice(0, 7) ?? "";
  const [when, setWhen] = useState(bestMonth);
  const [nkNew, setNkNew] = useState(false);
  if (!u.best) return null;
  const max = u.limits.find((x) => x.month === when)?.rent ?? (when === bestMonth ? u.best.rent : null);
  return (
    <fieldset className="space-y-2 rounded-md border p-3" data-testid={`memo-unit-${u.leaseId}`}>
      <legend className="px-1 text-sm font-medium">
        {u.unit} · {u.tenant}
      </legend>
      <input type="hidden" name="leaseId" value={u.leaseId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">{t("dlgRent", { current: eur(u.current), max: max != null ? eur(max) : "–" })}</span>
          <Input
            key={when}
            name={`rent_${u.leaseId}`}
            type="number"
            step="0.01"
            min={u.current + 0.01}
            max={max ?? undefined}
            defaultValue={max ?? undefined}
            disabled={max == null}
            data-testid={`memo-rent-${u.leaseId}`}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">{t("dlgWhen")}</span>
          <select
            name={`when_${u.leaseId}`}
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
            data-testid={`memo-when-${u.leaseId}`}
          >
            {(u.limits.some((x) => x.month === bestMonth) ? u.limits : [{ month: bestMonth, rent: u.best.rent }, ...u.limits]).map((x) => (
              <option key={x.month} value={x.month}>
                {`${x.month.slice(5)}/${x.month.slice(0, 4)} · ${eur(x.rent)}${x.month === bestMonth ? ` · ${t("dlgRecommended")}` : ""}`}
              </option>
            ))}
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
export function PartnerMemoForm({
  propertyId,
  label,
  units,
  currency,
  providers,
  mails,
}: {
  propertyId: string;
  label: string;
  units: MemoUnitView[];
  currency: string;
  providers: ProviderInfo[];
  mails: { id: string; label: string; email: string }[];
}) {
  const eur = (x: number) => x.toLocaleString("de-DE", { style: "currency", currency });
  const t = useTranslations("partnerMemo");
  const tl = useTranslations("letters");
  const tRoot = useTranslations();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<MemoUnitView[]>([]);
  const [editing, setEditing] = useState(true);
  const lastFd = useRef<FormData | null>(null);
  const tab = useRef<Window | null>(null);
  const [state, action, pending] = useActionState<PartnerMemoState, FormData>(async (prev, fd) => {
    const r = await createPartnerMemo(prev, fd);
    // PDF sofort öffnen: das Fenster wurde beim Klick geöffnet (sonst blockiert der Browser es)
    if (r.ok && r.documentId) {
      if (tab.current) tab.current.location.href = `/api/documents/${r.documentId}?inline=1`;
      setEditing(false);
    } else tab.current?.close();
    tab.current = null;
    return r;
  }, {});
  const [sendState, sendAction, sending] = useActionState<PartnerMemoState, FormData>(async (prev, fd) => {
    const r = await letterPartnerMemo(prev, fd);
    if (r.ok) {
      outboxToast(tRoot, r.notice as never, tl("sent"));
      if (r.info) toast.warning(r.info);
    }
    return r;
  }, {});
  const [provider, setProvider] = useState("");

  const openDialog = () => {
    const ids = new Set(
      [...document.querySelectorAll<HTMLInputElement>(`input[data-memo-property="${propertyId}"]:checked`)].map((i) => i.value),
    );
    setPicked(units.filter((u) => ids.has(u.leaseId)));
    setEditing(true);
    setOpen(true);
  };

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="partner-memo-form">
      <Button type="button" size="sm" variant="outline" onClick={openDialog} data-testid="partner-memo-submit">
        <FileText className="size-4" />
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
          </DialogHeader>
          {picked.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="partner-memo-none">{t("dlgNone")}</p>
          ) : (
            <>
              <form
                // kein automatisches Zurücksetzen nach einer Fehlermeldung: Eingaben bleiben stehen
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  lastFd.current = fd;
                  tab.current = window.open("about:blank", "_blank");
                  startTransition(() => action(fd));
                }}
                className={editing ? "space-y-4" : "hidden"}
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
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="showPath" className="size-4" data-testid="partner-memo-path" />
                    {t("dlgPath")}
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="consent" defaultChecked className="size-4" data-testid="partner-memo-consent" />
                    {t("dlgConsent")}
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="save" className="size-4" data-testid="partner-memo-save" />
                    {t("dlgSave")}
                  </label>
                </div>
                {state.error && <p className="text-sm text-destructive" data-testid="partner-memo-error">{state.error}</p>}
                <DialogFooter>
                  <Button type="submit" disabled={pending} data-testid="partner-memo-create">
                    {pending ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}
                    {t("dlgCreate")}
                  </Button>
                </DialogFooter>
              </form>
              {!editing && state.documentId && (
                <div className="space-y-4" data-testid="partner-memo-done">
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <a href={`/api/documents/${state.documentId}?inline=1`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline" data-testid="partner-memo-open">
                      <FileText className="size-4" />
                      {state.name}
                    </a>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)} data-testid="partner-memo-edit">
                      <Pencil className="size-4" />
                      {t("dlgEdit")}
                    </Button>
                  </div>
                  <section className="space-y-2">
                    <h3 className="text-sm font-medium">{t("dlgByLetter")}</h3>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const fd = new FormData();
                        lastFd.current?.forEach((v, k) => fd.append(k, v));
                        new FormData(e.currentTarget).forEach((v, k) => { if (k !== "propertyId") fd.append(k, v); });
                        startTransition(() => sendAction(fd));
                      }}
                      className="space-y-2"
                      data-testid="partner-memo-letter"
                    >
                      <input type="hidden" name="documentId" value={state.documentId} />
                      <input type="hidden" name="propertyId" value={propertyId} />
                      <AttachmentPicker docs={[]} pdfOnly label={tl("attachments")} />
                      <ShippingFields providers={providers} allowNone={false} onProvider={setProvider} priceKind="memo" />
                      {sendState.error && <p className="text-sm text-destructive" data-testid="partner-memo-letter-error">{sendState.error}</p>}
                      {sendState.ok && <p className="text-sm text-muted-foreground" data-testid="partner-memo-letter-ok">{t("dlgLettersSent", { n: sendState.sent ?? 0 })}</p>}
                      {providers.length > 0 && (
                        <div className="flex justify-end">
                          <Button type="submit" size="sm" disabled={sending || !provider || !!sendState.ok} data-testid="partner-memo-letter-send">
                            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                            {t("dlgSendLetters")}
                          </Button>
                        </div>
                      )}
                    </form>
                  </section>
                  <section className="space-y-2">
                    <h3 className="text-sm font-medium">{t("dlgByMail")}</h3>
                    <EmailCompose
                      trigger={
                        <Button type="button" size="sm" variant="outline" data-testid="partner-memo-mail">
                          <Mail className="size-4" />
                          {t("dlgWriteMail")}
                        </Button>
                      }
                      triggerLabel={t("dlgWriteMail")}
                      persons={mails}
                      documents={[]}
                      templates={[]}
                      defaultTo={mails.map((x) => x.email).join(", ")}
                      defaultSubject={state.subject}
                      defaultAttach={[{ id: state.documentId, name: state.name ?? "" }]}
                    />
                  </section>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
