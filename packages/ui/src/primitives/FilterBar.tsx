"use client";

import { useState, type ReactNode } from "react";
import { RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { cn } from "../lib/cn";
import { BottomSheet } from "./BottomSheet";
import { Button } from "./Button";

export interface FilterSelectOption {
  label: string;
  value: string;
}

export interface FilterSelectConfig {
  id: string;
  label: string;
  value: string;
  options: FilterSelectOption[];
  onChange: (value: string) => void;
}

export interface FilterBarProps {
  search?: {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
  };
  /** Maximum 2 inline selects displayed directly; additional selects auto-collapse into the sheet. */
  selects?: FilterSelectConfig[];
  extraFilters?: ReactNode;
  extraFilterCount?: number;
  columnToggle?: ReactNode;
  onReset?: () => void;
  className?: string;
}

/**
 * Toolbar FilterBar enforcing max 2 visible inline selects; overflow collapses cleanly
 * into a mobile-friendly `"ตัวกรอง"` BottomSheet with active filter count badge.
 */
export function FilterBar({
  search,
  selects = [],
  extraFilters,
  extraFilterCount = 0,
  columnToggle,
  onReset,
  className,
}: FilterBarProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const inlineSelects = selects.slice(0, 2);
  const overflowSelects = selects.slice(2);
  const activeOverflowCount =
    extraFilterCount + overflowSelects.filter((s) => s.value !== "" && s.value !== "all").length;
  const hasOverflow = overflowSelects.length > 0 || Boolean(extraFilters);

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {search ? (
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
            placeholder={search.placeholder ?? "ค้นหา…"}
            className="h-[var(--ctl-h,44px)] w-full rounded-[var(--radius-field)] border border-field-border bg-surface pl-9 pr-3 font-sans text-[14px] text-fg placeholder:text-fg-subtle focus-visible:outline-3 focus-visible:outline-focus-ring"
          />
        </div>
      ) : null}

      {inlineSelects.map((sel) => (
        <select
          key={sel.id}
          aria-label={sel.label}
          value={sel.value}
          onChange={(e) => sel.onChange(e.target.value)}
          className="h-[var(--ctl-h,44px)] rounded-[var(--radius-field)] border border-field-border bg-surface px-3 font-sans text-[14px] text-fg focus-visible:outline-3 focus-visible:outline-focus-ring"
        >
          {sel.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ))}

      {hasOverflow ? (
        <Button
          variant="outline"
          size="sm"
          leftIcon={<SlidersHorizontal className="size-4" aria-hidden="true" />}
          onClick={() => setSheetOpen(true)}
        >
          <span>ตัวกรอง</span>
          {activeOverflowCount > 0 ? (
            <span className="inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-brand-soft px-1.5 text-[12px] font-semibold text-brand-soft-fg tabular-nums">
              {activeOverflowCount}
            </span>
          ) : null}
        </Button>
      ) : null}

      {columnToggle}

      {onReset ? (
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<RotateCcw className="size-4" aria-hidden="true" />}
          onClick={onReset}
        >
          ล้างตัวกรอง
        </Button>
      ) : null}

      {hasOverflow ? (
        <BottomSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title="ตัวกรองเพิ่มเติม"
          footer={
            <div className="flex flex-col gap-2">
              <Button variant="primary" fullWidth onClick={() => setSheetOpen(false)}>
                ใช้ตัวกรอง
              </Button>
              {onReset ? (
                <Button
                  variant="outline"
                  fullWidth
                  onClick={() => {
                    onReset();
                    setSheetOpen(false);
                  }}
                >
                  ล้างทั้งหมด
                </Button>
              ) : null}
            </div>
          }
        >
          <div className="flex flex-col gap-4">
            {overflowSelects.map((sel) => (
              <div key={sel.id} className="flex flex-col gap-1.5">
                <label htmlFor={`filter-${sel.id}`} className="text-[14px] font-semibold text-fg">
                  {sel.label}
                </label>
                <select
                  id={`filter-${sel.id}`}
                  value={sel.value}
                  onChange={(e) => sel.onChange(e.target.value)}
                  className="h-[var(--ctl-h,44px)] w-full rounded-[var(--radius-field)] border border-field-border bg-surface px-3 text-[14px] text-fg"
                >
                  {sel.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            {extraFilters}
          </div>
        </BottomSheet>
      ) : null}
    </div>
  );
}
