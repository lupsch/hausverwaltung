import { Pencil, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { CrudDialog } from "@/components/crud-dialog";
import { TextField } from "@/components/form-fields";
import { addChangeTask, updateChangeTask } from "@/server/actions/tenant-change";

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
