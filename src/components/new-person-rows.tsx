"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SALUTATIONS } from "@/lib/greeting";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const selectCls = "flex h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30";

/**
 * Neue Mieter direkt im Vertragsdialog anlegen (#156): je Zeile Anrede, Name, Kontakt, Angaben aus dem
 * Mietvertrag (Geburt, Beruf, Ausweis) und bisherige Anschrift.
 * Felder newPerson.* als Mehrfachfelder; der Server legt die Personen an und hängt sie an den Vertrag.
 */
/** open: so viele Zeilen gleich offen (Vertrag anlegen: neue Mieter sind der Normalfall) */
export function NewPersonRows({ open = 0 }: { open?: number }) {
  const t = useTranslations();
  const [rows, setRows] = useState<number[]>(() => Array.from({ length: open }, (_, i) => i));
  const [next, setNext] = useState(open);
  return (
    <div className="space-y-2">
      {rows.map((id) => (
        <div key={id} className="space-y-2 rounded-lg border border-input p-2">
          <div className="flex items-center justify-between">
            <Label>{t("leases.newPerson")}</Label>
            <Button type="button" variant="ghost" size="icon" aria-label={t("common.delete")} onClick={() => setRows((r) => r.filter((x) => x !== id))}>
              <X className="size-4" />
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select name="newPerson.salutation" aria-label={t("persons.salutation")} defaultValue="" className={selectCls}>
              <option value="">{t("persons.salutation")}</option>
              {SALUTATIONS.map((s) => (
                <option key={s} value={s}>{t(`salutation.${s}`)}</option>
              ))}
            </select>
            <span />
            <Input name="newPerson.firstName" placeholder={t("fields.firstName")} aria-label={t("fields.firstName")} />
            <Input name="newPerson.lastName" placeholder={t("fields.lastName")} aria-label={t("fields.lastName")} required />
            <Input name="newPerson.email" type="email" placeholder={t("fields.email")} aria-label={t("fields.email")} />
            <Input name="newPerson.phone" placeholder={t("fields.phone")} aria-label={t("fields.phone")} />
            <label className="space-y-0.5 text-xs text-muted-foreground">
              {t("persons.birthDate")}
              <Input name="newPerson.birthDate" type="date" aria-label={t("persons.birthDate")} />
            </label>
            <label className="space-y-0.5 text-xs text-muted-foreground">
              {t("persons.birthPlace")}
              <Input name="newPerson.birthPlace" aria-label={t("persons.birthPlace")} />
            </label>
            <Input name="newPerson.occupation" placeholder={t("persons.occupation")} aria-label={t("persons.occupation")} className="col-span-2" />
            <Input name="newPerson.idNumber" placeholder={t("persons.idNumber")} aria-label={t("persons.idNumber")} />
            <Input name="newPerson.idIssuedBy" placeholder={t("persons.idIssuedBy")} aria-label={t("persons.idIssuedBy")} />
            <textarea
              name="newPerson.address"
              rows={2}
              placeholder={t("persons.previousAddress")}
              aria-label={t("persons.previousAddress")}
              className={cn(selectCls, "col-span-2 h-auto py-1.5")}
            />
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => { setRows((r) => [...r, next]); setNext((n) => n + 1); }}>
        <Plus className="size-4" />
        {t("leases.newPerson")}
      </Button>
    </div>
  );
}
