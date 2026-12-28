"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Zeitleiste der Maßnahmen: Klick auf ein Jahr zeigt nur dessen Maßnahmen, erneuter Klick alle. */
export function MeasureYearFilter({
  years,
  children,
}: {
  years: { year: number; total: string; count: string; title: string }[];
  children: ReactNode;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelectorAll<HTMLElement>("[data-measure-year]").forEach((el) => {
      el.hidden = sel != null && el.dataset.measureYear !== String(sel);
    });
  }, [sel]);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {years.map((y) => (
          <button
            key={y.year}
            type="button"
            title={y.title}
            aria-pressed={sel === y.year}
            data-testid={`measure-year-${y.year}`}
            onClick={() => setSel((s) => (s === y.year ? null : y.year))}
            className={cn(
              "rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted",
              sel === y.year && "border-primary bg-primary/5 ring-1 ring-primary",
            )}
          >
            <div className="text-xs text-muted-foreground">{y.year}</div>
            <div className="font-medium">{y.total}</div>
            <div className="text-xs text-muted-foreground">{y.count}</div>
          </button>
        ))}
      </div>
      <div ref={list}>{children}</div>
    </>
  );
}
