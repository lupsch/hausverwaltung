import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Reiterleiste über ?tab=…; der erste Reiter steht ohne Parameter in der URL. */
export function TabNav<K extends string>({ base, tabs, active, testId }: { base: string; tabs: { key: K; label: string; count?: number }[]; active: K; testId: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto overflow-y-hidden border-b" data-testid={`${testId}-nav`}>
      {tabs.map((x, i) => (
        <Link
          key={x.key}
          href={i === 0 ? base : `${base}?tab=${x.key}`}
          data-testid={`${testId}-tab-${x.key}`}
          className={cn(
            "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
            active === x.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {x.label}
          {x.count ? <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">{x.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
