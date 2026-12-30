"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, Printer, Mail, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { outboxToast } from "@/components/outbox-toast";
import { createDunning, emailDunning } from "@/server/actions/finances";
import { letterDunning } from "@/server/actions/letters";
import { ShippingFields, type ProviderInfo } from "@/components/letter-dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { defaultPayUntil } from "@/lib/dunning";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const noop = () => {};

// Bündelt Erstellen + Drucken + Versenden einer Mahnung in einem Popup (#28).
// Die Mahnung wird beim ersten Aktions-Klick erstellt (14-Tage-Sperre greift),
// weitere Aktionen im selben Dialog nutzen dieselbe Mahnung (kein Doppel-Level).
export function DunningDialog({
  chargeId,
  leaseId,
  renterName,
  hasEmail,
  providers = [],
  from,
}: {
  chargeId?: string;
  leaseId?: string; // statt chargeId: ein Schreiben über alles Überfällige des Vertrags
  renterName: string;
  hasEmail: boolean;
  /** nächste Stufe erst ab diesem Tag möglich (Mindestabstand): Datum statt Knopf */
  from?: string;
  providers?: ProviderInfo[]; // eingerichtete Briefanbieter → „Per Brief senden“ (#78)
}) {
  const t = useTranslations("finances");
  const tRoot = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState(false);
  const [payUntil, setPayUntil] = useState(defaultPayUntil);
  const [pending, start] = useTransition();
  const shipping = useRef<HTMLFormElement>(null);

  function target(fd: FormData) {
    fd.set("payUntil", payUntil);
    if (leaseId) fd.set("leaseId", leaseId);
    else fd.set("chargeId", chargeId ?? "");
    return fd;
  }

  function form() {
    return target(new FormData());
  }

  // Mahnung genau einmal je Dialog-Öffnung erstellen; Fehler (z. B. 14-Tage-Sperre)
  // stoppt die Aktion. Gibt true zurück, wenn eine Mahnung vorliegt.
  async function ensureCreated(): Promise<boolean> {
    if (created) return true;
    const res = await createDunning({}, form());
    if (res.error) {
      toast.error(res.error);
      return false;
    }
    setCreated(true);
    return true;
  }

  function onOpenChange(v: boolean) {
    setOpen(v);
    if (!v) setCreated(false);
    else setPayUntil(defaultPayUntil());
  }

  const doPrint = () =>
    start(async () => {
      if (!(await ensureCreated())) return;
      window.open(leaseId ? `/api/dunning/${leaseId}/pdf?by=lease` : `/api/dunning/${chargeId}/pdf`, "_blank", "noopener");
      router.refresh();
    });

  const doEmail = () =>
    start(async () => {
      if (!hasEmail) {
        toast.error(t("dunNoEmail"));
        return;
      }
      if (!(await ensureCreated())) return;
      const res = await emailDunning({}, form());
      if (res.error) {
        toast.error(res.error);
        return;
      }
      outboxToast(tRoot, res.notice, t("dunEmailed"));
      onOpenChange(false);
      router.refresh();
    });

  const doLetter = () =>
    start(async () => {
      if (!(await ensureCreated())) return;
      const fd = target(shipping.current ? new FormData(shipping.current) : new FormData());
      const res = await letterDunning({}, fd);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      outboxToast(tRoot, res.notice, tRoot("letters.sent"));
      onOpenChange(false);
      router.refresh();
    });

  // Offener Dialog bleibt: Nach dem Drucken ist die Stufe gesetzt, Mail und Brief gehören noch zum selben Schreiben
  if (from && !open) return <span className="text-xs whitespace-nowrap text-muted-foreground" data-testid="dun-from">{tRoot("dunningView.stepFrom", { date: from })}</span>;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={<Button variant="ghost" size="icon" aria-label={t("dun")} title={t("dun")} />}
      >
        <Bell className="size-4" />
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("dunTitle")}</DialogTitle>
          <DialogDescription>{t("dunConfirm", { name: renterName || "—" })}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="dun-pay-until">{t("dunPayUntil")}</Label>
          <Input id="dun-pay-until" type="date" value={payUntil} min={new Date().toISOString().slice(0, 10)} disabled={created}
            onChange={(e) => setPayUntil(e.target.value)} className="w-44" data-testid="dun-pay-until" />
        </div>
        {providers.length > 0 && (
          <form ref={shipping} onSubmit={(e) => e.preventDefault()}>
            {leaseId ? <input type="hidden" name="leaseId" value={leaseId} /> : <input type="hidden" name="chargeId" value={chargeId ?? ""} />}
            <ShippingFields providers={providers} allowNone={false} onProvider={noop} priceKind="dunning" />
          </form>
        )}
        <DialogFooter className="flex-wrap">
          <DialogClose render={<Button variant="ghost" disabled={pending} />}>{t("dunCancel")}</DialogClose>
          <Button variant="outline" onClick={doPrint} disabled={pending}>
            <Printer className="size-4" /> {t("dunPrint")}
          </Button>
          <Button onClick={doEmail} disabled={pending || !hasEmail} title={hasEmail ? undefined : t("dunNoEmail")}>
            <Mail className="size-4" /> {t("dunEmail")}
          </Button>
          {providers.length > 0 && (
            <Button onClick={doLetter} disabled={pending}>
              <Send className="size-4" /> {t("dunLetter")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
