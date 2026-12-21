"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { Button } from "./Button";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Single clear sentence stating the real consequence of confirming. */
  consequence: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  reasonRequired?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  /** Optional phrase the operator must type before confirming high-risk finance actions. */
  typeToConfirm?: string;
  loading?: boolean;
  onConfirm: (payload: { reason?: string }) => void;
}

/**
 * Safe confirmation dialog.
 * - Initial focus ALWAYS lands on the safe Cancel option.
 * - Supports mandatory reason text and `typeToConfirm` guards for financial / destructive operations.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  consequence,
  confirmLabel,
  cancelLabel = "กลับไป",
  tone = "primary",
  reasonRequired = false,
  reasonLabel = "เหตุผล",
  reasonPlaceholder = "ระบุเหตุผลเพื่อบันทึกประวัติการดำเนินการ",
  typeToConfirm,
  loading = false,
  onConfirm,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const reasonId = useId();
  const confirmInputId = useId();
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");

  useEffect(() => {
    if (open) {
      setReason("");
      setTyped("");
      // Focus safe cancel button first.
      requestAnimationFrame(() => cancelRef.current?.focus());
    }
  }, [open]);

  const reasonValid = !reasonRequired || reason.trim().length > 0;
  const typedValid = !typeToConfirm || typed.trim() === typeToConfirm;
  const canConfirm = reasonValid && typedValid && !loading;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={consequence}
      size="sm"
      showClose={false}
      footer={
        <>
          <Button
            ref={cancelRef}
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            size="sm"
            loading={loading}
            disabled={!canConfirm}
            onClick={() => onConfirm({ reason: reasonRequired ? reason.trim() : undefined })}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {reasonRequired || typeToConfirm ? (
        <div className="flex flex-col gap-3">
          {reasonRequired ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={reasonId} className="font-sans text-[14px] font-semibold text-fg">
                {reasonLabel}
              </label>
              <textarea
                id={reasonId}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={reasonPlaceholder}
                className="w-full rounded-[var(--radius-field)] border border-field-border bg-surface px-3 py-2 font-sans text-[14px] text-fg focus-visible:outline-3 focus-visible:outline-focus-ring"
              />
            </div>
          ) : null}

          {typeToConfirm ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={confirmInputId} className="font-sans text-[14px] text-fg-muted">
                พิมพ์ <strong className="font-semibold text-fg">{typeToConfirm}</strong> เพื่อดำเนินการต่อ
              </label>
              <input
                id={confirmInputId}
                type="text"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                className="h-[var(--ctl-h,44px)] w-full rounded-[var(--radius-field)] border border-field-border bg-surface px-3 font-sans text-[14px] text-fg focus-visible:outline-3 focus-visible:outline-focus-ring"
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
