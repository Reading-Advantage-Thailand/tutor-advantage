"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { cn } from "../lib/cn";
import { useThemeVolume } from "../lib/volume";
import { ReedyMascot } from "../edtech/ReedyMascot";
import { SurfaceCard } from "./SurfaceCard";
import { Button } from "./Button";

export interface ErrorStateProps {
  title: string;
  /** Plain Thai explanation stating cause + recovery path. */
  cause: string;
  recoveryLabel?: string;
  onRetry: () => void;
  /** Optional short reference code (shown on tutor/admin only). */
  errorCode?: string;
  className?: string;
}

/**
 * Honest ErrorState always stating cause + recovery action.
 * Shows Reedy `oops` on `student` / `storytime` only (NEVER for child wrong answers, NEVER on `admin`/`tutor`).
 */
export function ErrorState({
  title,
  cause,
  recoveryLabel = "ลองอีกครั้ง",
  onRetry,
  errorCode,
  className,
}: ErrorStateProps) {
  const volume = useThemeVolume();
  const isKid = volume === "student" || volume === "storytime";

  return (
    <SurfaceCard
      tone="default"
      padding="lg"
      role="alert"
      className={cn("flex flex-col items-center gap-3 text-center", className)}
    >
      {isKid ? (
        <ReedyMascot mood="oops" size="md" decorative />
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex items-center justify-center rounded-[var(--radius-tile)] bg-danger-bg text-danger-fg",
            volume === "tutor" ? "size-14" : "size-10",
          )}
        >
          <AlertTriangle className={volume === "tutor" ? "size-7" : "size-5"} strokeWidth={2.2} />
        </span>
      )}

      <div className="max-w-[360px] space-y-1">
        <h3 className="font-heading text-[18px] font-bold leading-[1.4] text-fg [text-wrap:balance]">
          {title}
        </h3>
        <p className="font-sans text-[14px] leading-[1.6] text-fg-muted [text-wrap:balance]">
          {cause}
        </p>
        {!isKid && errorCode ? (
          <p className="pt-1 font-mono text-[12px] text-fg-subtle">{errorCode}</p>
        ) : null}
      </div>

      <Button
        variant="primary"
        size="sm"
        leftIcon={<RotateCcw className="size-4" aria-hidden="true" />}
        onClick={onRetry}
      >
        {recoveryLabel}
      </Button>
    </SurfaceCard>
  );
}
