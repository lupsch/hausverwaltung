import { FileText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { date } from "@/lib/format";
import { DocumentPreview } from "@/components/document-preview";

/** Verknüpfte Dokumente als Liste, z. B. am Mietvertrag oder am Kontakt; der Name öffnet die Vorschau. */
export async function DocumentList({ documents, df }: { documents: { id: string; name: string; category: string; createdAt: Date; mime?: string | null }[]; df: string }) {
  const t = await getTranslations();
  if (documents.length === 0) return <p className="text-sm text-muted-foreground">{t("documents.noneLinked")}</p>;
  return documents.map((d) => (
    <div key={d.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted">
      <span className="flex min-w-0 items-center gap-2">
        <FileText className="size-4 shrink-0" />
        <DocumentPreview id={d.id} name={d.name} mime={d.mime} label={<span className="block truncate">{d.name}</span>} />
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {t(`documentCategory.${d.category}`)} · {date(d.createdAt, df)}
      </span>
    </div>
  ));
}
