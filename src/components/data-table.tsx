"use client";

import {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search, X } from "lucide-react";
import { ColumnsCtx, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { useTableColumns } from "@/components/table-columns";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { money } from "@/lib/format";
import type { Currency } from "@/lib/currency";
import {
  applyTableQuery,
  nextSort,
  parseSort,
  readTableQuery,
  withFilterDefaults,
  filterParam,
  sameSort,
  toCsv,
  writeTableQuery,
  type SortDir,
  type SortState,
  type SortValue,
  type TableQuery,
  type TableRowData,
} from "@/lib/data-table";

// Einheitliches Sortieren und Filtern für Tabellen. Die Seiten bleiben Server Components und rendern
// ihre Zellen wie bisher; statt TableHead/TableBody/TableRow nehmen sie SortHead/DataBody/DataRow und
// geben je Zeile Sortierwerte, Suchtext und Filterwerte mit. Der Zustand steht in der URL
// (?sort=start:desc&q=…&f.status=active, mit Präfix `id.` bei mehreren Tabellen je Seite).

export interface FilterDef {
  col: string;
  label: string;
  options: { value: string; label: string }[];
  /** Vorauswahl ohne URL-Parameter, z. B. nur aktive Verträge; „alle“ steht dann als f.<spalte>=* in der URL */
  defaultValue?: string;
  /** feste Reihenfolge (Ablauf, Ja/Nein …) statt alphabetisch nach Beschriftung */
  ordered?: boolean;
}

const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" });

interface Ctx {
  /** wirksame Abfrage: ohne sort-Parameter gilt die Standardsortierung der Tabelle */
  query: TableQuery;
  defaultSort: SortState | null;
  /** Server sortiert (Seiten mit Blättern): Zeilen nicht umordnen oder filtern */
  server: boolean;
  update: (q: Partial<TableQuery>) => void;
  setCounts: (visible: number, total: number) => void;
}

const TableCtx = createContext<Ctx | null>(null);

function useTableCtx(): Ctx {
  const ctx = useContext(TableCtx);
  if (!ctx) throw new Error("SortHead/DataBody müssen in <DataTable> stehen");
  return ctx;
}

/**
 * Text einer Zelle für den CSV-Export (#368): untereinander stehende Zeilen mit „ · “ getrennt, nebeneinander
 * stehende Teile mit Leerzeichen. textContent allein klebt „132,25“ und „8 Ablesungen“ zu einer Zahl zusammen.
 */
function cellText(el: Element): string {
  const spaced = /flex|grid/.test(getComputedStyle(el).display);
  let out = "";
  let line = false; // davor stand ein Block
  for (const n of el.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) {
      const s = (n.textContent ?? "").replace(/\s+/g, " ");
      if (!s.trim()) {
        if (!line && out) out += " ";
        continue;
      }
      out += (line && out.trim() ? " · " : spaced && out ? " " : "") + s;
      line = false;
    } else if (n instanceof HTMLElement || n instanceof HTMLBRElement) {
      const display = getComputedStyle(n).display;
      if (display === "none") continue;
      const block = n.tagName === "BR" || !/^(inline|contents)/.test(display);
      const s = cellText(n);
      if (s) out += (out.trim() ? ((block && !spaced) || line ? " · " : spaced || /^inline-/.test(display) ? " " : "") : "") + s;
      line = block && !spaced && (line || !!s || n.tagName === "BR");
    }
  }
  return el.tagName === "TD" || el.tagName === "TH" || !/^inline$/.test(getComputedStyle(el).display) ? out.replace(/\s+/g, " ").trim() : out;
}

