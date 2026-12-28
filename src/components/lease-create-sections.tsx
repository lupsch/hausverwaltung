"use client";

import { useRef, useState } from "react";
import { Plus, X, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Opt = { value: string; label: string };

const selectCls = cn(
  "flex h-9 w-full rounded-lg border border-input bg-transparent px-3 py-1 text-sm shadow-xs",
  "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 outline-none dark:bg-input/30",
);

/** Abschnitt im breiten Vertragsdialog */
export function FormSection({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border p-3" data-testid={testId}>
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

function useRows(initial = 0) {
  const [rows, setRows] = useState<number[]>(() => Array.from({ length: initial }, (_, i) => i));
  const next = useRef(initial);
  return {
    rows,
    add: () => setRows((r) => [...r, next.current++]),
    remove: (id: number) => setRows((r) => r.filter((x) => x !== id)),
  };
}

function RemoveBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="icon" aria-label={label} title={label} onClick={onClick}>
      <X className="size-4" />
    </Button>
  );
}

/** Datum + n Jahre (JJJJ-MM-TT); 29.2. wird zum 28.2. */
export function addYears(isoDate: string, n: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return "";
  const last = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
  return `${y + n}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

type Step = { id: number; date: string; rent: string };

/** Mietart: fest, Staffel (Stufen ab Datum) oder Index (Basisindex); Felder je nach Auswahl */
export function RentTypeFields({
  types, labels,
}: {
  types: Opt[];
  labels: { rentType: string; stepFrom: string; stepRent: string; addStep: string; plusYears: [string, string]; indexBase: string; indexBaseDate: string; remove: string };
}) {
  const [type, setType] = useState("FEST");
  const [steps, setSteps] = useState<Step[]>([]);
  const next = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  // neue Stufe: Datum = letzte Stufe (sonst Vertragsbeginn) + n Jahre, Miete = letzte Stufe (sonst Kaltmiete)
  const addStep = (years: number | null, root?: HTMLElement | null) => {
    const form = (root ?? box.current)?.closest("form");
    const dates = box.current ? Array.from(box.current.querySelectorAll<HTMLInputElement>('input[name="staffel.date"]')) : [];
    const rents = box.current ? Array.from(box.current.querySelectorAll<HTMLInputElement>('input[name="staffel.rent"]')) : [];
    const baseDate = dates.at(-1)?.value || (form?.elements.namedItem("startDate") as HTMLInputElement | null)?.value || "";
    const baseRent = rents.at(-1)?.value || (form?.elements.namedItem("rentCold") as HTMLInputElement | null)?.value || "";
    const date = years && baseDate ? addYears(baseDate, years) : "";
    setSteps((st) => [...st, { id: next.current++, date, rent: years ? baseRent : "" }]);
  };
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="rentType">{labels.rentType}</Label>
        <select
          id="rentType" name="rentType" value={type} className={selectCls} data-testid="lease-rent-type"
          onChange={(e) => { setType(e.target.value); if (e.target.value === "STAFFEL" && steps.length === 0) addStep(1, e.currentTarget); }}
        >
          {types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      {type === "STAFFEL" && (
        <div ref={box} className="space-y-2" data-testid="lease-staffel">
          {steps.map((st) => (
            <div key={st.id} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">{labels.stepFrom}</Label>
                <Input name="staffel.date" type="date" required aria-label={labels.stepFrom} defaultValue={st.date} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">{labels.stepRent}</Label>
                <Input name="staffel.rent" type="number" step="0.01" min="0" required aria-label={labels.stepRent} defaultValue={st.rent} />
              </div>
              <RemoveBtn label={labels.remove} onClick={() => setSteps((x) => x.filter((y) => y.id !== st.id))} />
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {[1, 2].map((n) => (
              <Button key={n} type="button" variant="outline" size="sm" onClick={() => addStep(n)} data-testid={`lease-staffel-plus${n}`}>
                <Plus className="size-4" />
                {labels.plusYears[n - 1]}
              </Button>
            ))}
            <Button type="button" variant="ghost" size="sm" onClick={() => addStep(null)} data-testid="lease-staffel-add">
              <Plus className="size-4" />
              {labels.addStep}
            </Button>
          </div>
        </div>
      )}
      {type === "INDEX" && (
        <div className="grid grid-cols-2 gap-2" data-testid="lease-index">
          <div className="space-y-1">
            <Label htmlFor="indexBase">{labels.indexBase}</Label>
            <Input id="indexBase" name="indexBase" type="number" step="0.1" min="0" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="indexBaseDate">{labels.indexBaseDate}</Label>
            <Input id="indexBaseDate" name="indexBaseDate" type="month" />
          </div>
        </div>
      )}
    </div>
  );
}

/** Weitere Mietbestandteile (Stellplatz, Pauschale …) als Zeilen */
export function ExtraComponentRows({ types, labels }: { types: Opt[]; labels: { type: string; amount: string; note: string; add: string; remove: string } }) {
  const r = useRows(0);
  return (
    <div className="space-y-2" data-testid="lease-extra-components">
      {r.rows.map((id) => (
        <div key={id} className="grid grid-cols-[1fr_8rem_1fr_auto] items-end gap-2">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">{labels.type}</Label>
            <select name="extra.type" className={selectCls} aria-label={labels.type}>
              {types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">{labels.amount}</Label>
            <Input name="extra.amount" type="number" step="0.01" min="0" required aria-label={labels.amount} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">{labels.note}</Label>
            <Input name="extra.note" aria-label={labels.note} />
          </div>
          <RemoveBtn label={labels.remove} onClick={() => r.remove(id)} />
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={r.add} data-testid="lease-extra-add">
        <Plus className="size-4" />
        {labels.add}
      </Button>
    </div>
  );
}

/** Mehrere Dateien wählen (auch nacheinander), je Datei eine Kategorie; entfernen möglich */
export function MultiFileField({ categories, labels }: { categories: Opt[]; labels: { pick: string; category: string; remove: string } }) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const sync = (list: File[]) => {
    setFiles(list);
    if (!input.current) return;
    const dt = new DataTransfer();
    for (const f of list) dt.items.add(f);
    input.current.files = dt.files;
  };
  return (
    <div className="space-y-2" data-testid="lease-files">
      <input
        ref={input} type="file" name="files" multiple className="hidden" data-testid="lease-files-input"
        onChange={(e) => {
          const added = Array.from(e.currentTarget.files ?? []);
          // ohne Abgleich ersetzt eine neue Auswahl die alte; so kommen Dateien dazu
          const known = new Set(files.map((f) => `${f.name}|${f.size}`));
          sync([...files, ...added.filter((f) => !known.has(`${f.name}|${f.size}`))]);
        }}
      />
      {files.map((f, i) => (
        <div key={`${f.name}|${f.size}`} className="grid grid-cols-[auto_1fr_10rem_auto] items-center gap-2 rounded-lg border px-2 py-1">
          <FileText className="size-4 text-muted-foreground" />
          <span className="truncate text-sm" title={f.name}>{f.name}</span>
          <select name="fileCategory" defaultValue="VERTRAG" className={selectCls} aria-label={labels.category}>
            {categories.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <RemoveBtn label={labels.remove} onClick={() => sync(files.filter((_, j) => j !== i))} />
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
        <Plus className="size-4" />
        {labels.pick}
      </Button>
    </div>
  );
}

/** Notizen gleich mit anlegen: je Zeile Titel, Text, angeheftet */
export function NoteRows({ labels }: { labels: { title: string; body: string; pinned: string; add: string; remove: string } }) {
  const r = useRows(0);
  const [pinned, setPinned] = useState<Record<number, boolean>>({});
  return (
    <div className="space-y-2" data-testid="lease-notes-rows">
      {r.rows.map((id) => (
        <div key={id} className="space-y-2 rounded-lg border p-2">
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
            <Input name="noteRow.title" required placeholder={labels.title} aria-label={labels.title} />
            <label className="flex items-center gap-1 text-sm">
              <input type="checkbox" className="size-4" checked={!!pinned[id]} onChange={(e) => { const v = e.currentTarget.checked; setPinned((p) => ({ ...p, [id]: v })); }} />
              {labels.pinned}
            </label>
            <RemoveBtn label={labels.remove} onClick={() => r.remove(id)} />
          </div>
          <input type="hidden" name="noteRow.pinned" value={pinned[id] ? "1" : ""} />
          <textarea
            name="noteRow.body" rows={3} aria-label={labels.body} placeholder={labels.body}
            className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={r.add} data-testid="lease-note-add">
        <Plus className="size-4" />
        {labels.add}
      </Button>
    </div>
  );
}
