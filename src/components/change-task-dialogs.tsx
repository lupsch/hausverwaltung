import { ListChecks, Pencil, Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { checklistRows } from "@/lib/tenant-change";
import { ChecklistEditor } from "@/components/checklist-editor";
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

/** Checklisten-Vorlage für Mieterwechsel eines Objekts; bei laufenden Mieterwechseln Warnung und Wahl. */
export async function ChecklistTemplateDialog({ propertyId, tenantId }: { propertyId: string; tenantId: string }) {
  const t = await getTranslations();
  const [property, running] = await Promise.all([
    prisma.property.findFirst({ where: { id: propertyId, tenantId }, select: { name: true, changeChecklist: true } }),
    prisma.tenantChange.count({ where: { tenantId, closedAt: null, unit: { building: { propertyId } } } }),
  ]);
  if (!property) return null;
  const rows = checklistRows(property.changeChecklist, (k) => t(`tenantChange.item.${k}`));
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
      submitLabel={running ? t("tenantChange.saveNewOnly") : t("common.save")}
      wide
      extraActions={
        running ? (
          <Button type="submit" variant="outline" name="apply" value="1" data-testid="checklist-apply">
            {t("tenantChange.saveApply", { count: running })}
          </Button>
        ) : undefined
      }
    >
      <input type="hidden" name="propertyId" value={propertyId} />
      <ChecklistEditor initial={rows} />
      {running > 0 && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" data-testid="checklist-running">
          {t("tenantChange.runningWarning", { count: running })}
        </p>
      )}
    </CrudDialog>
  );
}
