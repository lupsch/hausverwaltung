"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** „Weitere Filter“: Knopf in der Filterzeile, Felder darunter; offen, solange einer davon gesetzt ist. */
export function MoreFilters({ label, active, children }: { label: string; active: number; children: ReactNode }) {
  const [open, setOpen] = useState(active > 0);
  return (
    <>
      <Button type="button" size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="more-filters">
        <SlidersHorizontal className="size-4" />
        {label}
        {active > 0 && <Badge variant="secondary">{active}</Badge>}
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
      </Button>
      <div className={cn("basis-full flex-wrap items-center gap-2", open ? "flex" : "hidden")} data-testid="more-filters-body">
        {children}
      </div>
    </>
  );
}