export function DataTable({
  id,
  name,
  off,
  filters = [],
  search = true,
  csvName,
  csvColumns,
  defaultSort,
  server = false,
  children,
}: {
  /**
   * Sortierung übernimmt der Server (lange Listen mit Blättern): Klick auf einen Spaltenkopf lädt die Seite
   * mit ?sort=… neu und springt auf Seite 1; die Tabelle ordnet selbst nichts um. Suche und Filter dann aus.
   */
  server?: boolean;
  /** Standardsortierung ohne URL-Parameter, z. B. "start:desc" (neuester Vertrag zuerst) */
  defaultSort?: string;
  /** URL-Präfix, nötig wenn mehrere Tabellen auf einer Seite stehen */
  id?: string;
  /** Spaltenauswahl: fester Name der Tabelle, unter dem die Auswahl je Benutzer gespeichert ist; ohne Angabe keine Auswahl */
  name?: string;
  /** Spalten (`col`), die ohne eigene Auswahl ausgeblendet sind */
  off?: string[];
  filters?: FilterDef[];
  /** Suchfeld anzeigen */
  search?: boolean;
  /** Dateiname für den CSV-Export der sichtbaren Zeilen; ohne Angabe kein Export */
  csvName?: string;
  /** eigene Spaltenköpfe für den Export; die Werte kommen dann aus `csv` der DataRow statt aus den Zellen */
  csvColumns?: string[];
  children: ReactNode;
}) {
  const t = useTranslations("table");
  const params = useSearchParams();
  const pathname = usePathname();
  const def = useMemo(() => parseSort(defaultSort), [defaultSort]);
  // Zustand lokal halten und in die URL spiegeln. Nur über useSearchParams zu gehen reicht nicht:
  // history.replaceState wird von Next.js nicht in jedem Fall übernommen.
  const [qs, setQs] = useState(() => params.toString());
  const [synced, setSynced] = useState(() => params.toString());
  if (params.toString() !== synced) {
    // Navigation von außen (Link, Zurück-Taste): URL gewinnt
    setSynced(params.toString());
    setQs(params.toString());
  }
  // Vorauswahl je Filterspalte als stabiler Schlüssel (filters ist je Render ein neues Array)
  const defaultsKey = JSON.stringify(Object.fromEntries(filters.filter((f) => f.defaultValue).map((f) => [f.col, f.defaultValue])));
  const query = useMemo(() => {
    const q = readTableQuery(new URLSearchParams(qs), id);
    return { ...q, sort: q.sort ?? def, filters: withFilterDefaults(q.filters, JSON.parse(defaultsKey) as Record<string, string>) };
  }, [qs, id, def, defaultsKey]);
  const [text, setText] = useState(query.q);
  const [counts, setCountsState] = useState<{ visible: number; total: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { ctx: columns, picker } = useTableColumns(name, off);

  const update = useCallback(
    (q: Partial<TableQuery>) => {
      // Standardsortierung nicht in die URL schreiben
      const patch = "sort" in q && sameSort(q.sort ?? null, def) ? { ...q, sort: null } : q;
      const params = writeTableQuery(new URLSearchParams(window.location.search), patch, id);
      if (server) {
        // neue Sortierung gilt ab Seite 1
        params.delete("page");
        const url = params.toString() ? `${pathname}?${params}` : pathname;
        router.replace(url, { scroll: false });
        return;
      }
      const next = params.toString();
      setQs(next);
      // null als state: so übernimmt Next.js die URL, ohne den Server neu zu fragen
      window.history.replaceState(null, "", next ? `${pathname}?${next}` : pathname);
    },
    [id, pathname, def, server, router],
  );

  // Suche verzögert in die URL schreiben, damit Tippen flüssig bleibt.
  useEffect(() => {
    if (text === query.q) return;
    const h = setTimeout(() => update({ q: text }), 200);
    return () => clearTimeout(h);
  }, [text, query.q, update]);

  const setCounts = useCallback((visible: number, total: number) => {
    setCountsState((c) => (c && c.visible === visible && c.total === total ? c : { visible, total }));
  }, []);

  // Export der sichtbaren Zeilen so, wie sie angezeigt werden (Text der Zellen, ohne Aktionsspalten).
  const exportCsv = () => {
    const table = box.current?.querySelector("table");
    if (!table) return;
    const heads = [...table.querySelectorAll("thead th")];
    const keep = (_: Element, i: number) => heads[i]?.getAttribute("data-csv") !== "false";
    const trs = [...table.querySelectorAll<HTMLElement>(csvColumns ? "tbody tr[data-csv-row]" : "tbody tr[data-row]")];
    const header = csvColumns ?? heads.filter(keep).map((h) => h.textContent?.replace(/\s+/g, " ").trim() ?? "");
    const rows = trs.map((tr) => (csvColumns ? (JSON.parse(tr.dataset.csvRow ?? "[]") as string[]) : [...tr.children].filter(keep).map(cellText)));
    const bom = String.fromCharCode(0xfeff); // Excel erkennt so UTF-8
    const blob = new Blob([bom + toCsv(header, rows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${csvName}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // Als Karten (Handy, Tablet) sind die Spaltenköpfe ausgeblendet: Sortierung dort als Auswahl
  const [sortCols, setSortCols] = useState<{ col: string; label: string }[]>([]);
  useEffect(() => {
    const heads = [...(box.current?.querySelectorAll<HTMLElement>("thead th[data-sort]") ?? [])];
    setSortCols(heads.map((h) => ({ col: h.dataset.sort!, label: h.textContent?.trim() ?? "" })));
  }, [columns]);
  const mobileSort = sortCols.length > 0 && (
    <div className="hidden items-center gap-1 group-has-data-[cards=on]/cards:flex">
      <select
        aria-label={t("sortBy")}
        value={query.sort?.col ?? ""}
        onChange={(e) => update({ sort: e.target.value ? { col: e.target.value, dir: query.sort?.dir ?? "asc" } : def })}
        className="h-8 max-w-44 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
      >
        <option value="">{t("sortBy")}</option>
        {sortCols.map((c) => (
          <option key={c.col} value={c.col}>{c.label}</option>
        ))}
      </select>
      {query.sort && (
        <Button
          variant="ghost" size="icon-sm" aria-label={t("sortFlip")} title={t("sortFlip")}
          onClick={() => update({ sort: { col: query.sort!.col, dir: query.sort!.dir === "asc" ? "desc" : "asc" } })}
        >
          {query.sort.dir === "asc" ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
        </Button>
      )}
    </div>
  );

  const active = !!query.q || Object.values(query.filters).some(Boolean);
  // Zurücksetzen nur, wenn etwas vom Standard abweicht (Vorauswahl zählt nicht)
  const changed = !!query.q || filters.some((f) => (query.filters[f.col] ?? "") !== (f.defaultValue ?? ""));
  const showToolbar = !!picker || (!server && (search || filters.length > 0 || !!csvName));

  return (
    <TableCtx.Provider value={{ query, defaultSort: def, server, update, setCounts }}>
      <div ref={box} className="group/cards">
        {showToolbar && (
          <div className="flex flex-wrap items-center gap-2 border-b p-2">
            {search && !server && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t("search")}
                  aria-label={t("search")}
                  className="h-8 w-56 rounded-lg border border-input bg-transparent pl-8 pr-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
            )}
            {filters.map((f) => (
              <select
                key={f.col}
                aria-label={f.label}
                value={query.filters[f.col] ?? ""}
                onChange={(e) => update({ filters: { [f.col]: filterParam(e.target.value, f.defaultValue) } })}
                className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
              >
                <option value="">{t("filterAll", { label: f.label })}</option>
                {(f.ordered ? f.options : [...f.options].sort(byLabel)).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ))}
            {mobileSort}
            {changed && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setText("");
                  update({ q: "", filters: Object.fromEntries(filters.map((f) => [f.col, ""])) });
                }}
              >
                <X className="size-4" />
                {t("reset")}
              </Button>
            )}
            <span className="ml-auto text-xs text-muted-foreground" aria-live="polite">
              {counts && !server && (active ? t("countFiltered", counts) : t("count", { total: counts.total }))}
            </span>
            {picker}
            {csvName && (
              <Button variant="outline" size="sm" onClick={exportCsv} title={t("csvHint")}>
                <Download className="size-4" />
                CSV
              </Button>
            )}
          </div>
        )}
        {!showToolbar && mobileSort && <div className="hidden border-b p-2 group-has-data-[cards=on]/cards:block">{mobileSort}</div>}
        <ColumnsCtx.Provider value={columns}>{children}</ColumnsCtx.Provider>
      </div>
    </TableCtx.Provider>
  );
}

/**
 * Sortierbarer Spaltenkopf. Ohne `col` ein normaler Kopf (z. B. Aktionen). `firstDir` ist die Richtung beim
 * ersten Klick: "desc" für Datum und Beträge (neueste bzw. höchste zuerst), sonst "asc".
 * In der Spaltenauswahl steht jeder Kopf mit `col`, bei nicht sortierbaren mit `name`; `fixed` bleibt immer sichtbar.
 * Die Zellen darunter tragen denselben Namen: `<TableCell col="…">`.
 */
export function SortHead({
  col,
  name = col,
  fixed = false,
  firstDir = "asc",
  className,
  csv = true,
  children,
}: {
  col?: string;
  name?: string;
  fixed?: boolean;
  firstDir?: SortDir;
  className?: string;
  /** false: Spalte nicht in den CSV-Export (Aktionen) */
  csv?: boolean;
  children?: ReactNode;
}) {
  const { query, defaultSort, update } = useTableCtx();
  if (!col)
    return (
      <TableHead col={fixed ? undefined : name} className={className} data-csv={csv ? undefined : "false"}>
        {children}
      </TableHead>
    );
  const dir = query.sort?.col === col ? query.sort.dir : null;
  const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ArrowUpDown;
  const right = className?.includes("text-right");
  return (
    <TableHead
      col={fixed ? undefined : name}
      className={className}
      aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"}
      data-csv={csv ? undefined : "false"}
      data-sort={col}
    >
      <button
        type="button"
        onClick={() => update({ sort: nextSort(query.sort, col, firstDir) ?? defaultSort })}
        className={cn(
          "inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
          right && "flex-row-reverse",
        )}
      >
        {children}
        <Icon className={cn("size-3.5", dir ? "text-foreground" : "text-muted-foreground/50")} aria-hidden />
      </button>
    </TableHead>
  );
}

export interface DataRowProps extends TableRowData {
  className?: string;
  /** Werte für den CSV-Export, passend zu `csvColumns` der DataTable */
  csv?: string[];
  children?: ReactNode;
  /** Sprungziel (#…), z. B. aus einem Link auf genau diesen Eintrag; Ziel wird hervorgehoben */
  id?: string;
}

/** Klick neben die Bedienelemente öffnet den Link in der ersten Spalte. */
function openRow(e: MouseEvent<HTMLTableRowElement>) {
  const el = e.target as Element;
  // Klicks in Dialogen kommen über den React-Baum hier an, liegen aber nicht in der Zeile
  if (e.defaultPrevented || !e.currentTarget.contains(el) || el.closest("a, button, input, select, textarea, label, form, details")) return;
  if (window.getSelection()?.toString()) return;
  // sonst Bearbeiten-Knopf der Zeile (#328), z. B. Kostenposition: am Handy nicht erst nach rechts scrollen
  (e.currentTarget.querySelector<HTMLAnchorElement>("td:first-child a[href^='/']") ?? e.currentTarget.querySelector<HTMLElement>("[data-row-edit]"))?.click();
}

/** Tabellenzeile mit Sortierwerten (`sort`), Suchtext (`search`) und Filterwerten (`filter`). */
export function DataRow({ className, children, id, csv }: DataRowProps) {
  return (
    <TableRow
      id={id}
      className={cn("has-[td:first-child_a[href^='/']]:cursor-pointer has-[[data-row-edit]]:cursor-pointer", id && "scroll-mt-24 target:bg-primary/10", className)}
      data-row=""
      data-csv-row={csv && JSON.stringify(csv)}
      onClick={openRow}
    >
      {children}
    </TableRow>
  );
}

/**
 * Tabellenkörper: blendet Zeilen nach Suche und Filtern aus und sortiert sie. Kinder, die keine DataRow sind
 * (z. B. Detailzeilen), bleiben unsortiert am Ende.
 */
export function DataBody({
  colSpan,
  children,
  totals,
}: {
  colSpan: number;
  children: ReactNode;
  /**
   * Summenzeile über die sichtbaren Zeilen: `cols` sind die Spalten nach der ersten (ohne Aktionen), `sum` die
   * Sortierspalten mit Beträgen darunter
   */
  totals?: { label: string; cols: string[]; sum: string[]; locale: string; currency: Currency };
}) {
  const t = useTranslations("table");
  const { query, server, setCounts } = useTableCtx();
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<DataRowProps>[];
  // Zeilen an ihren Props erkennen: Über die Server/Client-Grenze ist el.type eine Lazy-Referenz, nicht DataRow selbst.
  const isRow = (el: ReactElement<DataRowProps>) =>
    el.type === DataRow || (el.props != null && ("sort" in el.props || "search" in el.props || "filter" in el.props));
  const rows = items.filter(isRow);
  const other = items.filter((el) => !isRow(el));
  const order = server ? rows.map((_, i) => i) : applyTableQuery(
    rows.map((r) => ({ sort: r.props.sort as Record<string, SortValue> | undefined, search: r.props.search, filter: r.props.filter })),
    query,
  );

  useEffect(() => setCounts(order.length, rows.length), [order.length, rows.length, setCounts]);

  return (
    <tbody data-slot="table-body" className="[&_tr:last-child]:border-0">
      {order.map((i) => rows[i])}
      {order.length === 0 && rows.length > 0 && (
        <TableRow>
          <TableCell colSpan={colSpan} className="py-6 text-center text-sm text-muted-foreground">
            {t("noMatches")}
          </TableCell>
        </TableRow>
      )}
      {totals && order.length > 1 && (
        <TableRow className="border-t bg-muted/50 font-medium" data-testid="table-totals">
          <TableCell>{totals.label}</TableCell>
          {totals.cols.map((c) => (
            <TableCell key={c} col={c} className="text-right tabular-nums">
              {totals.sum.includes(c) && money(order.reduce((s, i) => s + Number(rows[i].props.sort?.[c] ?? 0), 0), totals.locale, totals.currency)}
            </TableCell>
          ))}
          <TableCell />
        </TableRow>
      )}
      {other}
    </tbody>
  );
}
