"use client";

import { useEffect, useId, useRef, type ReactNode, type Ref } from "react";
import { X } from "lucide-react";
import { cn } from "../lib/cn";
import { useReducedMotion } from "../hooks/useReducedMotion";

export type DialogSize = "sm" | "md" | "lg";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  size?: DialogSize;
  showClose?: boolean;
  closeLabel?: string;
  initialFocusRef?: Ref<HTMLElement | null>;
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
}

const SIZE_CLASS: Record<DialogSize, string> = {
  sm: "max-w-[400px]",
  md: "max-w-[520px]",
  lg: "max-w-[680px]",
};

/**
 * Accessible Dialog (`role="dialog"`, `aria-modal`, Escape, focus restore, zero `backdrop-filter`).
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  size = "md",
  showClose = true,
  closeLabel = "ปิดหน้าต่าง",
  initialFocusRef,
  footer,
  children,
  className,
}: DialogProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    lastFocusedRef.current = document.activeElement as HTMLElement | null;
    const targetEl =
      initialFocusRef && typeof initialFocusRef === "object" && "current" in initialFocusRef
        ? initialFocusRef.current
        : null;
    if (targetEl) {
      targetEl.focus();
    } else if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
      panelRef.current.focus();
    }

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
  }, [open, onOpenChange, initialFocusRef]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[var(--z-sheet)] flex items-end justify-center p-4 sm:items-center">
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
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={cn(
          "relative z-10 flex w-full flex-col overflow-hidden rounded-[var(--radius-dialog)] border-[var(--ring-card)] border-clay-rim bg-surface-elevated text-fg shadow-[var(--shadow-popover)] outline-none max-h-[88dvh]",
          SIZE_CLASS[size],
          !reducedMotion && "ru-animate-pop-in",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-heading text-[18px] sm:text-[20px] font-bold leading-[1.35] text-fg [text-wrap:balance]"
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

        {children ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        ) : null}

        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline px-5 py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
