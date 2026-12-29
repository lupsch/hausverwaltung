"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Paperclip, Search } from "lucide-react";
import { cn } from "@/lib/utils";

type Doc = { id: string; name: string };

/**
 * Anhänge für Mail und Brief: angebotene Dokumente zum Anhaken, dazu Suche über alle Dokumente des Mandanten
 * (gefundene werden angehakt in die Liste übernommen). Formularfeld `documentIds`.
 */
export function AttachmentPicker({ docs, attached = [], pdfOnly = false, label }: { docs: Doc[]; attached?: Doc[]; pdfOnly?: boolean; label: string }) {
  const t = useTranslations("email");
  const [extra, setExtra] = useState<Doc[]>([]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(attached.map((d) => d.id)));
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<(Doc & { hint: string })[]>([]);
  // Formular über geänderte Auswahl informieren (z. B. Pingen-Preis neu rechnen); nicht beim ersten Rendern
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    box.current?.dispatchEvent(new Event("change", { bubbles: true }));
  }, [picked]);
  const list = [...attached, ...extra, ...docs].filter((d, i, a) => a.findIndex((x) => x.id === d.id) === i);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/documents/search?q=${encodeURIComponent(q.trim())}${pdfOnly ? "&pdf=1" : ""}`, { signal: ctrl.signal });
        if (res.ok) setHits(await res.json());
      } catch {
        // abgebrochen
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, pdfOnly]);

  const add = (d: Doc) => {
    setExtra((x) => (x.some((y) => y.id === d.id) ? x : [d, ...x]));
    setPicked((s) => new Set(s).add(d.id));
    setQ("");
    setHits([]);
  };
  const toggle = (id: string, on: boolean) =>
    setPicked((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  return (
    <div ref={box} className="space-y-1.5" data-testid="attachment-picker">
      <label className="flex items-center gap-1.5 text-sm font-medium">
        <Paperclip className="size-4" /> {label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            if (e.target.value.trim().length < 2) setHits([]);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          placeholder={t("attachSearch")}
          className="flex h-9 w-full rounded-lg border border-input bg-transparent pr-3 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          data-testid="attachment-search"
        />
        {hits.length > 0 && (
          <ul className="absolute z-50 mt-1 max-h-56 w-full overflow-auto rounded-lg border bg-popover p-1 shadow-md" data-testid="attachment-hits">
            {hits.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => add(d)} className="flex w-full flex-col items-start rounded px-2 py-1 text-left text-sm hover:bg-muted">
                  <span className="truncate">{d.name}</span>
                  {d.hint && <span className="text-xs text-muted-foreground">{d.hint}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {list.length > 0 && (
        <div className="max-h-40 space-y-1 overflow-auto rounded-lg border p-2">
          {list.map((d) => (
            <label key={d.id} className={cn("flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted")}>
              <input type="checkbox" name="documentIds" value={d.id} checked={picked.has(d.id)} onChange={(e) => toggle(d.id, e.target.checked)} className="size-4" />
              <span className="truncate">{d.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
