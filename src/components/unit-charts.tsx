"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { intlLocale, money } from "@/lib/format";
import { sqm } from "@/lib/unit-years";
import { cn } from "@/lib/utils";

// Abhängigkeitsfreie SVG-Charts für Wohnungs- und Hausakte. Farben wie im Dashboard (CVD-geprüft, hell und dunkel):
// Blau = Wert/positiv, Orange = negativ. Werte stehen zusätzlich als Beschriftung, Tooltip und in der Tabelle darunter.
const BLUE = "#2563EB";
const ORANGE = "#E0781E";
const TEAL = "#0D9488"; // künftige Kaltmiete (Raute; Farbtrio CVD-geprüft, alle Paare); mögliche Erhöhung = blauer Ring
type Fmt = { locale: string; currency: string };
type Tip = { x: number; y: number; lines: string[] } | null;

export type FutureRent = { date: string; cold: number; sqm: number; reason: string };
export type PossibleRent = { date: string; cold: number; sqm: number; limit: string };
export type CompareUnit = { id: string; label: string; tenant: string | null };

const HOVER_TIP = "pointer-events-none absolute z-10 hidden rounded-md border bg-popover px-2 py-1 text-xs font-normal whitespace-nowrap text-popover-foreground shadow-md";

/** Einheit als Link zur Wohnungsakte; Tooltip mit aktuellem Mieter bzw. Leerstand. */
export function UnitLabel({ unit, vacant, className }: { unit: CompareUnit; vacant: string; className?: string }) {
  return (
    <Link href={`/units/${unit.id}`} className={cn("group/unit relative whitespace-nowrap hover:underline", className)} data-testid="compare-unit-link">
      {unit.label}
      <span className={cn(HOVER_TIP, "top-1/2 left-full ml-2 -translate-y-1/2 group-hover/unit:block")} data-testid="compare-unit-tip">{unit.tenant ?? vacant}</span>
    </Link>
  );
}

function TipBox({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap text-popover-foreground shadow-md"
      style={{ left: tip.x, top: tip.y - 8 }}
      data-testid="chart-tip"
    >
      {tip.lines.map((l, i) => (
        <div key={i} className={i === 0 ? "font-medium" : "tabular-nums"}>{l}</div>
      ))}
    </div>
  );
}

