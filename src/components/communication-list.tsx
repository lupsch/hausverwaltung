import { Download, FileText, Paperclip, Send } from "lucide-react";
import { FIXED_TEXT_CATEGORIES } from "@/lib/fixed-texts";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { dateTime } from "@/lib/format";
import { roleAllows, WRITE_ROLES } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmailCompose } from "@/components/email-compose";
import { EmailViewDialog } from "@/components/email-view-dialog";
import { AttachmentImportProvider } from "@/components/mail-attachments";
import { attachmentDefaults, attachmentImportOptions } from "@/server/attachments";
import { communicationWith } from "@/server/communication";
import { sendEmail } from "@/server/actions/email";

type Contact = { id: string; firstName: string | null; lastName: string; email: string | null };

const statusVariant = (s: string) => (s === "GESENDET" ? "secondary" : s === "FEHLER" ? "destructive" : "outline");

/** Verlauf mit einem Kontakt oder allen Mietern eines Vertrags: E-Mails (#39) und Briefe (#69), mit „Neue Nachricht“. */
export async function CommunicationCard({ tenantId, role, persons, df }: { tenantId: string; role: Parameters<typeof roleAllows>[0]; persons: Contact[]; df: string }) {
  const t = await getTranslations();
  const [items, documents, templates] = await Promise.all([
    communicationWith(tenantId, persons),
    prisma.document.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, name: true } }),
    prisma.template.findMany({ where: { tenantId, category: { notIn: [...FIXED_TEXT_CATEGORIES] } }, orderBy: [{ category: "asc" }, { name: "asc" }], select: { id: true, name: true, subject: true, body: true } }),
  ]);
  // Anhänge übernehmen (#52), vorbelegt mit Kontakt + Objekt/Einheit (#51)
  const [importOptions, defaults] =
    roleAllows(role, WRITE_ROLES) && items.some((c) => c.dir === "in")
      ? await Promise.all([attachmentImportOptions(tenantId), attachmentDefaults(tenantId, persons.map((p) => p.id))])
      : [null, null];
  const to = persons.map((p) => p.email).filter(Boolean).join(", ");
  return (
    <AttachmentImportProvider options={importOptions}>
      <Card data-testid="communication">
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <CardTitle className="text-base">{t("persons.communication")}</CardTitle>
          {to && <EmailCompose persons={[]} documents={documents} templates={templates} defaultTo={to} triggerLabel={t("persons.newMessage")} />}
        </CardHeader>
        <CardContent className="space-y-1.5">
          {items.length === 0 && <p className="text-sm text-muted-foreground">{t("persons.noCommunication")}</p>}
          {items.map((c) =>
            c.dir === "letter" ? (
              <div key={c.dir + c.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium">
                    <FileText className="size-4 shrink-0 text-muted-foreground" />
                    <Link href={`/communication?box=letters#brief-${c.id}`} className="truncate hover:underline">{c.subject}</Link>
                  </div>
                  <div className="text-xs text-muted-foreground">{dateTime(c.date, df)} · {t("persons.letter")}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline">{t(`letterStatus.${c.status}`)}</Badge>
                  {c.documentId && (
                    <Button variant="ghost" size="icon" aria-label={t("documents.download")} render={<a href={`/api/documents/${c.documentId}`} />}>
                      <Download className="size-4" />
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div key={c.dir + c.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium">
                    <Link href={`/communication/thread/${c.thread}`} className="truncate hover:underline">{c.subject}</Link>
                    {c.attachments.length > 0 && (
                      <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
                        <Paperclip className="size-3" />
                        {c.attachments.length}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {dateTime(c.date, df)}
                    {c.sender ? ` · ${c.sender}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {c.status ? <Badge variant={statusVariant(c.status)}>{t(`emailStatus.${c.status}`)}</Badge> : <Badge variant="secondary">{t("persons.received")}</Badge>}
                  {c.status && c.status !== "GESENDET" && (
                    <form action={sendEmail}>
                      <input type="hidden" name="id" value={c.id} />
                      <Button type="submit" variant="ghost" size="icon" aria-label={t("email.send")} title={t("email.send")}>
                        <Send className="size-4" />
                      </Button>
                    </form>
                  )}
                  <EmailViewDialog
                    message={{ from: c.from, toAddress: c.toAddress, cc: c.cc, date: dateTime(c.date, df), subject: c.subject, body: c.body, html: c.html, attachments: c.attachments }}
                    inbound={c.dir === "in"}
                    importDefaults={c.personId ? defaults?.get(c.personId) : undefined}
                  />
                </div>
              </div>
            ),
          )}
        </CardContent>
      </Card>
    </AttachmentImportProvider>
  );
}
