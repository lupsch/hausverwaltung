"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, QrCode, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CrudDialog } from "@/components/crud-dialog";
import { markInvoicePaid } from "@/server/actions/invoices";

const FIELD = "flex h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30";
type Opt = { value: string; label: string };

/** Überweisungsträger: Empfänger, IBAN, Betrag, Verwendungszweck (zum Kopieren) und QR-Code (GiroCode). */
export function InvoiceQr({ svg, title, slip }: { svg: string; title: string; slip: { label: string; value: string; mono?: boolean }[] }) {
  const t = useTranslations("invoices");
  const [copied, setCopied] = useState("");
  const copy = (k: string, v: string) => {
    void navigator.clipboard?.writeText(v).then(() => setCopied(k));
  };
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="ghost" size="icon" className="size-8" title={t("slip")} aria-label={t("slip")} data-testid="inv-qr" />}>
        <QrCode className="size-4" />
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <dl className="divide-y rounded-lg border text-sm" data-testid="inv-slip">
            {slip.filter((x) => x.value).map((x) => (
              <div key={x.label} className="flex items-center gap-2 px-3 py-2">
                <dt className="w-32 shrink-0 text-xs text-muted-foreground">{x.label}</dt>
                <dd className={x.mono ? "min-w-0 flex-1 break-all font-mono" : "min-w-0 flex-1 break-words font-medium"}>{x.value}</dd>
                <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" title={t("copy")} aria-label={t("copy")} onClick={() => copy(x.label, x.value)}>
                  {copied === x.label ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                </Button>
              </div>
            ))}
          </dl>
          <div className="space-y-2 text-center">
            <div className="rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="text-xs text-muted-foreground">{t("qrHint")}</p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** „Bezahlt …“: mit einer Kontobewegung verbinden, von Hand (bar/anderes Konto), privat ausgelegt oder ohne Zahlung erledigt. */
export function InvoicePaid({ id, title, amount, date, payments, accounts, partners, costAccounts, account }: {
  id: string; title: string; amount: string; date: string; payments: Opt[]; accounts: Opt[]; partners: Opt[]; costAccounts: Opt[]; account: string;
}) {
  const t = useTranslations("invoices");
  type Mode = "payment" | "account" | "partner" | "done";
  const modes: Mode[] = [...(payments.length ? (["payment"] as const) : []), "account", ...(partners.length ? (["partner"] as const) : []), "done"];
  const [mode, setMode] = useState<Mode>(modes[0]);
  return (
    <CrudDialog
      trigger={<Button size="sm" variant="outline" className="h-8 px-2 text-xs" data-testid="inv-paid"><Wallet className="size-3.5" />{t("paid")}</Button>}
      title={`${t("paid")} – ${title}`}
      action={markInvoicePaid}
      submitLabel={t("save")}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="mode" value={mode} />
      <div role="radiogroup" className="grid gap-1.5">
        {modes.map((m) => (
          <label key={m} className="flex items-center gap-2 text-sm">
            <input type="radio" name="modeChoice" checked={mode === m} onChange={() => setMode(m)} className="size-4 accent-primary" />
            {t(`paidMode.${m}`)}
          </label>
        ))}
      </div>
      {mode === "payment" && (
        <label className="grid gap-1 text-sm">
          {t("paidPayment")}
          <select name="paymentId" required defaultValue={payments[0]?.value} className={FIELD}>
            {payments.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </label>
      )}
      {(mode === "account" || mode === "partner") && (
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-sm">{t("paidDate")}<input type="date" name="date" defaultValue={date} required className={FIELD} /></label>
          <label className="grid gap-1 text-sm">{t("paidAmount")}<input name="amount" inputMode="decimal" defaultValue={amount} required className={FIELD} /></label>
        </div>
      )}
      {mode === "account" && (
        <label className="grid gap-1 text-sm">
          {t("paidFrom")}
          <select name="accountId" required defaultValue="" className={FIELD}>
            <option value="">—</option>
            {accounts.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </label>
      )}
      {mode === "partner" && (
        <>
          <label className="grid gap-1 text-sm">
            {t("paidBy")}
            <select name="partnerId" required defaultValue="" className={FIELD}>
              <option value="">—</option>
              {partners.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {t("paidAccount")}
            <select name="account" required defaultValue={account} className={FIELD}>
              <option value="">—</option>
              {costAccounts.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="umlagefaehig" value="1" defaultChecked className="size-4 accent-primary" />
            {t("paidUmlage")}
          </label>
        </>
      )}
    </CrudDialog>
  );
}
