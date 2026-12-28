import { ListChecks, Pencil, Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { checklistTemplates, PRESETS } from "@/lib/tenant-change";
import { ChecklistTemplateForm } from "@/components/checklist-templates";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { CrudDialog } from "@/components/crud-dialog";
import { TextField } from "@/components/form-fields";
import { addChangeTask, saveChecklistTemplate, updateChangeTask } from "@/server/actions/tenant-change";

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : undefined);

/** Eigener Punkt in einer Phase der Mieterwechsel-Checkliste */
export async function AddChangeTaskDialog({ changeId, phase }: { changeId: string; phase: string }) {
  const t = await getTranslations();
  return (
    <CrudDialog
      trigger={
        <Button variant="ghost" size="icon" className="size-6" aria-label={t("tenantChange.addTask")} title={t("tenantChange.addTask")} data-testid={`change-add-${phase}`}>
          <Plus className="size-3.5" />
        </Button>
      }
      title={`${t("tenantChange.addTask")}: ${t(`tenantChange.phaseName.${phase}`)}`}
      action={addChangeTask}
      submitLabel={t("common.create")}
    >
      <input type="hidden" name="changeId" value={changeId} />
      <input type="hidden" name="phase" value={phase} />
      <TextField name="title" label={t("tenantChange.taskTitle")} />
      <TextField name="dueDate" label={t("tenantChange.taskDue")} type="date" required={false} />
    </CrudDialog>
  );
}

/** Text und Fälligkeit eines Punkts ändern */
export async function EditChangeTaskDialog({ task, label }: { task: { id: string; dueDate: Date | null }; label: string }) {
  const t = await getTranslations();
  return (
    <CrudDialog
      trigger={
        <Button variant="ghost" size="icon" className="size-6" aria-label={t("common.edit")} title={t("common.edit")} data-testid="change-task-edit">
          <Pencil className="size-3.5" />
        </Button>
      }
      title={t("tenantChange.editTask")}
      action={updateChangeTask}
      submitLabel={t("common.save")}
    >
      <input type="hidden" name="id" value={task.id} />
      <input type="hidden" name="origTitle" value={label} />
      <TextField name="title" label={t("tenantChange.taskTitle")} defaultValue={label} />
      <TextField name="dueDate" label={t("tenantChange.taskDue")} type="date" required={false} defaultValue={iso(task.dueDate)} />
    </CrudDialog>
  );
}

/** Checklisten-Vorlagen für Mieterwechsel eines Objekts; laufende Mieterwechsel der gewählten Vorlage lassen sich mit anpassen. */
export async function ChecklistTemplateDialog({ propertyId, tenantId, templateId }: { propertyId: string; tenantId: string; templateId?: string | null }) {
  const t = await getTranslations();
  const [property, running] = await Promise.all([
    prisma.property.findFirst({ where: { id: propertyId, tenantId }, select: { name: true, changeChecklist: true } }),
    prisma.tenantChange.groupBy({ by: ["checklistTemplate"], where: { tenantId, closedAt: null, unit: { building: { propertyId } } }, _count: true }),
  ]);
  if (!property) return null;
  const templates = checklistTemplates(property.changeChecklist, (k) => t(`tenantChange.item.${k}`), (x) => t(`tenantChange.tplName.${x}`));
  const counts: Record<string, number> = {};
  for (const r of running) {
    const k = r.checklistTemplate && templates.some((x) => x.id === r.checklistTemplate) ? r.checklistTemplate : templates[0].id;
    counts[k] = (counts[k] ?? 0) + r._count;
  }
  return (
    <CrudDialog
      trigger={
        <Button variant="outline" size="sm" data-testid="checklist-template">
          <ListChecks className="size-4" />
          {t("tenantChange.template")}
        </Button>
      }
      title={`${t("tenantChange.template")}: ${property.name}`}
      action={saveChecklistTemplate}
      wide
      extraActions={
        <Button type="submit" variant="outline" name="asNew" value="1" data-testid="template-save-new">
          {t("tenantChange.saveAsNew")}
        </Button>
      }
    >
      <input type="hidden" name="propertyId" value={propertyId} />
      <ChecklistTemplateForm templates={templates} presets={PRESETS.map((p) => p.id)} running={counts} initial={templateId} />
    </CrudDialog>
  );
}
