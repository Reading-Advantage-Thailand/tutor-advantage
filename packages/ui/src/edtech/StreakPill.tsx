import { Flame } from "lucide-react";
import { cn } from "../lib/cn";

export interface StreakPillProps {
  weeks: number;
  label?: string;
  variant?: "sun" | "neutral";
  className?: string;
}

/**
 * Sunshine reward pill displaying consecutive active weeks.
 * Rule: Hidden (`null`) when `weeks <= 0` so kids never see broken-streak guilt copy.
 * Uses reading face + `tabular-nums` (never Kodchasan!). Counts as the view's 1 sunshine group.
 */
export function StreakPill({
  weeks,
  label,
  variant = "sun",
  className,
}: StreakPillProps) {
  if (!Number.isFinite(weeks) || weeks <= 0) {
    return null;
  }

  const count = Math.floor(weeks);
  const text = label ?? `${count} สัปดาห์ต่อเนื่อง`;

  return (
    <span
      data-reward-group="sunshine"
      className={cn(
        "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 font-sans text-[14px] font-semibold leading-none tabular-nums",
        variant === "sun"
          ? "bg-accent-solid text-on-accent shadow-[inset_0_0_0_1.5px_var(--accent-edge)]"
          : "bg-tile-neutral text-icon-neutral border border-clay-rim",
        className,
      )}
    >
      <Flame className="size-4 shrink-0 fill-current" strokeWidth={2} aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}
