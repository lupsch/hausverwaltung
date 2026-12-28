"use client";

import { useState } from "react";
import { Eye, ExternalLink } from "lucide-react";
import { nativePreview } from "@/lib/preview-mime";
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

// Vorschau über Mudex File-Display (PDF, Bilder, Office, Markdown, Audio).
// Läuft in einem iframe auf eine echte same-origin URL (/viewer): isoliert die
// globalen Mudex-Styles vom App-Layout und gibt der Blazor-WASM-Komponente eine
// gültige Base-URI (srcdoc/about:srcdoc scheitert an Blazor).
export function DocumentPreview({
  id,
  name,
  mime,
  attachment,
  label,
}: {
  id: string;
  name: string;
  mime: string;
  attachment?: boolean; // noch nicht übernommener Mail-Anhang (#52)
  /** statt des Auges: der Dokumentname als Link (gekürzt, voller Name im Tooltip) */
  label?: React.ReactNode;
}) {
  const t = useTranslations("documents");
  const [open, setOpen] = useState(false);
  const file = `${attachment ? "/api/inbound-attachments" : "/api/documents"}/${id}?inline=1`;
  // PDF und Bilder: Anzeige des Browsers (kompakte Leiste, Seiten klar abgesetzt); sonst Mudex (Office, Markdown …)
  const native = nativePreview(mime);
  const src = native ? file : `/api/documents/${id}/viewer?mime=${encodeURIComponent(mime)}&name=${encodeURIComponent(name)}${attachment ? "&src=att" : ""}`;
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
      <DialogContent className="flex h-[94dvh] w-[96vw] max-w-[1400px] flex-col gap-2 p-3 sm:max-w-[1400px]">
        <DialogHeader className="flex-row items-center gap-2 pr-8">
          <DialogTitle className="min-w-0 truncate text-sm" title={name}>{name}</DialogTitle>
          {mime !== "application/pdf" && <a href={file} target="_blank" rel="noopener noreferrer" className="shrink-0 text-muted-foreground hover:text-foreground" aria-label={t("openTab")} title={t("openTab")}>
            <ExternalLink className="size-4" />
          </a>}
        </DialogHeader>
        {open &&
          (mime === "application/pdf" ? (
            <PdfViewer url={file} name={name} downloadUrl={file.replace("?inline=1", "")} />
          ) : native && mime.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={file} alt={name} className="min-h-0 flex-1 rounded-md bg-muted object-contain" />
          ) : (
            <iframe
              title={name}
              src={src}
              // eigener Betrachter des Browsers braucht keine Sandbox; die Mudex-Seite schon
              {...(native ? {} : { sandbox: "allow-scripts allow-same-origin allow-downloads" })}
              className="min-h-0 w-full flex-1 rounded-md border bg-muted"
            />
          ))}
      </DialogContent>
    </Dialog>
  );
}
