import { AlertTriangle, ArrowRight, type LucideIcon } from "lucide-react";
import { cn } from "../lib/cn";

export interface StatStripMicroBarSegment {
  pct: number;
  colorVar: string;
}

export interface StatStripItem {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  risk?: boolean;
  href?: string;
  microBar?: {
    segments: StatStripMicroBarSegment[];
    ariaLabel: string;
  };
}

export interface StatStripProps {
  items: StatStripItem[];
  columns?: 2 | 3 | 4;
  className?: string;
}

const COLS_CLASS: Record<2 | 3 | 4, string> = {
  2: "grid-cols-2",
  3: "grid-cols-2 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
};

/**
 * Joined KPI / stat container replacing cluttered 2x2 card grids.
 * One bordered `SurfaceCard` subdivided by crisp 1px hairlines (zero clay ledges).
 */
export function StatStrip({ items, columns = 4, className }: StatStripProps) {
  return (
    <div
      className={cn(
        "grid overflow-hidden rounded-[var(--radius-card)] border-[var(--ring-card)] border-clay-rim bg-surface shadow-[var(--shadow-card)]",
        COLS_CLASS[columns],
        className,
      )}
    >
      {items.map((item, idx) => {
        const Icon = item.risk ? AlertTriangle : item.icon;
        const inner = (
          <div className="flex h-full flex-col gap-1 p-4">
            <div className="flex items-center gap-1.5 text-[13px] font-medium leading-[1.4] text-fg-muted">
              {Icon ? (
                <Icon
                  className={cn("size-4 shrink-0", item.risk ? "text-danger-fg" : "text-fg-subtle")}
                  aria-hidden="true"
                />
              ) : null}
              <span className="truncate">{item.label}</span>
            </div>

            <div
              className={cn(
                "font-sans text-[22px] sm:text-[24px] font-semibold leading-[1.3] tabular-nums",
                item.risk ? "text-danger-fg" : "text-fg",
              )}
            >
              {item.value}
            </div>

            {item.microBar ? (
              <div
                role="img"
                aria-label={item.microBar.ariaLabel}
                className="mt-1 flex h-1 w-full overflow-hidden rounded-full bg-track"
              >
                {item.microBar.segments.map((seg, segIdx) => (
                  <span
                    key={segIdx}
                    style={{
                      width: `${Math.max(0, Math.min(100, seg.pct))}%`,
                      backgroundColor: seg.colorVar,
                    }}
                    className="h-full"
                  />
                ))}
              </div>
            ) : null}

            {item.hint || item.href ? (
              <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-[12px] leading-[1.4]">
                <span className="text-fg-subtle">{item.hint ?? ""}</span>
                {item.href ? (
                  <ArrowRight className="size-3.5 shrink-0 text-brand-fg" aria-hidden="true" />
                ) : null}
              </div>
            ) : null}
          </div>
        );

        const dividerClass = cn(
          "border-hairline",
          idx % 2 === 1 && "border-l",
          idx >= 2 && "border-t lg:border-t-0",
          columns === 4 && idx >= 1 && "lg:border-l",
          columns === 3 && idx >= 1 && "sm:border-l sm:border-t-0",
        );

        if (item.href) {
          return (
            <a
              key={item.label}
              href={item.href}
              className={cn(
                "block no-underline transition-colors hover:bg-row-hover focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:-outline-offset-3",
                dividerClass,
              )}
            >
              {inner}
            </a>
          );
        }

        return (
          <div key={item.label} className={dividerClass}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}
