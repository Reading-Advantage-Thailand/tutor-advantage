"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Loader2, Search, type LucideIcon } from "lucide-react";
import { cn } from "../lib/cn";
import { useReducedMotion } from "../hooks/useReducedMotion";

export interface CommandPaletteItem {
  id: string;
  label: string;
  subtitle?: string;
  /** Optional short right-aligned status/category label (tabular-nums friendly). */
  badge?: string;
  icon?: LucideIcon;
  keywords?: string[];
  shortcut?: string;
  onSelect: () => void;
}

export interface CommandPaletteGroup {
  heading: string;
  items: CommandPaletteItem[];
  /**
   * When true, items are already matched by an external/async search backend and
   * bypass local `hay.includes(q)` filtering. Defaults to false.
   */
  skipClientFilter?: boolean;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: CommandPaletteGroup[];
  placeholder?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  loading?: boolean;
  /** Status text shown while async search is in flight (default: "กำลังค้นหา…"). */
  loadingText?: string;
  /** Optional non-blocking inline notice (e.g. offline/live-search fallback). */
  statusMessage?: string | null;
  emptyText?: string;
  /** Attach global Cmd+K / Ctrl+K shortcut listener (default: true). */
  enableShortcut?: boolean;
  className?: string;
}

/**
 * Accessible `Cmd+K` / `Ctrl+K` Quick Jump Command Palette.
 * Full combobox + listbox ARIA pattern with ArrowUp / ArrowDown / Enter / Escape navigation.
 */
