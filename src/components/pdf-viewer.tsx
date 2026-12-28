"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp, Download, ExternalLink, Minus, MoveHorizontal, PanelLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type PDFDocumentProxy = Awaited<ReturnType<typeof import("unpdf").getDocumentProxy>>;

/**
 * Schlanker PDF-Betrachter (pdf.js aus unpdf): schmale Leiste, Seitenvorschauen links (standardmäßig an,
 * auf schmalen Bildschirmen aus), Seiten mit Schatten auf grauem Grund. Seiten werden erst gezeichnet,
 * wenn sie in Sichtweite kommen. Volle Funktionen (Suche, Text markieren) über „In neuem Tab“.
 */
export function PdfViewer({ url, name, downloadUrl }: { url: string; name: string; downloadUrl: string }) {
  const t = useTranslations("documents");
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState(false);
  // schmale Bildschirme: ohne Seitenvorschau starten
  const [thumbs, setThumbs] = useState(() => typeof window === "undefined" || window.innerWidth >= 640);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [page, setPage] = useState(1);
  const [width, setWidth] = useState(0);
  const main = useRef<HTMLDivElement>(null);
  const pages = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let doc: PDFDocumentProxy | null = null;
    let cancelled = false;
    (async () => {
      try {
        const { getDocumentProxy } = await import("unpdf");
        const data = new Uint8Array(await (await fetch(url)).arrayBuffer());
        doc = await getDocumentProxy(data);
        if (!cancelled) setPdf(doc);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
      void (doc as unknown as { destroy?: () => Promise<void> } | null)?.destroy?.();
    };
  }, [url]);

  // Breite des Lesebereichs für „Seitenbreite“
  useEffect(() => {
    const el = main.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pdf]);

  // aktuelle Seite = die oben im Lesebereich
  const onScroll = useCallback(() => {
    const el = main.current;
    if (!el) return;
    const top = el.scrollTop + 40;
    let current = 1;
    pages.current.forEach((p, i) => {
      if (p && p.offsetTop <= top) current = i + 1;
    });
    setPage(current);
  }, []);

  const goTo = (n: number) => {
    const target = pages.current[Math.min(Math.max(n, 1), pdf?.numPages ?? 1) - 1];
    target?.scrollIntoView({ block: "start" });
  };

  // „Breite“: Lesebereich, höchstens etwa A4 in gut lesbarer Größe
  const scale = (pageWidth: number) => (zoom === "fit" ? Math.max(0.2, Math.min(width - 32, 960) / pageWidth) : zoom);
  const step = (dir: 1 | -1) => setZoom((z) => Math.min(4, Math.max(0.25, Math.round(((z === "fit" ? scale(612) : z) + dir * 0.25) * 4) / 4)));

  if (error)
    return (
      <div className="flex flex-1 items-center justify-center rounded-md border bg-muted text-sm text-muted-foreground">
        <a href={url} target="_blank" rel="noopener noreferrer" className="underline">{name}</a>
      </div>
    );

  const n = pdf?.numPages ?? 0;
  const tool = "size-7";
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b bg-background px-1.5 text-sm">
        <Button variant={thumbs ? "secondary" : "ghost"} size="icon" className={tool} onClick={() => setThumbs((v) => !v)} aria-label={t("pdfPages")} title={t("pdfPages")}>
          <PanelLeft className="size-4" />
        </Button>
        <span className="mx-1 h-5 w-px bg-border" />
        <Button variant="ghost" size="icon" className={tool} onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label={t("pdfPrev")}>
          <ChevronUp className="size-4" />
        </Button>
        <Button variant="ghost" size="icon" className={tool} onClick={() => goTo(page + 1)} disabled={page >= n} aria-label={t("pdfNext")}>
          <ChevronDown className="size-4" />
        </Button>
        <span className="whitespace-nowrap tabular-nums text-muted-foreground">{n ? `${page} / ${n}` : "…"}</span>
        <span className="mx-1 h-5 w-px bg-border" />
        <Button variant="ghost" size="icon" className={tool} onClick={() => step(-1)} aria-label={t("pdfZoomOut")}>
          <Minus className="size-4" />
        </Button>
        <span className="w-11 text-center tabular-nums text-muted-foreground">{zoom === "fit" ? t("pdfFit") : `${Math.round(zoom * 100)} %`}</span>
        <Button variant="ghost" size="icon" className={tool} onClick={() => step(1)} aria-label={t("pdfZoomIn")}>
          <Plus className="size-4" />
        </Button>
        <Button variant={zoom === "fit" ? "secondary" : "ghost"} size="icon" className={tool} onClick={() => setZoom("fit")} aria-label={t("pdfFit")} title={t("pdfFit")}>
          <MoveHorizontal className="size-4" />
        </Button>
        <span className="flex-1" />
        <Button variant="ghost" size="icon" className={tool} render={<a href={downloadUrl} aria-label={t("download")} title={t("download")} />}>
          <Download className="size-4" />
        </Button>
        <Button variant="ghost" size="icon" className={tool} render={<a href={url} target="_blank" rel="noopener noreferrer" aria-label={t("openTab")} title={t("openTab")} />}>
          <ExternalLink className="size-4" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1">
        {thumbs && pdf && (
          <div className="w-28 shrink-0 space-y-2 overflow-y-auto border-r bg-muted/60 p-2">
            {Array.from({ length: n }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goTo(i + 1)}
                className={cn("block w-full rounded-sm text-center text-[11px] text-muted-foreground", page === i + 1 && "text-foreground")}
              >
                <PdfPage pdf={pdf} number={i + 1} fitWidth={88} className={cn("mx-auto ring-1 ring-border", page === i + 1 && "ring-2 ring-primary")} />
                <span className="mt-0.5 block tabular-nums">{i + 1}</span>
              </button>
            ))}
          </div>
        )}
        <div ref={main} onScroll={onScroll} className="relative min-w-0 flex-1 overflow-auto bg-zinc-200 p-4 dark:bg-zinc-800">
          {!pdf ? (
            <p className="py-10 text-center text-sm text-muted-foreground">…</p>
          ) : (
            <div className="flex flex-col items-center gap-4">
              {Array.from({ length: n }, (_, i) => (
                <div key={i} ref={(el) => { pages.current[i] = el; }}>
                  <PdfPage pdf={pdf} number={i + 1} scaleFor={scale} className="bg-white shadow-md ring-1 ring-black/10" />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Eine Seite als Canvas; gezeichnet, sobald sie in Sichtweite kommt. Größe vorab aus dem Seitenformat. */
function PdfPage({
  pdf,
  number,
  scaleFor,
  fitWidth,
  className,
}: {
  pdf: PDFDocumentProxy;
  number: number;
  scaleFor?: (pageWidth: number) => number;
  fitWidth?: number;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let off = false;
    void pdf.getPage(number).then((p) => {
      if (off) return;
      const v = p.getViewport({ scale: 1 });
      setSize({ w: v.width, h: v.height });
    });
    return () => { off = true; };
  }, [pdf, number]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [size]);

  const scale = size ? (fitWidth ? fitWidth / size.w : (scaleFor?.(size.w) ?? 1)) : 1;
  const w = size ? Math.round(size.w * scale) : fitWidth ?? 600;
  const h = size ? Math.round(size.h * scale) : Math.round((fitWidth ?? 600) * 1.414);

  useEffect(() => {
    if (!visible || !size || !canvas.current) return;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    let off = false;
    const c = canvas.current;
    void pdf.getPage(number).then((p) => {
      if (off) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const v = p.getViewport({ scale: scale * dpr });
      c.width = Math.floor(v.width);
      c.height = Math.floor(v.height);
      task = p.render({ canvasContext: c.getContext("2d")!, viewport: v, canvas: c });
      task.promise.catch(() => {});
    });
    return () => { off = true; task?.cancel(); };
  }, [pdf, number, visible, size, scale]);

  return (
    <div ref={box} className={className} style={{ width: w, height: h }}>
      <canvas ref={canvas} style={{ width: w, height: h }} className="block" />
    </div>
  );
}
