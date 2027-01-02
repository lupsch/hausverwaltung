"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Plus, Printer, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  layoutPlate, parsePlates, PLATE_ALIGN, PLATE_FONTS, PLATE_JOIN, PLATE_NAMES, PLATE_PRESETS, plateLines, plateText, PT, textX,
  type Plate, type PlatePerson,
} from "@/lib/nameplates";
import { saveNameplates } from "@/server/actions/nameplates";

const AREA = "flex min-h-9 w-full rounded-lg border border-input bg-transparent px-3 py-1.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";
const FIELD = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm dark:bg-input/30";
// Schriften mit den Maßen der PDF-Schriften
const FAMILY = { SANS: "'Liberation Sans', Arial, Helvetica, sans-serif", SERIF: "'Times New Roman', 'Liberation Serif', Times, serif", MONO: "'Courier New', 'Liberation Mono', Courier, monospace" };

let canvas: CanvasRenderingContext2D | null = null;
function measureWith(p: Plate) {
  canvas ??= document.createElement("canvas").getContext("2d");
  return (s: string) => {
    if (!canvas) return s.length * 0.55;
    canvas.font = `${p.bold ? "bold " : ""}100px ${FAMILY[p.font]}`;
    return canvas.measureText(s).width / 100;
  };
}

function Preview({ plate: p, lines }: { plate: Plate; lines: string[] }) {
  const l = layoutPlate(p, lines, measureWith(p));
  return (
    <svg
      viewBox={`0 0 ${p.width} ${p.height}`}
      style={{ width: `${p.width}mm` }}
      className="block h-auto max-w-full shadow-sm ring-1 ring-foreground/15"
      data-testid="plate-preview"
      role="img"
      aria-label={`${p.name}: ${lines.join(" ")}`}
    >
      <rect width={p.width} height={p.height} fill={p.background} />
      {p.border > 0 && <rect x={p.border / 2} y={p.border / 2} width={p.width - p.border} height={p.height - p.border} fill="none" stroke={p.color} strokeWidth={p.border} />}
      {lines.map((s, i) => (
        <text
          key={i} x={textX(p, l.pad)} y={l.baselines[i]} fill={p.color} fontSize={l.size / PT} fontFamily={FAMILY[p.font]} fontWeight={p.bold ? 700 : 400}
          textAnchor={p.align === "left" ? "start" : p.align === "right" ? "end" : "middle"}
        >
          {s}
        </text>
      ))}
    </svg>
  );
}

interface LeaseItem { id: string; unit: string; persons: PlatePerson[]; text: string; future: boolean }

