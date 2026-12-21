import type { ReactNode } from "react";
import { Check, type LucideIcon } from "lucide-react";
import { cn } from "../lib/cn";

export type ChipVariant = "static" | "filter" | "level" | "paper" | "sun";
export type ChipTone =
  | "brand"
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "teal"
  | "orange"
  | "plum"
  | "pink";
export type CefrLevel = "A0" | "A1" | "A2" | "B1" | "B2";

export interface ChipProps {
  variant?: ChipVariant;
  tone?: ChipTone;
  level?: CefrLevel;
  size?: "sm" | "md";
  selected?: boolean;
  icon?: LucideIcon;
  onPress?: () => void;
  className?: string;
  children?: ReactNode;
}

const TONE_CLASS: Record<ChipTone, string> = {
  brand: "bg-brand-soft text-brand-soft-fg",
  neutral: "bg-tile-neutral text-icon-neutral",
  success: "bg-success-bg text-success-fg",
  warning: "bg-warning-bg text-warning-fg",
  danger: "bg-danger-bg text-danger-fg",
  info: "bg-tile-blue text-icon-blue",
  teal: "bg-tile-teal text-icon-teal",
  orange: "bg-tile-orange text-icon-orange",
  plum: "bg-tile-purple text-icon-purple",
  pink: "bg-tile-pink text-icon-pink",
};

const LEVEL_TONE: Record<CefrLevel, ChipTone> = {
  A0: "teal",
  A1: "plum",
  A2: "info",
  B1: "orange",
  B2: "pink",
};

/**
 * Shared Chip component.
 * - `sm` (24px) strictly uses reading face `12px` (Kodchasan never < 14px!).
 * - `sun` is REWARDS ONLY (max 1 sunshine reward group per view).
 * - `filter` renders an interactive `<button aria-pressed>` with >= 44px touch target.
 */
export function Chip({
  variant = "static",
  tone = "neutral",
  level,
  size = "md",
  selected = false,
  icon: Icon,
  onPress,
  className,
  children,
}: ChipProps) {
  const resolvedTone = variant === "level" && level ? LEVEL_TONE[level] : tone;
  const labelContent = children ?? level;

  const baseClass = cn(
    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-chip)] font-semibold leading-none",
    // Enforce >= 14px display rule: `sm` is ALWAYS reading face 12px.
    size === "sm"
      ? "h-6 px-2.5 font-sans text-[12px]"
      : "h-8 px-3 font-sans text-[14px]",
    variant === "sun" &&
      "bg-accent-solid text-on-accent shadow-[inset_0_0_0_1.5px_var(--accent-edge)] tabular-nums",
    variant === "paper" &&
      "bg-hero-chip text-hero-fg border-[1.5px] border-hero-ring",
    (variant === "static" || variant === "level") && TONE_CLASS[resolvedTone],
    className,
  );

  if (variant === "filter") {
    return (
      <button
        type="button"
        aria-pressed={selected}
        onClick={onPress}
        className={cn(
          "inline-flex min-h-[var(--touch-min,44px)] items-center justify-center rounded-[var(--radius-chip)] px-1 focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
          className,
        )}
      >
        <span
          className={cn(
            "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-chip)] px-3.5 font-sans text-[14px] font-semibold leading-none transition-colors duration-[var(--duration-fast)]",
            selected
              ? "bg-brand-soft text-brand-soft-fg border-[1.5px] border-brand-solid"
              : "bg-surface text-fg border-[1.5px] border-field-border hover:bg-surface-muted",
          )}
        >
          {selected ? (
            <Check className="size-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
          ) : Icon ? (
            <Icon className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
          ) : null}
          {labelContent}
        </span>
      </button>
    );
  }

  return (
    <span
      data-reward-group={variant === "sun" ? "sunshine" : undefined}
      className={baseClass}
    >
      {Icon ? <Icon className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" /> : null}
      {labelContent}
    </span>
  );
}
