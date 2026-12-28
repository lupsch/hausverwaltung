import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { findToken } from "@/server/invites";
import { SetPasswordForm } from "@/components/password-forms";
import { PasswordShell } from "@/components/password-shell";

export default async function SetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await getTranslations("invite");
  const tk = await findToken(token);
  return (
    <PasswordShell title={tk?.purpose === "INVITE" ? t("inviteTitle", { name: tk.user.name }) : t("resetTitle")}>
      {tk ? (
        <SetPasswordForm token={token} email={tk.user.email} />
      ) : (
        <div className="space-y-3 text-center text-sm" data-testid="token-invalid">
          <p>{t("invalid")}</p>
          <Link href="/password" className="underline underline-offset-4">{t("requestNew")}</Link>
        </div>
      )}
    </PasswordShell>
  );
}
