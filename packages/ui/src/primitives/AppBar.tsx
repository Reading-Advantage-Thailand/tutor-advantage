import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export interface AppBarProps {
  variant?: "solid" | "hero" | "transparent";
  title?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  scrolled?: boolean;
  className?: string;
}

/**
 * Sticky opaque AppBar (strictly ZERO `backdrop-filter`).
 * Respects `--safe-top` and `--appbar-h`.
 */
export function AppBar({
  variant = "solid",
  title,
  leading,
  trailing,
  scrolled = false,
  className,
}: AppBarProps) {
  return (
    <header
      data-scrolled={scrolled ? "true" : undefined}
      className={cn(
        "sticky top-0 z-[var(--z-appbar)] flex min-h-[calc(var(--appbar-h,56px)+var(--safe-top,0px))] w-full items-center justify-between gap-2 px-3 pt-[var(--safe-top,0px)] transition-colors",
        variant === "solid" &&
          cn(
            "bg-surface-nav text-fg border-b",
            scrolled ? "border-clay-rim" : "border-hairline",
          ),
        variant === "hero" && "bg-hero-bg-base text-hero-fg border-b border-hero-ring",
        variant === "transparent" && "bg-transparent text-fg border-b border-transparent",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {leading}
        {title ? (
          <div className="min-w-0 truncate font-heading text-[18px] font-semibold leading-[1.35]">
            {title}
          </div>
        ) : null}
      </div>
      {trailing ? <div className="flex shrink-0 items-center gap-1">{trailing}</div> : null}
    </header>
  );
}
