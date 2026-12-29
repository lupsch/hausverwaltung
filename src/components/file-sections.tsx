"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Reiter der Wohnungs-/Hausakte: gewählter Abschnitt steht in der Adresse (?section=…), Inhalte sind schon gerendert
const EVT = "havewa-section";
const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("popstate", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("popstate", cb);
  };
};
const useSection = (fallback: string) =>
  useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(window.location.search).get("section") ?? fallback,
    () => fallback,
  );

export function FileSectionBar({ tabs, fallback }: { tabs: { id: string; label: string; count?: number }[]; fallback: string }) {
  const active = useSection(fallback);
  const current = tabs.some((x) => x.id === active) ? active : fallback;
  return (
    <div role="tablist" className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl bg-muted p-1" data-testid="file-sections">
      {tabs.map((x) => (
        <button
          key={x.id}
          type="button"
          role="tab"
          aria-selected={x.id === current}
          data-testid={`file-section-${x.id}`}
          className={cn(
            "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            x.id === current ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
          onClick={() => {
            const u = new URL(window.location.href);
            if (x.id === fallback) u.searchParams.delete("section");
            else u.searchParams.set("section", x.id);
            // ohne eigenen Zustand, damit Next die Adresse übernimmt und nach dem Speichern beim Reiter bleibt
            window.history.replaceState(null, "", u);
            window.dispatchEvent(new Event(EVT));
          }}
        >
          {x.label}
          {x.count ? <span className="ml-1.5 rounded-full bg-background/70 px-1.5 text-xs text-muted-foreground">{x.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function FileSection({ id, ids, fallback, className, children }: { id: string; ids: string[]; fallback: string; className?: string; children: ReactNode }) {
  const active = useSection(fallback);
  const current = ids.includes(active) ? active : fallback;
  return (
    <div role="tabpanel" hidden={current !== id} data-testid={`file-panel-${id}`} className={cn("space-y-6", className)}>
      {children}
    </div>
  );
}
