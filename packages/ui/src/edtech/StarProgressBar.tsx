import { cn } from "../lib/cn";

export type StarProgressTone = "brand" | "reward" | "onBrand" | "ink";

export interface StarProgressBarProps {
  value: number;
  max: number;
  label: string;
  tone?: StarProgressTone;
  size?: "sm" | "md";
  showMilestones?: boolean;
  showText?: boolean;
  className?: string;
}

const TRACK_STYLE: Record<StarProgressTone, string> = {
  brand: "bg-track",
  reward: "bg-track",
  onBrand: "bg-hero-track",
  ink: "bg-ink-track",
};

const FILL_STYLE: Record<StarProgressTone, string> = {
  brand: "bg-brand-vivid",
  reward: "bg-accent-solid",
  onBrand: "bg-hero-fg",
  ink: "bg-accent-solid",
};

/**
 * GPU-composited progress bar (`transform: scaleX(ratio)` from `origin-left`, NEVER animates `width`).
 * Pair `tone="reward"` / `tone="ink"` strictly as the view's single sunshine reward group.
 */
export function StarProgressBar({
  value,
  max,
  label,
  tone = "brand",
  size = "md",
  showMilestones = false,
  showText = false,
  className,
}: StarProgressBarProps) {
  const safeMax = Math.max(1, max);
  const clampedValue = Math.min(safeMax, Math.max(0, value));
  const ratio = clampedValue / safeMax;

  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      {showText ? (
        <div className="flex items-center justify-between gap-2 text-[14px] leading-[1.4]">
          <span
            className={cn(
              "font-sans font-medium",
              tone === "ink" ? "text-ink-fg-muted" : "text-fg-muted",
            )}
          >
            {label}
          </span>
          <span
            className={cn(
              "font-sans font-semibold tabular-nums",
              tone === "ink" ? "text-ink-fg" : "text-fg",
            )}
          >
            {clampedValue}/{safeMax}
          </span>
        </div>
      ) : null}

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={clampedValue}
        aria-label={label}
        data-reward-group={tone === "reward" || tone === "ink" ? "sunshine" : undefined}
        className={cn(
          "relative w-full overflow-hidden rounded-full",
          size === "sm" ? "h-2" : "h-3",
          TRACK_STYLE[tone],
        )}
      >
        <div
          style={{ transform: `scaleX(${ratio})` }}
          className={cn(
            "h-full w-full origin-left rounded-full transition-transform duration-500 ease-[var(--ease-out)] motion-reduce:transition-none",
            FILL_STYLE[tone],
          )}
        />
        {showMilestones ? (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex justify-evenly">
            <span className="h-full w-px bg-surface/60" />
            <span className="h-full w-px bg-surface/60" />
            <span className="h-full w-px bg-surface/60" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
