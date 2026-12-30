"use client";

import { Columns3 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

function saveCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
}

/** Spalten ein-/ausblenden; Auswahl im Cookie, die Seite rendert danach neu. */
export function ColumnPicker({ cookie, columns }: { cookie: string; columns: { key: string; label: string; on: boolean }[] }) {
  const t = useTranslations("common");
  const router = useRouter();
  const toggle = (key: string, on: boolean) => {
    const next = columns.filter((c) => (c.key === key ? on : c.on)).map((c) => c.key);
    saveCookie(cookie, next.join(","));
    router.refresh();
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" aria-label={t("columns")} title={t("columns")} data-testid="column-picker" />}>
        <Columns3 className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        {columns.map((c) => (
          <DropdownMenuCheckboxItem key={c.key} checked={c.on} onCheckedChange={(v) => toggle(c.key, !!v)} closeOnClick={false} data-testid={`col-${c.key}`}>
            {c.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
