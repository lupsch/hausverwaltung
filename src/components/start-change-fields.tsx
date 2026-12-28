"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";

type Opt = { value: string; label: string };
const FIELD = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm dark:bg-input/30";

/** Mietvertrag und Checklisten-Vorlage beim Start; die Vorlagen hängen vom Objekt des Vertrags ab. */
export function StartChangeFields({
  leases,
  leaseId,
  templates,
}: {
  leases: (Opt & { propertyId: string })[];
  leaseId?: string;
  templates: Record<string, Opt[]>;
}) {
  const t = useTranslations("tenantChange");
  const [lease, setLease] = useState(leaseId ?? leases[0]?.value ?? "");
  const property = leases.find((l) => l.value === lease)?.propertyId ?? "";
  const opts = templates[property] ?? [];
  return (
    <>
      {leaseId ? (
        <input type="hidden" name="leaseId" value={leaseId} />
      ) : (
        <div className="space-y-2">
          <Label htmlFor="leaseId">{t("oldLease")}</Label>
          <select id="leaseId" name="leaseId" className={FIELD} value={lease} onChange={(e) => setLease(e.target.value)} required>
            {leases.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {opts.length > 1 && (
        <div className="space-y-2">
          <Label htmlFor="template">{t("templateSelect")}</Label>
          <select key={property} id="template" name="template" className={FIELD} defaultValue={opts[0].value} data-testid="start-template">
            {opts.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </>
  );
}