export function CommandPalette({
  open,
  onOpenChange,
  groups,
  placeholder = "ค้นหาหน้า คำสั่ง หรือรายการด่วน…",
  searchValue,
  onSearchChange,
  loading = false,
  loadingText = "กำลังค้นหา…",
  statusMessage = null,
  emptyText = "ไม่พบรายการที่ค้นหา",
  enableShortcut = true,
  className,
}: CommandPaletteProps) {
  const [internalQuery, setInternalQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();
  const dialogLabelId = useId();
  const reducedMotion = useReducedMotion();

  const query = searchValue ?? internalQuery;
  const setQuery = (val: string) => {
    if (onSearchChange) onSearchChange(val);
    else setInternalQuery(val);
  };

  // Global Cmd+K / Ctrl+K listener
  useEffect(() => {
    if (!enableShortcut) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableShortcut, open, onOpenChange]);

  // Reset & focus search input when opened
  useEffect(() => {
    if (open) {
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (!onSearchChange) {
      setInternalQuery("");
    }
  }, [open, onSearchChange]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups.filter((g) => g.items.length > 0);
    return groups
      .map((g) => {
        if (g.skipClientFilter) return g;
        return {
          ...g,
          items: g.items.filter((item) => {
            const hay = [item.label, item.subtitle ?? "", item.badge ?? "", ...(item.keywords ?? [])]
              .join(" ")
              .toLowerCase();
            return hay.includes(q);
          }),
        };
      })
      .filter((g) => g.items.length > 0);
  }, [groups, query]);

  const flatItems = useMemo(
    () => filteredGroups.flatMap((g) => g.items),
    [filteredGroups],
  );

  useEffect(() => {
    if (activeIndex >= flatItems.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, flatItems.length]);

  const activeItem = flatItems[activeIndex];
  const activeOptionId = activeItem ? `ru-cmd-${activeItem.id}` : undefined;

  useEffect(() => {
    if (!open || !activeOptionId || !listboxRef.current) return;
    const el = document.getElementById(activeOptionId);
    if (el && listboxRef.current.contains(el) && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeOptionId]);

  if (!open) return null;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onOpenChange(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatItems.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      }
    } else if (event.key === "Enter" && activeItem) {
      event.preventDefault();
      activeItem.onSelect();
      onOpenChange(false);
    }
  };

  let runningIndex = -1;

  return (
    <div className="fixed inset-0 z-[var(--z-popover)] flex items-start justify-center px-4 pt-[10vh] sm:pt-[12vh]">
      <button
        type="button"
        aria-label="ปิดหน้าต่างค้นหาด่วน"
        onClick={() => onOpenChange(false)}
        className={cn(
          "fixed inset-0 cursor-default border-0 bg-scrim",
          !reducedMotion && "ru-animate-fade-in",
        )}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={dialogLabelId}
        className={cn(
          "relative z-10 w-full max-w-[560px] overflow-hidden rounded-[var(--radius-dialog)] border border-clay-rim bg-surface-elevated text-fg shadow-[var(--shadow-popover)]",
          !reducedMotion && "ru-animate-pop-in",
          className,
        )}
      >
        <h2 id={dialogLabelId} className="sr-only">
          ค้นหาด่วน
        </h2>

        <div className="flex items-center gap-2.5 border-b border-hairline px-4">
          <Search className="size-[18px] shrink-0 text-fg-subtle" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-busy={loading || undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="h-12 w-full min-w-0 border-0 bg-transparent font-sans text-[16px] leading-[1.6] text-fg placeholder:text-fg-subtle outline-none sm:text-[15px]"
          />
          {loading ? (
            <Loader2
              className={cn("size-4 shrink-0 text-fg-subtle", !reducedMotion && "ru-animate-spin")}
              aria-hidden="true"
            />
          ) : null}
          <kbd className="hidden shrink-0 items-center rounded-[6px] border border-hairline bg-surface-muted px-1.5 py-0.5 font-mono text-[12px] leading-[1.6] text-fg-subtle sm:inline-flex">
            Esc
          </kbd>
        </div>

        <div
          ref={listboxRef}
          id={listboxId}
          role="listbox"
          aria-busy={loading || undefined}
          className="max-h-[380px] overflow-y-auto p-2"
        >
          {loading && flatItems.length === 0 ? (
            <p role="status" aria-live="polite" className="px-3 py-6 text-center text-[14px] leading-[1.6] text-fg-subtle">
              {loadingText}
            </p>
          ) : flatItems.length === 0 ? (
            <div className="px-3 py-6 text-center">
              <p className="text-[14px] leading-[1.6] text-fg-subtle">{emptyText}</p>
              {statusMessage ? (
                <p role="status" aria-live="polite" className="mt-1.5 text-[12px] leading-[1.6] text-fg-muted">
                  {statusMessage}
                </p>
              ) : null}
            </div>
          ) : (
            <>
              {loading ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-1.5 flex items-center gap-2 rounded-[var(--radius-ctl-sm)] bg-surface-muted px-3 py-1.5 text-[12px] leading-[1.6] text-fg-muted"
                >
                  <Loader2
                    className={cn("size-3.5 shrink-0 text-fg-subtle", !reducedMotion && "ru-animate-spin")}
                    aria-hidden="true"
                  />
                  <span>{loadingText}</span>
                </div>
              ) : statusMessage ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-1.5 rounded-[var(--radius-ctl-sm)] border border-hairline bg-surface-muted px-3 py-1.5 text-[12px] leading-[1.6] text-fg-muted"
                >
                  {statusMessage}
                </div>
              ) : null}
              {filteredGroups.map((group) => (
                <div key={group.heading} className="mb-2 last:mb-0">
                  <div className="px-3 py-1.5 text-[12px] leading-[1.6] font-semibold text-fg-subtle">
                    {group.heading}
                  </div>
                  {group.items.map((item) => {
                    runningIndex += 1;
                    const idx = runningIndex;
                    const isActive = idx === activeIndex;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        id={`ru-cmd-${item.id}`}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          item.onSelect();
                          onOpenChange(false);
                        }}
                        className={cn(
                          "flex min-h-[44px] w-full items-center gap-3 rounded-[var(--radius-ctl-sm)] px-3 py-2 text-left transition-colors",
                          isActive ? "bg-brand-soft text-brand-soft-fg" : "text-fg hover:bg-row-hover",
                        )}
                      >
                        {Icon ? (
                          <Icon className="size-[18px] shrink-0" strokeWidth={2} aria-hidden="true" />
                        ) : null}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-sans text-[14px] leading-[1.6] font-medium">
                            {item.label}
                          </span>
                          {item.subtitle ? (
                            <span
                              className={cn(
                                "block truncate text-[12px] leading-[1.6] tabular-nums",
                                isActive ? "text-brand-soft-fg" : "text-fg-subtle",
                              )}
                            >
                              {item.subtitle}
                            </span>
                          ) : null}
                        </span>
                        {item.badge ? (
                          <span
                            className={cn(
                              "shrink-0 rounded-[6px] border px-2 py-0.5 text-[12px] leading-[1.6] font-medium whitespace-nowrap tabular-nums",
                              isActive
                                ? "border-brand-soft-border bg-surface text-brand-soft-fg"
                                : "border-hairline bg-surface-muted text-fg-muted",
                            )}
                          >
                            {item.badge}
                          </span>
                        ) : null}
                        {item.shortcut ? (
                          <kbd className="hidden shrink-0 items-center rounded-[6px] border border-hairline bg-surface-muted px-1.5 py-0.5 font-mono text-[12px] leading-[1.6] text-fg-subtle sm:inline-flex">
                            {item.shortcut}
                          </kbd>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
