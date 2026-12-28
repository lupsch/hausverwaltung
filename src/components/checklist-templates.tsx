"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChecklistEditor } from "@/components/checklist-editor";
import type { ChecklistTemplate } from "@/lib/tenant-change";

const FIELD = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm dark:bg-input/30";

/** Vorlage wählen, Name und Zeilen bearbeiten; laufende Mieterwechsel mit dieser Vorlage optional anpassen. */
export function ChecklistTemplateForm({
  templates,
  presets,
  running,
  initial,
}: {
  templates: ChecklistTemplate[];
  presets: string[];
  running: Record<string, number>;
  initial?: string | null;
}) {
  const t = useTranslations("tenantChange");
  const [id, setId] = useState(templates.find((x) => x.id === initial)?.id ?? templates[0].id);
  const tpl = templates.find((x) => x.id === id) ?? templates[0];
  const count = running[tpl.id] ?? 0;
  return (
    <div className="space-y-4" key={tpl.id}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="templateId">{t("templateSelect")}</Label>
          <select id="templateId" name="templateId" className={FIELD} value={tpl.id} onChange={(e) => setId(e.target.value)} data-testid="template-select">
            {templates.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="templateName">{t("templateName")}</Label>
          <div className="flex gap-1">
            <Input id="templateName" name="name" defaultValue={tpl.name} required data-testid="template-name" />
            {!presets.includes(tpl.id) && (
              <Button type="submit" name="remove" value="1" variant="ghost" size="icon" formNoValidate aria-label={t("deleteTemplate")} title={t("deleteTemplate")} data-testid="template-delete">
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </div>
      <ChecklistEditor initial={tpl.rows} />
      {count > 0 && (
        <label className="flex items-center gap-2 text-sm" data-testid="checklist-running">
          <input type="checkbox" name="apply" value="1" className="size-4" data-testid="checklist-apply" />
          {t("applyRunning", { count })}
        </label>
      )}
    </div>
  );
}
