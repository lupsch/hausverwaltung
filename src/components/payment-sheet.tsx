"use client";

import type { ReactNode } from "react";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/** Umsatz als Seitenleiste über den Kontobewegungen; offen, solange die Adresse ihn nennt (?pay=). */
export function PaymentSheet({ title, closeHref, wide, children }: { title: ReactNode; closeHref: string; wide?: boolean; children: ReactNode }) {
  const router = useRouter();
  return (
    <Sheet open onOpenChange={(open) => !open && router.replace(closeHref, { scroll: false })}>
      <SheetContent side="right" className={cn("w-[92vw] gap-0 overflow-y-auto", wide ? "sm:max-w-2xl" : "sm:max-w-md")} data-testid="payment-sheet">
        <SheetHeader className="border-b">
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="space-y-4 p-4 text-sm">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
