import type { HTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "../lib/cn";

export type SurfaceCardTone =
  | "default"
  | "muted"
  | "brand"
  | "hero"
  | "ink"
  | "success"
  | "warning"
  | "danger"
  | "info";

export type SurfaceCardPadding = "none" | "sm" | "md" | "lg";

export interface SurfaceCardProps extends HTMLAttributes<HTMLElement> {
  tone?: SurfaceCardTone;
  interactive?: boolean;
  /** Gentle dashed inner storybook frame for Storytime reading/decodable cards. */
  stitched?: boolean;
  padding?: SurfaceCardPadding;
  as?: "div" | "section" | "article" | "a" | "button";
  href?: string;
  type?: "button" | "submit" | "reset";
  ref?: Ref<HTMLElement>;
  children?: ReactNode;
}

const TONE_CLASS: Record<SurfaceCardTone, string> = {
  default: "bg-surface border-[var(--ring-card)] border-clay-rim text-fg shadow-[var(--shadow-card)]",
  muted: "bg-surface-muted border-0 text-fg",
  brand: "bg-brand-soft border-[var(--ring-card)] border-brand-soft-border text-brand-soft-fg",
  hero: "bg-hero-bg-base border-[var(--ring-card)] border-hero-ring text-hero-fg",
  ink: "bg-ink-bg border border-ink-rim text-ink-fg shadow-[var(--shadow-raised)]",
  success: "bg-success-bg border-[var(--ring-card)] border-success-border text-success-fg",
  warning: "bg-warning-bg border-[var(--ring-card)] border-warning-border text-warning-fg",
  danger: "bg-danger-bg border-[var(--ring-card)] border-danger-border text-danger-fg",
  info: "bg-info-bg border-[var(--ring-card)] border-info-border text-info-fg",
};

const PAD_CLASS: Record<SurfaceCardPadding, string> = {
  none: "p-0",
  sm: "p-[var(--card-pad-sm)]",
  md: "p-[var(--card-pad)]",
  lg: "p-6 sm:p-7",
};

/**
 * Mandatory-rim surface card. Containers stay flat (`--shadow-card`, NO ledge).
 * Ledge & press sink apply ONLY when `interactive={true}` (and admin stays flat via `--ledge: 0px`).
 */
export function SurfaceCard({
  tone = "default",
  interactive = false,
  stitched = false,
  padding = "md",
  as: Component = "div",
  href,
  type,
  className,
  children,
  ref,
  ...rest
}: SurfaceCardProps) {
  const isButton = Component === "button";
  const isLink = Component === "a";

  return (
    <Component
      ref={ref as never}
      href={isLink ? href : undefined}
      type={isButton ? (type ?? "button") : undefined}
      className={cn(
        "relative rounded-[var(--radius-card)]",
        TONE_CLASS[tone],
        PAD_CLASS[padding],
        interactive &&
          "cursor-pointer text-left shadow-[var(--shadow-tap)] transition-[transform,box-shadow,background-color] duration-[var(--duration-press)] ease-[var(--ease-out)] hover:bg-row-hover active:translate-y-[min(2px,var(--ledge))] active:shadow-[0_1px_0_var(--clay-ledge)] focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
        isButton && "w-full",
        isLink && "block no-underline",
        className,
      )}
      {...rest}
    >
      {stitched ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[6px] rounded-[calc(var(--radius-card)-6px)] border-[1.5px] border-dashed border-brand-soft-border"
        />
      ) : null}
      {children}
    </Component>
  );
}
