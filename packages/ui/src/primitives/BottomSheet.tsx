"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "../lib/cn";
import { useReducedMotion } from "../hooks/useReducedMotion";

export interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  snapHeight?: string;
  showClose?: boolean;
  closeLabel?: string;
  className?: string;
}

/**
 * Accessible BottomSheet without `backdrop-filter`.
 * Supports Escape, backdrop tap, visible >=44px close button, and focus restore to trigger.
 */
function BottomSheetBase({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  snapHeight,
  showClose = true,
  closeLabel = "ปิดหน้าต่าง",
  className,
}: BottomSheetProps) {
  const titleId = useId();
  const descId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    lastFocusedRef.current = document.activeElement as HTMLElement | null;
    sheetRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      lastFocusedRef.current?.focus?.();
    };
  }, [open, onOpenChange]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[var(--z-sheet)] flex items-end justify-center">
      {/* Flat opaque-tinted scrim (zero backdrop-filter!) */}
      <button
        type="button"
        aria-label={closeLabel}
        onClick={() => onOpenChange(false)}
        className={cn(
          "fixed inset-0 cursor-default border-0 bg-scrim",
          !reducedMotion && "ru-animate-fade-in",
        )}
      />

      <div
        ref={sheetRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        style={{ maxHeight: snapHeight ?? "88dvh" }}
        className={cn(
          "relative z-10 flex w-full max-w-[768px] flex-col overflow-hidden rounded-t-[var(--radius-sheet)] border-t-[1.5px] border-clay-rim bg-surface-elevated text-fg shadow-[var(--shadow-popover)] outline-none pb-[var(--safe-bottom)]",
          !reducedMotion && "ru-animate-sheet-in",
          className,
        )}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-2.5 pb-1" aria-hidden="true">
          <span className="h-[5px] w-10 rounded-full bg-clay-rim" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-1">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-heading text-[20px] font-bold leading-[1.35] text-fg [text-wrap:balance]"
            >
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-1 font-sans text-[14px] leading-[1.6] text-fg-muted">
                {description}
              </p>
            ) : null}
          </div>
          {showClose ? (
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label={closeLabel}
              className="inline-flex size-[var(--touch-min,44px)] shrink-0 items-center justify-center rounded-full text-fg-muted hover:bg-press hover:text-fg focus-visible:outline-3 focus-visible:outline-focus-ring"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>

        {/* Footer */}
        {footer ? (
          <div className="flex flex-col gap-2 border-t border-hairline px-5 py-4">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}

export function BottomSheetBody({ className, children }: { className?: string; children?: ReactNode }) {
  return <div className={cn("flex flex-col gap-3", className)}>{children}</div>;
}

export function BottomSheetFooter({ className, children }: { className?: string; children?: ReactNode }) {
  return <div className={cn("flex flex-col gap-2", className)}>{children}</div>;
}

export const BottomSheet = Object.assign(BottomSheetBase, {
  Body: BottomSheetBody,
  Footer: BottomSheetFooter,
});
