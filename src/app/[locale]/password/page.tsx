import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/components/password-forms";
import { PasswordShell } from "@/components/password-shell";

export default async function ForgotPasswordPage() {
  const t = await getTranslations("invite");
  return (
    <PasswordShell title={t("forgotTitle")}>
      <ForgotPasswordForm />
    </PasswordShell>
  );
}
