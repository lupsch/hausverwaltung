"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Loader2, Send } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { requestPasswordReset, resendInvite, setPasswordWithToken, type InviteState } from "@/server/actions/invites";

export function ForgotPasswordForm() {
  const t = useTranslations("invite");
  const [state, action, pending] = useActionState<InviteState, FormData>(requestPasswordReset, {});
  if (state.ok) return <p className="rounded-lg border bg-card p-4 text-sm" data-testid="reset-requested">{t("resetRequested")}</p>;
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email">{t("email")}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        {t("sendReset")}
      </Button>
      <p className="text-center text-sm"><Link href="/login" className="text-muted-foreground underline-offset-4 hover:underline">{t("backToLogin")}</Link></p>
    </form>
  );
}

export function SetPasswordForm({ token, email }: { token: string; email: string }) {
  const t = useTranslations("invite");
  const [state, action, pending] = useActionState<InviteState, FormData>(setPasswordWithToken, {});
  if (state.ok)
    return (
      <div className="space-y-4 text-center" data-testid="password-set">
        <p className="text-sm">{t("passwordSet")}</p>
        <Link href="/login" className={buttonVariants({ className: "w-full" })}>{t("toLogin")}</Link>
      </div>
    );
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <div className="space-y-2">
        <Label htmlFor="email">{t("email")}</Label>
        <Input id="email" value={email} readOnly autoComplete="username" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">{t("newPassword")}</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password2">{t("repeatPassword")}</Label>
        <Input id="password2" name="password2" type="password" autoComplete="new-password" required />
      </div>
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        {t("savePassword")}
      </Button>
    </form>
  );
}

/** Benutzerliste: Einladung (erneut) senden; ohne Mailserver zeigt ein Fenster die Mail, wie sie rausginge. */
export function InviteButton({ id }: { id: string }) {
  const t = useTranslations("invite");
  const [state, action, pending] = useActionState<InviteState, FormData>(resendInvite, {});
  const [closed, setClosed] = useState<InviteState | null>(null);
  const [copied, setCopied] = useState<"link" | "text" | null>(null);
  const preview = state.ok && !state.sent && state.mail && closed !== state ? state.mail : null;
  const copy = async (what: "link" | "text", v: string) => {
    await navigator.clipboard?.writeText(v).catch(() => null);
    setCopied(what);
  };
  return (
    <form action={action} className="flex items-center gap-1">
      <input type="hidden" name="id" value={id} />
      {state.ok && state.sent && <Check className="size-4 text-emerald-600" aria-label={t("sent")} />}
      <Button type="submit" variant="ghost" size="icon" disabled={pending} title={t("resend")} aria-label={t("resend")} data-testid="invite-send" onClick={() => setCopied(null)}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
      </Button>
      <Dialog open={!!preview} onOpenChange={(o) => !o && setClosed(state)}>
        <DialogContent className="min-w-0 sm:max-w-lg" data-testid="invite-preview">
          <DialogHeader>
            <DialogTitle>{t("previewTitle")}</DialogTitle>
          </DialogHeader>
          {preview && (
            <div className="space-y-3 text-sm">
              {state.error && <p className="text-destructive">{state.error}</p>}
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-muted-foreground">{t("to")}</dt>
                <dd data-testid="invite-preview-to">{preview.to}</dd>
                <dt className="text-muted-foreground">{t("subject")}</dt>
                <dd>{preview.subject}</dd>
              </dl>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-lg border bg-muted/30 p-3 font-sans" data-testid="invite-preview-body">{preview.body}</pre>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => copy("text", preview?.body ?? "")}>
              {copied === "text" ? <Check className="size-4" /> : <Copy className="size-4" />}
              {t("copyText")}
            </Button>
            <Button type="button" onClick={() => copy("link", state.link ?? "")} data-testid="invite-copy" data-link={state.link}>
              {copied === "link" ? <Check className="size-4" /> : <Copy className="size-4" />}
              {t("copyLink")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
