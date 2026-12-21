"use client";

import { useRef } from "react";
import { cn } from "../lib/cn";

export interface CountTabItem {
  id: string;
  label: string;
  count?: number;
  disabled?: boolean;
}

export interface CountTabsProps {
  tabs: CountTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  variant?: "underline" | "segmented";
  ariaLabel?: string;
  className?: string;
}

/**
 * Accessible horizontal tabs with optional `tabular-nums` counts and roving arrow-key navigation.
 * Fits cleanly down to `320px` viewports without causing page overflow.
 */
export function CountTabs({
  tabs,
  activeId,
  onChange,
  variant = "underline",
  ariaLabel = "ตัวเลือกมุมมอง",
  className,
}: CountTabsProps) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLButtonElement>) => {
    const enabledIndexes = tabs
      .map((t, i) => (t.disabled ? -1 : i))
      .filter((i) => i >= 0);
    if (enabledIndexes.length === 0) return;

    const currentPos = enabledIndexes.indexOf(index);
    let targetIndex: number | undefined;
    if (event.key === "ArrowRight") {
      targetIndex = enabledIndexes[(currentPos + 1) % enabledIndexes.length];
    } else if (event.key === "ArrowLeft") {
      targetIndex =
        enabledIndexes[(currentPos - 1 + enabledIndexes.length) % enabledIndexes.length];
    } else if (event.key === "Home") {
      targetIndex = enabledIndexes[0];
    } else if (event.key === "End") {
      targetIndex = enabledIndexes[enabledIndexes.length - 1];
    }

    if (targetIndex !== undefined) {
      event.preventDefault();
      buttonRefs.current[targetIndex]?.focus();
      onChange(tabs[targetIndex].id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "flex max-w-full items-center overflow-x-auto [scrollbar-width:none]",
        variant === "underline"
          ? "gap-1 border-b border-hairline"
          : "gap-1 rounded-[var(--radius-ctl)] bg-surface-muted p-1",
        className,
      )}
    >
      {tabs.map((tab, index) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            disabled={tab.disabled}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            className={cn(
              "relative inline-flex min-h-[var(--touch-min,44px)] shrink-0 items-center gap-1.5 whitespace-nowrap font-sans text-[14px] transition-colors focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:-outline-offset-3 disabled:opacity-45",
              variant === "underline"
                ? cn(
                    "px-3 max-[360px]:px-2.5",
                    isActive
                      ? "font-semibold text-brand-fg"
                      : "font-medium text-fg-muted hover:text-fg",
                  )
                : cn(
                    "rounded-[calc(var(--radius-ctl)-4px)] px-3 max-[360px]:px-2.5",
                    isActive
                      ? "bg-surface font-semibold text-fg shadow-[var(--shadow-card)]"
                      : "font-medium text-fg-muted hover:text-fg",
                  ),
            )}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined ? (
              <span
                className={cn(
                  "text-[12px] font-semibold tabular-nums",
                  isActive ? "text-brand-fg" : "text-fg-subtle",
                )}
              >
                {tab.count}
              </span>
            ) : null}
            {variant === "underline" && isActive ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-brand-solid"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