export function NameplatesDialog({ propertyId, plates: initial, leases }: { propertyId: string; plates: Plate[]; leases: LeaseItem[] }) {
  const t = useTranslations("nameplates");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  // Zahlen beim Tippen als Text halten, damit „62,“ nicht verspringt
  const [rows, setRows] = useState<(Omit<Plate, "width" | "height" | "count" | "border" | "size"> & Record<"width" | "height" | "count" | "border" | "size", string>)[]>([]);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [active, setActive] = useState("");

  const dec = (n: number) => (locale === "en" ? String(n) : String(n).replace(".", ","));
  const toRow = (p: Plate) => ({ ...p, width: dec(p.width), height: dec(p.height), count: String(p.count), border: dec(p.border), size: p.size ? dec(p.size) : "" });
  const onOpenChange = (next: boolean) => {
    if (next) {
      setRows(initial.map(toRow));
      setTexts(Object.fromEntries(leases.map((l) => [l.id, l.text])));
      setPicked(leases.map((l) => l.id));
      setActive(initial[0].id);
    }
    setOpen(next);
  };
  const row = rows.find((r) => r.id === active) ?? rows[0];
  const plate = row && parsePlates([{ ...row, name: row.name || "–" }])![0];
  const set = (patch: Partial<(typeof rows)[number]>) => setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, ...patch } : r)));
  const shown = leases.filter((l) => picked.includes(l.id));
  const style = plate && PLATE_PRESETS.find((x) => (Object.keys(x.style) as (keyof typeof x.style)[]).every((k) => k === "size" || plate[k] === x.style[k]))?.id;

  const save = (print: boolean) => {
    // Fenster gleich beim Klick öffnen, sonst hält der Browser es für ein Pop-up
    const win = print ? window.open("", "_blank") : null;
    start(async () => {
      const fd = new FormData();
      fd.set("propertyId", propertyId);
      fd.set("plates", JSON.stringify(rows));
      fd.set("texts", JSON.stringify(texts));
      const res = await saveNameplates({}, fd).catch(() => ({ ok: false, error: tc("actionFailed") }));
      if (!res.ok) {
        win?.close();
        toast.error(res.error ?? tc("actionFailed"));
        return;
      }
      if (print) {
        const url = `/api/nameplates?${new URLSearchParams({ propertyId, leaseIds: picked.join(","), locale })}`;
        if (win) win.location.href = url;
        else window.location.href = url;
      } else {
        toast.success(tc("saved"));
        setOpen(false);
      }
      router.refresh();
    });
  };

  const num = (key: "width" | "height" | "count" | "border" | "size", label: string, placeholder?: string) => (
    <div className="space-y-1">
      <Label htmlFor={`plate-${key}`}>{label}</Label>
      <Input id={`plate-${key}`} inputMode="decimal" value={row[key]} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value })} />
    </div>
  );
  const select = <K extends "font" | "align" | "names" | "join">(key: K, label: string, options: readonly string[]) => (
    <div className="space-y-1">
      <Label htmlFor={`plate-${key}`}>{label}</Label>
      <select id={`plate-${key}`} className={FIELD} value={row[key]} onChange={(e) => set({ [key]: e.target.value })}>
        {options.map((o) => <option key={o} value={o}>{t(`${key}Option.${o}` as "fontOption.SANS")}</option>)}
      </select>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="outline" size="sm" data-testid="nameplates" />}>
        <Tag className="size-4" />
        {t("button")}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl [&>*]:min-w-0">
        <DialogHeader><DialogTitle>{t("title")}</DialogTitle></DialogHeader>
        {row && plate && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1" role="tablist">
              {rows.map((r) => (
                <Button key={r.id} size="sm" role="tab" aria-selected={r.id === row.id} variant={r.id === row.id ? "secondary" : "ghost"} onClick={() => setActive(r.id)} data-testid={`plate-tab-${r.id}`}>
                  {r.name || "–"}
                </Button>
              ))}
              <Button
                size="icon-sm" variant="ghost" aria-label={t("add")} title={t("add")} data-testid="plate-add" disabled={rows.length >= 20}
                onClick={() => {
                  const id = `p${Date.now().toString(36)}`;
                  setRows((rs) => [...rs, { ...row, id, name: t("newPlate") }]);
                  setActive(id);
                }}
              >
                <Plus className="size-4" />
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="col-span-2 space-y-1 sm:col-span-1">
                <Label htmlFor="plate-name">{t("name")}</Label>
                <div className="flex gap-1">
                  <Input id="plate-name" value={row.name} onChange={(e) => set({ name: e.target.value })} />
                  {rows.length > 1 && (
                    <Button
                      size="icon" variant="ghost" aria-label={tc("delete")} title={tc("delete")} data-testid="plate-remove"
                      onClick={() => {
                        const rest = rows.filter((r) => r.id !== row.id);
                        setRows(rest);
                        setActive(rest[0].id);
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
              </div>
              {num("width", t("width"))}
              {num("height", t("height"))}
              {num("count", t("count"))}
              <div className="space-y-1">
                <Label htmlFor="plate-style">{t("style")}</Label>
                <select
                  id="plate-style" className={FIELD} value={style ?? ""}
                  onChange={(e) => {
                    const s = PLATE_PRESETS.find((x) => x.id === e.target.value)?.style;
                    if (s) set({ font: s.font, bold: s.bold, align: s.align, color: s.color, background: s.background, border: dec(s.border) });
                  }}
                >
                  {!style && <option value="">{t("styleOption.own")}</option>}
                  {PLATE_PRESETS.map((x) => <option key={x.id} value={x.id}>{t(`styleOption.${x.id}`)}</option>)}
                </select>
              </div>
              {select("font", t("font"), PLATE_FONTS)}
              {num("size", t("size"), t("auto"))}
              {select("align", t("align"), PLATE_ALIGN)}
              {select("names", t("names"), PLATE_NAMES)}
              {select("join", t("join"), PLATE_JOIN)}
              {num("border", t("border"))}
              <div className="flex items-end gap-3">
                {(["color", "background"] as const).map((k) => (
                  <div key={k} className="space-y-1">
                    <Label htmlFor={`plate-${k}`}>{t(k)}</Label>
                    <input id={`plate-${k}`} type="color" value={row[k]} onChange={(e) => set({ [k]: e.target.value })} className="h-9 w-14 rounded-md border border-input bg-transparent p-1" />
                  </div>
                ))}
              </div>
              <div className="col-span-2 flex flex-wrap gap-4 sm:col-span-4">
                {(["bold", "unit"] as const).map((k) => (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="size-4" checked={row[k]} onChange={(e) => set({ [k]: e.target.checked })} data-testid={`plate-${k}`} />
                    {t(k)}
                  </label>
                ))}
              </div>
            </div>
            <ul className="divide-y rounded-lg border">
              {leases.map((l) => (
                <li key={l.id} className="grid items-center gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                  <div className="space-y-1">
                    <label className="flex items-center gap-2 text-sm font-medium">
                      {leases.length > 1 && (
                        <input
                          type="checkbox" className="size-4" checked={picked.includes(l.id)} data-testid={`plate-lease-${l.id}`}
                          onChange={(e) => setPicked((p) => (e.target.checked ? [...p, l.id] : p.filter((x) => x !== l.id)))}
                        />
                      )}
                      {l.unit}
                      {l.future && <span className="font-normal text-muted-foreground">{t("future")}</span>}
                    </label>
                    <textarea
                      rows={1} className={AREA} aria-label={`${t("text")} ${l.unit}`} value={texts[l.id] ?? ""} maxLength={200}
                      placeholder={plateText(l.persons, plate.names, plate.join)} onChange={(e) => setTexts((x) => ({ ...x, [l.id]: e.target.value }))}
                    />
                  </div>
                  <Preview plate={plate} lines={plateLines(plate, { ...l, text: texts[l.id] })} />
                </li>
              ))}
            </ul>
          </div>
        )}
        <DialogFooter className="sticky -bottom-4 z-10 bg-muted">
          <Button variant="outline" disabled={pending} onClick={() => save(false)} data-testid="plate-save">{tc("save")}</Button>
          <Button disabled={pending || !shown.length} onClick={() => save(true)} data-testid="plate-print">
            <Printer className="size-4" />
            {t("print")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
