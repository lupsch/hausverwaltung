"use client";

import { useState, useTransition } from "react";
import { ArrowLeft, FileText } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PREVIEW_DIALOG, PreviewBody, PreviewTitle, type PreviewDoc } from "@/components/document-preview";
import { linkedDocuments } from "@/server/actions/document-list";

/**
 * Büroklammer-Zähler eines Vorgangs: öffnet die Dokumente an Ort und Stelle; ein Klick auf den Namen zeigt die
 * Vorschau im selben Fenster, „zurück“ wieder die Liste.
 */
export function LinkedDocsButton({ link, count }: { link: string; count: number }) {
  const t = useTranslations();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [docs, setDocs] = useState<Awaited<ReturnType<typeof linkedDocuments>> | null>(null);
  const [doc, setDoc] = useState<PreviewDoc | null>(null);
  const [pending, start] = useTransition();
  const onOpen = (o: boolean) => {
    setOpen(o);
    setDoc(null);
    if (o) start(async () => {
      const list = await linkedDocuments(link);
      setDocs(list);
      if (list.length === 1) setDoc(list[0]);
    });
  };
  return (
    <Dialog open={open} onOpenChange={onOpen}>
      <DialogTrigger
        render={
          <Button variant="ghost" size="sm" className="h-8 gap-1 px-2" title={t("documents.linkedCount", { count })} data-testid="linked-docs">
            <FileText className="size-4" />
            {count}
          </Button>
        }
      />
      <DialogContent className={doc ? PREVIEW_DIALOG : "sm:max-w-lg"}>
        {doc ? (
          <>
            <div className="flex items-center gap-1">
              {(docs?.length ?? 0) > 1 && (
                <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label={t("common.back")} title={t("common.back")} onClick={() => setDoc(null)}>
                  <ArrowLeft className="size-4" />
                </Button>
              )}
              <PreviewTitle doc={doc} />
            </div>
            <PreviewBody doc={doc} />
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t("documents.title")}</DialogTitle>
            </DialogHeader>
            <div className="max-h-[60dvh] space-y-1 overflow-y-auto" data-testid="linked-docs-list">
              {pending && !docs ? null : docs?.length ? (
                docs.map((d) => (
                  <button key={d.id} type="button" onClick={() => setDoc(d)} title={d.name}
                    className="flex w-full items-center justify-between gap-3 rounded-md border px-3 py-1.5 text-left text-sm hover:bg-muted">
                    <span className="flex min-w-0 items-center gap-2">
                      <FileText className="size-4 shrink-0" />
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{new Date(d.createdAt).toLocaleDateString(locale)}</span>
                  </button>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">{t("documents.noneLinked")}</p>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
