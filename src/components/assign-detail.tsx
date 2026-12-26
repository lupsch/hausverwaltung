import { Link } from "@/i18n/navigation";
import type { DetailLine } from "@/server/assign-detail";

/** Ausführliche Zuordnung einer Bankbuchung, je Teil eine Zeile. */
export function AssignDetail({ lines, compact = false }: { lines: DetailLine[]; compact?: boolean }) {
  return (
    <ul className={compact ? "space-y-1.5" : "divide-y rounded-lg border text-sm"} data-testid="assign-detail">
      {lines.map((l, i) => (
        <li key={i} className={compact ? "text-xs" : "space-y-0.5 px-3 py-2"}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-medium">{l.href ? <Link href={l.href} className="hover:underline">{l.title}</Link> : l.title}</span>
            {lines.length > 1 && <span className="shrink-0 tabular-nums">{l.amount}</span>}
          </div>
          {l.facts.length > 0 && <div className="text-xs text-muted-foreground">{l.facts.join(" · ")}</div>}
          {l.service && <div className="text-xs text-muted-foreground">{l.service}</div>}
          {l.periods.map((x, j) => (
            <div key={j} className="text-xs text-muted-foreground">
              <Link href={x.href} className="hover:underline">{x.label}</Link>
              {x.text && <span>: {x.text}</span>}
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}
