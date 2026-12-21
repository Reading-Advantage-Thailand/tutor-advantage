import { AlertCircle, Check, Info, type LucideIcon } from "lucide-react";
import { cn } from "../lib/cn";

export type StatusTone = "brand" | "success" | "warning" | "danger" | "info" | "neutral";

export interface StatusBadgeProps {
  tone: StatusTone;
  /** Required explicit Thai status word — status is NEVER communicated by color alone. */
  label: string;
  /** Optional Lucide icon; defaults to semantic icon for info/warning/danger/success or 6px dot. */
  icon?: LucideIcon;
  /** Force a 6px dot instead of a semantic icon. */
  dot?: boolean;
  size?: "sm" | "md";
  className?: string;
}

const TONE_CLASS: Record<StatusTone, string> = {
  brand: "bg-brand-soft text-brand-soft-fg",
  success: "bg-success-bg text-success-fg",
  warning: "bg-warning-bg text-warning-fg",
  danger: "bg-danger-bg text-danger-fg",
  info: "bg-info-bg text-info-fg",
  neutral: "bg-tile-neutral text-icon-neutral",
};

const DEFAULT_ICON: Partial<Record<StatusTone, LucideIcon>> = {
  success: Check,
  danger: AlertCircle,
  info: Info,
};

/**
 * Accessible status badge enforcing `color + (dot | icon) + Thai word`.
 * Uses reading face (`tabular-nums` friendly), never below `12px`.
 */
export function StatusBadge({
  tone,
  label,
  icon,
  dot = false,
  size = "md",
  className,
}: StatusBadgeProps) {
  const ResolvedIcon = dot ? undefined : (icon ?? DEFAULT_ICON[tone]);

  return (
    <span
      data-status-tone={tone}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-chip)] font-sans font-semibold leading-[1.3]",
        size === "sm" ? "h-6 px-2.5 text-[12px]" : "h-7 px-3 text-[12.5px]",
        TONE_CLASS[tone],
        className,
      )}
    >
      {ResolvedIcon ? (
        <ResolvedIcon className="size-3.5 shrink-0" strokeWidth={2.3} aria-hidden="true" />
      ) : (
        <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}
