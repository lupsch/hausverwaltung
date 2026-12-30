"use client";

import { useState } from "react";
import { Download, Eye, ExternalLink, Mail, TriangleAlert } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { mimeOf, nativePreview } from "@/lib/preview-mime";
import { PdfViewer } from "@/components/pdf-viewer";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export type PreviewDoc = { id: string; name: string; mime?: string | null; attachment?: boolean };

const fileUrl = (d: PreviewDoc) => `${d.attachment ? "/api/inbound-attachments" : "/api/documents"}/${d.id}?inline=1`;

/** Kopfzeile der Vorschau: Name, bei Nicht-PDF „in neuem Tab öffnen“ (PDF hat das in der eigenen Leiste). */
export function PreviewTitle({ doc }: { doc: PreviewDoc }) {
  const t = useTranslations("documents");
  const mime = mimeOf(doc.mime, doc.name);
  return (
    <DialogHeader className="min-w-0 flex-1 flex-row items-center gap-2 pr-8">
      <DialogTitle className="min-w-0 truncate text-sm" title={doc.name}>{doc.name}</DialogTitle>
      {!doc.attachment && (
        <Link href={`/communication?attach=${doc.id}`} className="shrink-0 text-muted-foreground hover:text-foreground" aria-label={t("sendMail")} title={t("sendMail")} data-testid="preview-send-mail">
          <Mail className="size-4" />
        </Link>
      )}
      {mime !== "application/pdf" && (
        <a href={fileUrl(doc)} target="_blank" rel="noopener noreferrer" className="shrink-0 text-muted-foreground hover:text-foreground" aria-label={t("openTab")} title={t("openTab")}>
          <ExternalLink className="size-4" />
        </a>
      )}
    </DialogHeader>
  );
}

const VIEWER_OK = "havewa_external_viewer";

/** Fremder Betrachter von mudex.org: Er bekommt den Inhalt der Datei, deshalb vorher warnen und erst nach Zustimmung laden. */
function ExternalViewer({ name, src, download }: { name: string; src: string; download: string }) {
  const t = useTranslations("documents");
  const [ok, setOk] = useState(() => typeof window !== "undefined" && localStorage.getItem(VIEWER_OK) === "1");
  if (ok)
    return (
      <>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="viewer-note"><TriangleAlert className="size-3.5 shrink-0" />{t("viewerNote")}</p>
        <iframe title={name} src={src} sandbox="allow-scripts allow-downloads" className="min-h-0 w-full flex-1 rounded-md border bg-muted" />
      </>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 rounded-md border bg-muted p-6 text-center" data-testid="viewer-warning">
      <TriangleAlert className="size-8 text-amber-600" />
      <p className="max-w-lg text-sm">{t("viewerWarning")}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="outline" render={<a href={download} />}>
          <Download className="size-4" />
          {t("download")}
        </Button>
        <Button
          onClick={() => {
            localStorage.setItem(VIEWER_OK, "1");
            setOk(true);
          }}
        >
          <Eye className="size-4" />
          {t("viewerShow")}
        </Button>
      </div>
    </div>
  );
}

/**
 * Inhalt der Vorschau: PDF im eigenen Betrachter (Seitenvorschau), Rasterbilder direkt, alles andere (Office,
 * Markdown, Audio) über Mudex File-Display in einem iframe auf /viewer (abgeschottet, ohne Zugriff auf die Anmeldung).
 */
export function PreviewBody({ doc }: { doc: PreviewDoc }) {
  const mime = mimeOf(doc.mime, doc.name);
  const file = fileUrl(doc);
  const native = nativePreview(mime);
  if (mime === "application/pdf") return <PdfViewer url={file} name={doc.name} downloadUrl={file.replace("?inline=1", "")} />;
  // eslint-disable-next-line @next/next/no-img-element
  if (native) return <img src={file} alt={doc.name} className="min-h-0 flex-1 rounded-md bg-muted object-contain" />;
  const src = `/api/documents/${doc.id}/viewer?mime=${encodeURIComponent(mime)}&name=${encodeURIComponent(doc.name)}${doc.attachment ? "&src=att" : ""}`;
  return <ExternalViewer name={doc.name} src={src} download={file.replace("?inline=1", "")} />;
}

export const PREVIEW_DIALOG = "flex h-[94dvh] w-[96vw] max-w-[1400px] flex-col gap-2 p-3 sm:max-w-[1400px]";

/** Dokument in der Vorschau öffnen: als Auge oder, mit `label`, über den Namen. */
export function DocumentPreview({
  id,
  name,
  mime,
  attachment,
  label,
}: {
  id: string;
  name: string;
  mime?: string | null;
  attachment?: boolean; // noch nicht übernommener Mail-Anhang (#52)
  /** statt des Auges: der Dokumentname als Link (gekürzt, voller Name im Tooltip) */
  label?: React.ReactNode;
}) {
  const t = useTranslations("documents");
  const [open, setOpen] = useState(false);
  const doc = { id, name, mime, attachment };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          label ? (
            <button type="button" title={name} className="min-w-0 truncate text-left underline-offset-2 hover:underline">
              {label}
            </button>
          ) : (
            <Button variant="ghost" size="icon" aria-label={t("preview")} title={t("preview")}>
              <Eye className="size-4" />
            </Button>
          )
        }
      />
      <DialogContent className={PREVIEW_DIALOG}>
        {/* in einer Zeile: sonst wächst die Kopfzeile (flex-1) in der senkrechten Box in die Höhe */}
        <div className="flex items-center">
          <PreviewTitle doc={doc} />
        </div>
        {open && <PreviewBody doc={doc} />}
      </DialogContent>
    </Dialog>
  );
}
