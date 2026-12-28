"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Loader2, Send } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

/** Benutzerliste: Einladung (erneut) senden, Link zum Kopieren, wenn keine Mail rausging. */
export function InviteButton({ id }: { id: string }) {
  const t = useTranslations("invite");
  const [state, action, pending] = useActionState<InviteState, FormData>(resendInvite, {});
  const [copied, setCopied] = useState(false);
  return (
    <form action={action} className="flex items-center gap-1">
      <input type="hidden" name="id" value={id} />
      {state.ok && state.sent && <Check className="size-4 text-emerald-600" aria-label={t("sent")} />}
      {state.ok && !state.sent && state.link && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          title={t("copyLink")}
          aria-label={t("copyLink")}
          data-testid="invite-copy"
          data-link={state.link}
          onClick={async () => {
            await navigator.clipboard?.writeText(state.link!).catch(() => null);
            setCopied(true);
          }}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </Button>
      )}
      <Button type="submit" variant="ghost" size="icon" disabled={pending} title={t("resend")} aria-label={t("resend")} data-testid="invite-send">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
      </Button>
    </form>
  );
}
