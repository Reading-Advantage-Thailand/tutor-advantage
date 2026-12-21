import type { LucideIcon } from "lucide-react";
import { cn } from "../lib/cn";

export interface TabBarItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  badgeCount?: number;
  active: boolean;
}

export interface TabBarProps {
  items: TabBarItem[];
  ariaLabel?: string;
  className?: string;
}

/**
 * Flat fixed bottom TabBar (NO clay ledge, NO `backdrop-filter`).
 * Emits an in-flow `[data-tabbar-spacer]` so short pages never scroll behind the bar.
 */
export function TabBar({ items, ariaLabel = "เมนูนำทางหลัก", className }: TabBarProps) {
  return (
    <>
      <div
        data-tabbar-spacer=""
        aria-hidden="true"
        className="h-[calc(var(--tabbar-h,76px)+var(--safe-bottom,0px))] w-full shrink-0"
      />
      <nav
        aria-label={ariaLabel}
        className={cn(
          "fixed inset-x-0 bottom-0 z-[var(--z-tabbar)] mx-auto flex h-[calc(var(--tabbar-h,76px)+var(--safe-bottom,0px))] w-full max-w-[var(--max-mobile,768px)] items-start justify-around rounded-t-[24px] border-t-[1.5px] border-clay-rim bg-surface-nav px-2 pt-2 pb-[var(--safe-bottom,0px)] shadow-[var(--shadow-float)]",
          className,
        )}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const badgeText =
            item.badgeCount && item.badgeCount > 0
              ? item.badgeCount > 99
                ? "99+"
                : String(item.badgeCount)
              : null;

          return (
            <a
              key={item.id}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className="group relative flex min-h-[48px] min-w-[56px] flex-1 flex-col items-center justify-start gap-1 rounded-[12px] px-1 no-underline focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
            >
              <span
                className={cn(
                  "relative inline-flex h-[32px] w-[60px] items-center justify-center rounded-full transition-colors duration-[var(--duration-fast)]",
                  item.active ? "bg-brand-soft text-brand-fg" : "text-fg-muted group-hover:bg-press",
                )}
              >
                <Icon
                  className="size-5"
                  strokeWidth={item.active ? 2.4 : 2}
                  aria-hidden="true"
                />
                {badgeText ? (
                  <span
                    aria-label={`${badgeText} รายการใหม่`}
                    className="absolute -right-0.5 -top-1 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-danger-solid px-1 font-sans text-[12px] font-semibold leading-none text-on-danger tabular-nums"
                  >
                    {badgeText}
                  </span>
                ) : null}
              </span>
              <span
                className={cn(
                  "whitespace-nowrap font-sans text-[12px] leading-[1.3]",
                  item.active ? "font-semibold text-brand-fg" : "font-medium text-fg-muted",
                )}
              >
                {item.label}
              </span>
            </a>
          );
        })}
      </nav>
    </>
  );
}