/** Gerundete Achsenwerte zwischen lo und hi (3–5 Striche). */
function ticks(lo: number, hi: number, n = 4): number[] {
  const span = hi - lo || 1;
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) ?? raw;
  const out: number[] = [];
  // erster Strich auf oder unter lo, letzter auf oder über hi: alle Werte liegen innerhalb der Achse
  const end = Math.ceil(hi / step - 1e-9) * step;
  for (let v = Math.floor(lo / step + 1e-9) * step; v <= end + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** Ganze Zahl mit Tausenderpunkt; ab 100.000 kurz (z. B. „120 Tsd.“). */
const compact = (v: number, locale: string) =>
  new Intl.NumberFormat(intlLocale(locale), Math.abs(v) >= 100_000 ? { notation: "compact", maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }).format(v);

export type RentSeries = { label: string; stages: { from: string; to: string; value: number; cold: number }[] };

/** Mietverlauf als Stufenlinie über alle Verträge (Kaltmiete je m² oder absolut); Lücken = Leerstand. */
export function RentHistoryChart({ series, perSqm, fmt, labels }: { series: RentSeries[]; perSqm: boolean; fmt: Fmt; labels: { cold: string } }) {
  const [tip, setTip] = useState<Tip>(null);
  const [hover, setHover] = useState<string | null>(null);
  const all = series.flatMap((s) => s.stages.map((st) => ({ ...st, lease: s.label })));
  if (!all.length) return null;
  const W = 640, H = 190, L = 48, R = 12, T = 12, B = 22;
  const t0 = Math.min(...all.map((s) => Date.parse(s.from)));
  const t1 = Math.max(...all.map((s) => Date.parse(s.to)));
  const vs = all.map((s) => s.value);
  const pad = (Math.max(...vs) - Math.min(...vs)) * 0.15 || Math.max(...vs) * 0.1 || 1;
  const yt = ticks(Math.max(0, Math.min(...vs) - pad), Math.max(...vs) + pad);
  const lo = yt[0], hi = yt[yt.length - 1];
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const y0 = new Date(t0).getUTCFullYear(), y1 = new Date(t1).getUTCFullYear();
  const every = Math.max(1, Math.ceil((y1 - y0 + 1) / 8));
  const years = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i).filter((yr) => (yr - y0) % every === 0 && Date.UTC(yr, 0, 1) >= t0);
  const val = (v: number) => (perSqm ? `${sqm(v, fmt.locale)} €/m²` : money(v, fmt.locale, fmt.currency));
  const day = (iso: string) => new Date(iso).toLocaleDateString(fmt.locale, { month: "2-digit", year: "numeric", timeZone: "UTC" });
  return (
    <div className="relative px-4 pt-2 pb-1" onMouseLeave={() => { setTip(null); setHover(null); }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={labels.cold} data-testid="rent-chart">
        {yt.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} strokeDasharray={v === lo ? undefined : "2 3"} />
            <text x={L - 6} y={y(v)} textAnchor="end" dominantBaseline="central" fontSize={10} className="fill-muted-foreground tabular-nums">
              {perSqm ? sqm(v, fmt.locale) : compact(v, fmt.locale)}
            </text>
          </g>
        ))}
        {years.map((yr) => (
          <text key={yr} x={x(Date.UTC(yr, 0, 1))} y={H - 6} textAnchor="middle" fontSize={10} className="fill-muted-foreground">{yr}</text>
        ))}
        {series.map((s) => {
          // Stände eines Vertrags schließen aneinander an: senkrecht auf den neuen Wert, dann waagrecht bis zum Ende
          const d = s.stages.map((st, i) => `${i ? `V${y(st.value)}` : `M${x(Date.parse(st.from))} ${y(st.value)}`} H${x(Date.parse(st.to))}`).join(" ");
          return <path key={s.label + s.stages[0]?.from} d={d} fill="none" stroke={BLUE} strokeWidth={2} strokeLinejoin="round" />;
        })}
        {all.map((st) => {
          const k = st.lease + st.from;
          return (
            <circle key={k} cx={x(Date.parse(st.from))} cy={y(st.value)} r={hover === k ? 5 : 4} fill={BLUE} className="stroke-background" strokeWidth={2} />
          );
        })}
        {all.map((st) => {
          const k = st.lease + st.from;
          const x0 = x(Date.parse(st.from)), x1 = x(Date.parse(st.to));
          return (
            <rect
              key={`h${k}`} x={x0} y={T} width={Math.max(6, x1 - x0)} height={H - T - B} className="fill-transparent"
              onMouseMove={(e) => {
                const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                const sx = r.width / W;
                setHover(k);
                setTip({ x: 16 + (e.clientX - r.left), y: 8 + y(st.value) * sx, lines: [st.lease, `${day(st.from)}–${day(st.to)}`, `${labels.cold}: ${money(st.cold, fmt.locale, fmt.currency)}`, ...(perSqm ? [val(st.value)] : [])] });
              }}
            />
          );
        })}
        {hover && (() => {
          const st = all.find((s) => s.lease + s.from === hover);
          return st ? <line x1={x(Date.parse(st.from))} x2={x(Date.parse(st.from))} y1={T} y2={H - B} className="stroke-muted-foreground/50 pointer-events-none" strokeDasharray="3 3" /> : null;
        })()}
      </svg>
      <TipBox tip={tip} />
    </div>
  );
}

/** Ergebnis je Jahr als Säulen um die Nulllinie (blau Überschuss, orange Verlust), Wert an der Säule. */
export function YearResultChart({ years, fmt, label }: { years: { year: number; result: number }[]; fmt: Fmt; label: string }) {
  const [tip, setTip] = useState<Tip>(null);
  if (!years.length) return null;
  const data = [...years].sort((a, b) => a.year - b.year);
  const W = 640, H = 170, L = 48, R = 12, T = 18, B = 22;
  const vs = data.map((d) => d.result);
  const yt = ticks(Math.min(0, ...vs), Math.max(0, ...vs));
  const lo = Math.min(yt[0], 0), hi = Math.max(yt[yt.length - 1], 0) || 1;
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const gw = (W - L - R) / data.length;
  const bw = Math.min(36, gw * 0.55);
  return (
    <div className="relative px-4 pt-2 pb-1" onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label} data-testid="years-chart">
        {yt.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} strokeDasharray={v === 0 ? undefined : "2 3"} />
            <text x={L - 6} y={y(v)} textAnchor="end" dominantBaseline="central" fontSize={10} className="fill-muted-foreground tabular-nums">{compact(v, fmt.locale)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = L + gw * i + gw / 2;
          const top = y(Math.max(0, d.result)), bot = y(Math.min(0, d.result));
          const h = Math.max(1, bot - top);
          return (
            <g key={d.year}>
              <rect
                x={cx - bw / 2} y={top} width={bw} height={h} rx={4} fill={d.result < 0 ? ORANGE : BLUE}
                onMouseMove={(e) => {
                  const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  setTip({ x: 16 + (cx / W) * r.width, y: 8 + top * (r.width / W), lines: [String(d.year), `${label}: ${money(d.result, fmt.locale, fmt.currency)}`] });
                }}
              />
              <text x={cx} y={d.result < 0 ? bot + 11 : top - 5} textAnchor="middle" fontSize={10} className="fill-foreground tabular-nums">{compact(d.result, fmt.locale)}</text>
              <text x={cx} y={H - 6} textAnchor="middle" fontSize={10} className="fill-muted-foreground">{d.year}</text>
            </g>
          );
        })}
      </svg>
      <TipBox tip={tip} />
    </div>
  );
}

