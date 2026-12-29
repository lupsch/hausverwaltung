import { BuildingField } from "@/components/building-field";
import { LinkedDocsButton } from "@/components/linked-docs-button";
import { Upload, Pencil, Paperclip } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { CrudDialog } from "@/components/crud-dialog";
import { TextField, SelectField } from "@/components/form-fields";
import { uploadDocument, updateDocument } from "@/server/actions/documents";
import { DOCUMENT_CATEGORIES as CATS } from "@/lib/schemas";

type Opt = { value: string; label: string };

type DocData = {
  id: string;
  name: string;
  category: string;
  propertyId: string | null;
  buildingId: string | null;
  unitId: string | null;
  personId: string | null;
  link?: string; // Vorgang "<art>:<id>" (#99)
};

export async function DocumentDialog({
  properties,
  units,
  persons,
  doc,
  links = [],
  preset,
  dropTarget,
}: {
  properties: Opt[];
  units: Opt[];
  persons: Opt[];
  doc?: DocData; // gesetzt = Bearbeiten statt Hochladen
  /** Vorgänge zur Auswahl (#99) */
  links?: Opt[];
  /** Hochladen direkt am Vorgang (#99): Zuordnung fest, nur Datei/Name/Kategorie */
  preset?: { link: string; propertyId?: string | null; unitId?: string | null; personId?: string | null; category?: string };
  /** auf die Seite gezogene Dateien öffnen diesen Dialog (#337) */
  dropTarget?: boolean;
}) {
  const t = await getTranslations();
  const catOpts = await getTranslations("documentCategory").then((tt) =>
    CATS.map((k) => ({ value: k, label: tt(k) })),
  );
  const edit = !!doc;
  return (
    <CrudDialog
      trigger={
        preset ? (
          <Button variant="ghost" size="icon" aria-label={t("documents.uploadHere")} title={t("documents.uploadHere")} {...(dropTarget ? { "data-drop-open": "" } : {})}>
            <Paperclip className="size-4" />
          </Button>
        ) : edit ? (
          <Button variant="ghost" size="icon" aria-label={t("common.edit")} title={t("common.edit")} data-row-edit="">
            <Pencil className="size-4" />
          </Button>
        ) : (
          <Button size="sm" data-drop-open="">
            <Upload className="size-4" />
            {t("documents.upload")}
          </Button>
        )
      }
      title={edit ? t("documents.edit") : t("documents.upload")}
      action={edit ? updateDocument : uploadDocument}
      submitLabel={edit ? t("common.save") : t("documents.upload")}
      extraActions={
        edit ? (
          <Button type="submit" variant="outline" name="intent" value="copy">
            {t("documents.assignAlso")}
          </Button>
        ) : undefined
      }
    >
      {edit ? (
        <>
          <input type="hidden" name="id" value={doc!.id} />
          <TextField name="file" label={t("documents.replaceFile")} type="file" required={false} />
          <p className="-mt-2 text-xs text-muted-foreground">{t("documents.replaceFileHint")}</p>
        </>
      ) : (
        <TextField name="file" label={t("documents.file")} type="file" />
      )}
      <TextField name="name" label={t("fields.name")} required={edit} defaultValue={doc?.name} />
      <SelectField
        name="category"
        label={t("documents.category")}
        options={catOpts}
        defaultValue={doc?.category ?? preset?.category ?? "SONSTIGES"}
      />
      {preset ? (
        <>
          <input type="hidden" name="link" value={preset.link} />
          <input type="hidden" name="propertyId" value={preset.propertyId ?? ""} />
          <input type="hidden" name="unitId" value={preset.unitId ?? ""} />
          <input type="hidden" name="personId" value={preset.personId ?? ""} />
          {!preset.unitId && !preset.link && <BuildingField />}
        </>
      ) : (
        <>
          {links.length > 0 && (
            <SelectField
              name="link"
              label={t("documents.link")}
              options={[{ value: "", label: t("common.none") }, ...links]}
              defaultValue={doc?.link ?? ""}
            />
          )}
          <SelectField
            name="propertyId"
            label={t("documents.property")}
            options={[{ value: "", label: t("documents.allProperties") }, ...properties]}
            defaultValue={doc?.propertyId ?? ""}
          />
          <BuildingField defaultValue={doc?.buildingId} />
          <SelectField
            name="unitId"
            label={t("documents.unit")}
            options={[{ value: "", label: t("common.none") }, ...units]}
            defaultValue={doc?.unitId ?? ""}
          />
          <SelectField
            name="personId"
            label={t("documents.person")}
            options={[{ value: "", label: t("common.none") }, ...persons]}
            defaultValue={doc?.personId ?? ""}
          />
        </>
      )}
    </CrudDialog>
  );
}

/**
 * Dokumente eines Vorgangs (#99): Anzahl mit Link auf die gefilterte Dokumentenliste
 * und Hochladen direkt mit fester Zuordnung.
 */
export async function LinkedDocs({
  link,
  count,
  preset,
}: {
  link: string;
  count: number;
  preset?: { propertyId?: string | null; unitId?: string | null; personId?: string | null; category?: string };
}) {
  return (
    <span className="inline-flex items-center">
      {count > 0 && <LinkedDocsButton link={link} count={count} />}
      <DocumentDialog properties={[]} units={[]} persons={[]} preset={{ link, ...preset }} />
    </span>
  );
}
