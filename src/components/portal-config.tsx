"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Check, DoorOpen, TriangleAlert } from "lucide-react";
import { updatePortalConfig } from "@/server/actions/config";
import type { ActionState } from "@/lib/schemas";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Was das Mieterportal zusätzlich zeigt (#339). */
export function PortalConfig({ energyCert }: { energyCert: boolean }) {
  const t = useTranslations();
  const [state, action, pending] = useActionState<ActionState, FormData>(updatePortalConfig, {});
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <DoorOpen className="size-4" /> {t("portalConfig.title")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="energyCert" defaultChecked={energyCert} className="size-4" data-testid="portal-energy-cert" />
            {t("portalConfig.energyCert")}
          </label>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending} data-testid="portal-config-save">{t("settings.save")}</Button>
            {state.error && (
              <span className="flex items-center gap-1.5 text-destructive">
                <TriangleAlert className="size-4" /> {state.error}
              </span>
            )}
            {state.ok && (
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <Check className="size-4" /> {t("settings.saved")}
              </span>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
