"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, type LucideIcon } from "lucide-react";
import { cn } from "../lib/cn";
import { useReducedMotion } from "../hooks/useReducedMotion";

export interface CommandPaletteItem {
  id: string;
  label: string;
  subtitle?: string;
  icon?: LucideIcon;
  keywords?: string[];
  shortcut?: string;
  onSelect: () => void;
}

export interface CommandPaletteGroup {
  heading: string;
  items: CommandPaletteItem[];
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: CommandPaletteGroup[];
  placeholder?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  loading?: boolean;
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
  emptyText = "ไม่พบรายการที่ค้นหา",
  enableShortcut = true,
  className,
}: CommandPaletteProps) {
  const [internalQuery, setInternalQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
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
      .map((g) => ({
        heading: g.heading,
        items: g.items.filter((item) => {
          const hay = [item.label, item.subtitle ?? "", ...(item.keywords ?? [])]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        }),
      }))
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

  if (!open) return null;

  const activeItem = flatItems[activeIndex];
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
    <div className="fixed inset-0 z-[var(--z-popover)] flex items-start justify-center px-4 pt-[12vh]">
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
            aria-activedescendant={activeItem ? `ru-cmd-${activeItem.id}` : undefined}
            aria-autocomplete="list"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="h-12 w-full border-0 bg-transparent font-sans text-[16px] sm:text-[15px] text-fg placeholder:text-fg-subtle outline-none"
          />
          <kbd className="hidden sm:inline-flex shrink-0 items-center rounded-[6px] border border-hairline bg-surface-muted px-1.5 py-0.5 font-mono text-[12px] text-fg-subtle">
            Esc
          </kbd>
        </div>

        <div id={listboxId} role="listbox" className="max-h-[360px] overflow-y-auto p-2">
          {loading ? (
            <p className="px-3 py-6 text-center text-[14px] text-fg-subtle">กำลังค้นหา…</p>
          ) : flatItems.length === 0 ? (
            <p className="px-3 py-6 text-center text-[14px] text-fg-subtle">{emptyText}</p>
          ) : (
            filteredGroups.map((group) => (
              <div key={group.heading} className="mb-2 last:mb-0">
                <div className="px-3 py-1.5 text-[12px] font-semibold text-fg-subtle">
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
                        <span className="block truncate font-sans text-[14px] font-medium">
                          {item.label}
                        </span>
                        {item.subtitle ? (
                          <span className="block truncate text-[12px] text-fg-subtle">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </span>
                      {item.shortcut ? (
                        <kbd className="hidden sm:inline-flex shrink-0 items-center rounded-[6px] border border-hairline bg-surface-muted px-1.5 py-0.5 font-mono text-[12px] text-fg-subtle">
                          {item.shortcut}
                        </kbd>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
