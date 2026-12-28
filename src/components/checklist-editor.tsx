"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TemplateRow } from "@/lib/tenant-change";

const PHASES = ["KUENDIGUNG", "AUSZUG", "LEERSTAND", "EINZUG", "NACHLAUF"] as const;
const ANCHORS = ["received", "moveOut", "moveIn"] as const;
const FIELD = "h-8 rounded-md border border-input bg-transparent px-2 text-sm dark:bg-input/30";

/** Checklisten-Vorlage eines Objekts als Tabelle bearbeiten; geht als JSON im Feld `rows` an die Aktion. */
export function ChecklistEditor({ initial }: { initial: TemplateRow[] }) {
  const t = useTranslations("tenantChange");
  const [rows, setRows] = useState(initial);
  const set = (i: number, patch: Partial<TemplateRow>) => setRows((r) => r.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) =>
    setRows((r) => {
      const j = i + d;
      if (j < 0 || j >= r.length) return r;
      const c = [...r];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });
  return (
    <div className="space-y-2">
      <input type="hidden" name="rows" value={JSON.stringify(rows)} />
      <div className="space-y-1.5" data-testid="checklist-rows">
        {rows.map((r, i) => (
          <div key={r.key} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-1.5 rounded-md border p-1.5 sm:grid-cols-[8.5rem_minmax(0,1fr)_10.5rem_4.5rem_auto] sm:border-0 sm:p-0">
            <select aria-label={t("phase")} className={FIELD} value={r.phase} onChange={(e) => set(i, { phase: e.target.value as TemplateRow["phase"] })}>
              {PHASES.map((p) => <option key={p} value={p}>{t(`phaseName.${p}`)}</option>)}
            </select>
            <Input aria-label={t("taskTitle")} value={r.title} onChange={(e) => set(i, { title: e.target.value })} required />
            <select aria-label={t("anchor")} className={FIELD} value={r.anchor} onChange={(e) => set(i, { anchor: e.target.value as TemplateRow["anchor"] })}>
              {ANCHORS.map((a) => <option key={a} value={a}>{t(`anchorName.${a}`)}</option>)}
            </select>
            <Input aria-label={t("days")} title={t("days")} type="number" step="1" value={r.days} onChange={(e) => set(i, { days: Number(e.target.value) })} />
            <span className="flex items-center">
              <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={t("up")} title={t("up")} onClick={() => move(i, -1)}><ArrowUp className="size-3.5" /></Button>
              <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={t("down")} title={t("down")} onClick={() => move(i, 1)}><ArrowDown className="size-3.5" /></Button>
              <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={t("removeRow")} title={t("removeRow")} onClick={() => setRows((x) => x.filter((_, n) => n !== i))}><Trash2 className="size-3.5" /></Button>
            </span>
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-testid="checklist-add-row"
        onClick={() => setRows((r) => [...r, { key: `tpl-${Date.now().toString(36)}-${r.length}`, phase: r.at(-1)?.phase ?? "KUENDIGUNG", title: "", anchor: r.at(-1)?.anchor ?? "moveOut", days: 0 }])}
      >
        <Plus className="size-4" />
        {t("addRow")}
      </Button>
    </div>
  );
}
