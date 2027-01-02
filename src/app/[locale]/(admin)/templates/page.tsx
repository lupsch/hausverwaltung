import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { DataTable, DataBody, DataRow, SortHead } from "@/components/data-table";
import { TemplateDialog } from "@/components/template-dialog";
import { DeleteButton } from "@/components/delete-button";
import { deleteTemplate } from "@/server/actions/templates";
import { TEMPLATE_PLACEHOLDERS } from "@/lib/template";
import { DEFAULT_FIXED_TEXTS, FIXED_TEXT_CATEGORIES, FIXED_TEXT_PLACEHOLDERS } from "@/lib/fixed-texts";

export default async function TemplatesPage() {
  const user = await requireUser();
  const t = await getTranslations();

  const templates = await prisma.template.findMany({
    where: { tenantId: user.tenantId },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
  // Feste Texte ohne eigene Vorlage: Standardtext zum Übernehmen und Anpassen
  const defaults = FIXED_TEXT_CATEGORIES.filter((c) => !templates.some((x) => x.category === c));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 sm:flex-nowrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("templates.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("templates.subtitle")}</p>
        </div>
        <TemplateDialog />
      </div>

      {/* Platzhalter-Referenz */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("templates.placeholders")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {TEMPLATE_PLACEHOLDERS.map((p) => (
              <code key={p} className="rounded bg-muted px-2 py-1 text-xs">{`{{${p}}}`}</code>
            ))}
          </div>
          {FIXED_TEXT_CATEGORIES.map((c) => (
            <div key={c} className="flex flex-wrap items-center gap-2" data-testid={`placeholders-${c}`}>
              <span className="text-xs text-muted-foreground">{t("templates.placeholdersFor", { category: t(`templateCategory.${c}`) })}</span>
              {FIXED_TEXT_PLACEHOLDERS[c].map((p) => (
                <code key={p} className="rounded bg-muted px-2 py-1 text-xs">{`{{${p}}}`}</code>
              ))}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {templates.length + defaults.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">{t("templates.empty")}</p>
          ) : (
            <DataTable name="templates" defaultSort="cat:asc" filters={[{ col: "cat", label: t("templates.category"), options: [...new Set([...templates.map((x) => x.category), ...defaults])].map((k) => ({ value: k, label: t(`templateCategory.${k}`) })) }]}>
<Table>
              <TableHeader>
                <TableRow>
                  <SortHead fixed col="name">{t("fields.name")}</SortHead>
                  <SortHead col="cat">{t("templates.category")}</SortHead>
                  <SortHead col="subject">{t("templates.subject")}</SortHead>
                  <SortHead csv={false} className="w-24 text-right">{t("common.actions")}</SortHead>
                </TableRow>
              </TableHeader>
              <DataBody colSpan={4}>
                {templates.map((tpl) => (
                  <DataRow key={tpl.id} sort={{ name: tpl.name, cat: `${t(`templateCategory.${tpl.category}`)} ${tpl.name}`, subject: tpl.subject }} search={`${tpl.name} ${t(`templateCategory.${tpl.category}`)} ${tpl.subject ?? ""}`} filter={{ cat: tpl.category }}>
                    <TableCell className="font-medium">{tpl.name}</TableCell>
                    <TableCell col="cat">
                      <Badge variant="outline">{t(`templateCategory.${tpl.category}`)}</Badge>
                    </TableCell>
                    <TableCell col="subject" className="text-muted-foreground">{tpl.subject ?? t("common.none")}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <TemplateDialog
                          template={{
                            id: tpl.id,
                            category: tpl.category,
                            name: tpl.name,
                            subject: tpl.subject,
                            body: tpl.body,
                          }}
                        />
                        <DeleteButton action={deleteTemplate} id={tpl.id} />
                      </div>
                    </TableCell>
                  </DataRow>
                ))}
                {defaults.map((c) => (
                  <DataRow key={c} sort={{ name: t("templates.standard"), cat: `${t(`templateCategory.${c}`)} ${t("templates.standard")}`, subject: DEFAULT_FIXED_TEXTS[c].subject }} search={`${t("templates.standard")} ${t(`templateCategory.${c}`)}`} filter={{ cat: c }}>
                    <TableCell className="font-medium text-muted-foreground" data-testid={`template-default-${c}`}>{t("templates.standard")}</TableCell>
                    <TableCell col="cat">
                      <Badge variant="outline">{t(`templateCategory.${c}`)}</Badge>
                    </TableCell>
                    <TableCell col="subject" className="text-muted-foreground">{DEFAULT_FIXED_TEXTS[c].subject}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <TemplateDialog template={{ category: c, name: t(`templateCategory.${c}`), subject: DEFAULT_FIXED_TEXTS[c].subject, body: DEFAULT_FIXED_TEXTS[c].body }} />
                      </div>
                    </TableCell>
                  </DataRow>
                ))}
              </DataBody>
            </Table>
</DataTable>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
