"use client";

import { useSyncExternalStore, type ReactNode } from "react";

// Zustand im localStorage; Änderungen in diesem Tab über ein eigenes Ereignis
const EVT = "havewa-fold";
const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
};

/**
 * Macht die Karte darin einklappbar: Klick auf den Kartentitel klappt den Inhalt ein bzw. aus.
 * Der Zustand wird je id im Browser gemerkt.
 */
export function Fold({ id, defaultOpen = true, children }: { id: string; defaultOpen?: boolean; children: ReactNode }) {
  const stored = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(`fold:${id}`),
    () => null,
  );
  const open = stored == null ? defaultOpen : stored === "1";
  return (
    <div
      data-fold={open ? "open" : "closed"}
      data-testid={`fold-${id}`}
      className={
        "empty:hidden [&>[data-slot=card]>[data-slot=card-header]_[data-slot=card-title]]:cursor-pointer [&>[data-slot=card]>[data-slot=card-header]_[data-slot=card-title]]:select-none " +
        "[&>[data-slot=card]>[data-slot=card-header]_[data-slot=card-title]]:before:inline-block [&>[data-slot=card]>[data-slot=card-header]_[data-slot=card-title]]:before:w-3 [&>[data-slot=card]>[data-slot=card-header]_[data-slot=card-title]]:before:text-muted-foreground " +
        (open
          ? "[&>[data-slot=card]>[data-slot=card-header]_[data-slot=card-title]]:before:content-['▾']"
          : "[&>[data-slot=card]>[data-slot=card-header]_[data-slot=card-title]]:before:content-['▸'] [&>[data-slot=card]>[data-slot=card-content]]:hidden [&>[data-slot=card]>[data-slot=card-footer]]:hidden")
      }
      onClick={(e) => {
        const title = (e.target as HTMLElement).closest("[data-slot=card-title]");
        // nur der Titel der eigenen Karte, nicht verschachtelter Karten
        if (!title || title.closest("[data-slot=card]")?.parentElement !== e.currentTarget) return;
        window.localStorage.setItem(`fold:${id}`, open ? "0" : "1");
        window.dispatchEvent(new Event(EVT));
      }}
    >
      {children}
    </div>
  );
}