export const COMPARE_METRICS = ["result", "rentPaid", "coldSqm", "yieldPct", "vacancyMonths"] as const;
export type CompareMetric = (typeof COMPARE_METRICS)[number];
type CompareValues = Partial<Record<CompareMetric | "coldSqmEnd", number | null>>;

/**
 * Einheiten nebeneinander: liegende Balken für eine wählbare Kennzahl, Wert am Balkenende. Kaltmiete je m²:
 * je Einheit eine Linie mit zwei Punkten – Durchschnitt des Jahres (orange) und Stand Jahresende/heute (blau).
 */
export function CompareBars({
  rows, fmt, labels, metric, onMetric,
}: {
  rows: (CompareUnit & { values: CompareValues; future?: FutureRent[]; possible?: PossibleRent | null })[];
  fmt: Fmt;
  labels: Record<string, string>;
  metric: CompareMetric;
  onMetric: (m: CompareMetric) => void;
}) {
  const fmtV = (v: number) =>
    metric === "coldSqm" ? `${sqm(v, fmt.locale)} €/m²` : metric === "yieldPct" ? `${String(v).replace(".", ",")} %` : metric === "vacancyMonths" ? String(v).replace(".", ",") : money(v, fmt.locale, fmt.currency);
  const dumbbell = metric === "coldSqm";
  const vals = rows.map((r) => r.values[metric] ?? null);
  const ends = rows.map((r) => r.values.coldSqmEnd ?? null);
  const nums = [...vals, ...(dumbbell ? [...ends, ...rows.flatMap((r) => [...(r.future ?? []).map((f) => f.sqm), r.possible?.sqm ?? null])] : [])].filter((v): v is number => v != null);
  const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(fmt.locale), { timeZone: "UTC" });
  // Balken ab der Nulllinie; die Hantel braucht keine Null und nutzt die Spanne der Werte. Achse = gerundete Striche.
  const rawLo = nums.length ? (dumbbell ? Math.min(...nums) : Math.min(0, ...nums)) : 0;
  const rawHi = nums.length ? (dumbbell ? Math.max(...nums) : Math.max(0, ...nums)) : 1;
  // Rand nur 4 % der Spanne (die Hantel beginnt nicht bei null); Teilstriche nur innerhalb der Achse
  const pad = (rawHi - rawLo || Math.abs(rawHi) || 1) * 0.04;
  const lo = dumbbell ? rawLo - pad : rawLo < 0 ? rawLo - pad : 0;
  const hi = rawHi + pad;
  const span = hi - lo || 1;
  const axis = ticks(lo, hi, 5).filter((v) => v >= lo - 1e-9 && v <= hi + 1e-9);
  const tickText = (v: number) => (dumbbell ? sqm(v, fmt.locale) : metric === "yieldPct" ? `${String(v).replace(".", ",")} %` : metric === "vacancyMonths" ? String(v).replace(".", ",") : compact(v, fmt.locale));
  const grid = axis.map((v) => <div key={v} className="absolute inset-y-0 w-px bg-border/70" style={{ left: `${((v - lo) / span) * 100}%` }} />);
  const pct = (v: number) => ((v - lo) / span) * 100;
  return (
    <div className="space-y-3 px-4 pt-2 pb-4" data-testid="compare-chart">
      <div className="flex flex-wrap items-center gap-4">
        <div role="radiogroup" aria-label={labels.metric} className="flex w-fit flex-wrap gap-1 rounded-lg bg-muted p-1 text-xs">
          {COMPARE_METRICS.map((m) => (
            <button
              key={m} type="button" role="radio" aria-checked={m === metric} data-testid={`compare-metric-${m}`}
              className={cn("rounded-md px-2 py-1 text-muted-foreground", m === metric && "bg-background font-medium text-foreground shadow-sm")}
              onClick={() => onMetric(m)}
            >
              {m === "coldSqm" ? labels.coldSqmTab : labels[m]}
            </button>
          ))}
        </div>
        {dumbbell && (
          <div className="flex items-center gap-4 text-xs" data-testid="compare-legend">
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: ORANGE }} />{labels.legendAvg}</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: BLUE }} />{labels.legendEnd}</span>
            {rows.some((r) => r.future?.length) && (
              <span className="flex items-center gap-1.5"><span className="size-2 rotate-45" style={{ background: TEAL }} />{labels.future}</span>
            )}
            {rows.some((r) => r.possible) && (
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full border-2" style={{ borderColor: BLUE }} />{labels.possible}</span>
            )}
          </div>
        )}
      </div>
      <div className="grid grid-cols-[max-content_minmax(0,1fr)_max-content] gap-x-3">
        {rows.map((r, i) => {
          const v = vals[i];
          if (dumbbell) {
            const e = ends[i];
            const fut = r.future ?? [];
            const pos = r.possible ?? null;
            const pts = [v, e].filter((x): x is number => x != null);
            const all = [...pts, ...fut.map((f) => f.sqm), ...(pos ? [pos.sqm] : [])];
            const text = v != null && e != null && Math.abs(v - e) < 0.005 ? sqm(e, fmt.locale) : [v != null ? `Ø ${sqm(v, fmt.locale)}` : null, e != null ? sqm(e, fmt.locale) : null].filter(Boolean).join(" → ");
            return (
              <div key={r.id} className="col-span-3 grid grid-cols-subgrid items-center rounded px-2 py-1 text-sm odd:bg-muted/60" data-testid="compare-dumbbell">
                <UnitLabel unit={r} vacant={labels.vacant} className="text-muted-foreground" />
                <div className="relative h-4">
                  {grid}
                  {all.length > 1 && (
                    <div className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-muted-foreground/40" style={{ left: `${pct(Math.min(...all))}%`, width: `${pct(Math.max(...all)) - pct(Math.min(...all))}%` }} />
                  )}
                  {pos && (
                    <span className="group absolute top-1/2 z-[1] -translate-x-1/2 -translate-y-1/2 p-1" style={{ left: `${pct(pos.sqm)}%` }} data-testid="compare-possible">
                      <span className="block size-3 rounded-full border-2 bg-background" style={{ borderColor: BLUE }} />
                      <span className={cn(HOVER_TIP, "bottom-full left-1/2 -translate-x-1/2 tabular-nums group-hover:block")}>
                        {labels.possible} {day(pos.date)}: {money(pos.cold, fmt.locale, fmt.currency)} · {sqm(pos.sqm, fmt.locale)} €/m² ({labels[`limit.${pos.limit}`] ?? pos.limit})
                      </span>
                    </span>
                  )}
                  {fut.map((f) => (
                    <span key={`${f.date}-${f.reason}`} className="group absolute top-1/2 z-[2] -translate-x-1/2 -translate-y-1/2 p-1" style={{ left: `${pct(f.sqm)}%` }} data-testid="compare-future">
                      <span className="block size-2.5 rotate-45 ring-2 ring-background" style={{ background: TEAL }} />
                      <span className={cn(HOVER_TIP, "bottom-full left-1/2 -translate-x-1/2 tabular-nums group-hover:block")}>
                        {day(f.date)}: {money(f.cold, fmt.locale, fmt.currency)} · {sqm(f.sqm, fmt.locale)} €/m² ({labels[`reason.${f.reason}`] ?? f.reason})
                      </span>
                    </span>
                  ))}
                  {v != null && <span title={`${labels.coldSqm}: ${sqm(v, fmt.locale)} €/m²`} className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background" style={{ left: `${pct(v)}%`, background: ORANGE }} />}
                  {e != null && <span title={`${labels.coldSqmEnd}: ${sqm(e, fmt.locale)} €/m²`} className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background" style={{ left: `${pct(e)}%`, background: BLUE }} />}
                </div>
                <span className="text-right whitespace-nowrap tabular-nums">{pts.length ? `${text} €/m²` : "–"}</span>
              </div>
            );
          }
          const a = v == null ? 0 : pct(Math.min(0, v)), b = v == null ? 0 : pct(Math.max(0, v));
          return (
            <div key={r.id} className="col-span-3 grid grid-cols-subgrid items-center rounded px-2 py-1 text-sm odd:bg-muted/60">
              <UnitLabel unit={r} vacant={labels.vacant} className="text-muted-foreground" />
              <div className="relative h-4">
                {grid}
                {lo < 0 && <div className="absolute inset-y-0 w-px bg-border" style={{ left: `${pct(0)}%` }} />}
                {v != null && (
                  <div className="absolute inset-y-0.5 rounded" style={{ left: `${a}%`, width: `max(2px, ${b - a}%)`, background: v < 0 ? ORANGE : BLUE }} />
                )}
              </div>
              <span className="text-right whitespace-nowrap tabular-nums">{v == null ? "–" : fmtV(v)}</span>
            </div>
          );
        })}
        <div className="col-span-3 grid grid-cols-subgrid items-start px-2 pt-1 text-xs text-muted-foreground" data-testid="compare-axis">
          <span />
          <div className="relative h-4">
            {axis.map((v) => (
              <span key={v} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${((v - lo) / span) * 100}%` }}>{tickText(v)}</span>
            ))}
          </div>
          <span className="text-right">{dumbbell ? "€/m²" : ""}</span>
        </div>
      </div>
    </div>
  );
}
