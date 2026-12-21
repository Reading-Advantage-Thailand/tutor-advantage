"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface WizardStep {
  number: 1 | 2 | 3;
  title: string;
  shortTitle: string;
}

export interface WizardStepperProps {
  steps: readonly WizardStep[];
  currentStep: 1 | 2 | 3;
  /** Highest step the tutor has already unlocked/completed (allows clicking back freely). */
  maxReachedStep: 1 | 2 | 3;
  onSelectStep: (step: 1 | 2 | 3) => void;
  ariaLabel?: string;
}

/**
 * Guided 3-step horizontal stepper (Tutor volume: flat, hairline-connected,
 * >= 44px touch targets, color + check/number + Thai word).
 */
export function WizardStepper({
  steps,
  currentStep,
  maxReachedStep,
  onSelectStep,
  ariaLabel = "ขั้นตอนการตั้งค่าคลาส",
}: WizardStepperProps) {
  return (
    <nav aria-label={ariaLabel} className="ds-card px-3 py-3 sm:px-5 sm:py-4">
      <ol className="grid grid-cols-3 gap-2 sm:gap-4">
        {steps.map((step, index) => {
          const isCurrent = step.number === currentStep;
          const isDone = step.number < currentStep;
          const canJump = step.number <= maxReachedStep && !isCurrent;
          return (
            <li key={step.number} className="relative flex min-w-0 items-center gap-2">
              <button
                type="button"
                disabled={!canJump && !isCurrent}
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => {
                  if (canJump) onSelectStep(step.number);
                }}
                className={cn(
                  "flex min-h-11 w-full min-w-0 items-center gap-2 rounded-(--radius-ctl) px-2 py-1.5 text-left transition-colors outline-none",
                  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-focus-ring",
                  canJump && "cursor-pointer hover:bg-row-hover active:bg-press",
                  !canJump && !isCurrent && "cursor-default opacity-60",
                  isCurrent && "bg-brand-soft",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular",
                    isCurrent && "bg-brand-solid text-on-brand",
                    isDone && "bg-success-bg text-success-fg",
                    !isCurrent && !isDone && "bg-surface-muted text-fg-muted",
                  )}
                >
                  {isDone ? <Check className="size-4" strokeWidth={2.6} /> : step.number}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-xs leading-[1.35] font-semibold sm:hidden",
                      isCurrent ? "text-brand-soft-fg" : isDone ? "text-fg" : "text-fg-muted",
                    )}
                  >
                    {step.shortTitle}
                  </span>
                  <span
                    className={cn(
                      "hidden text-[0.8125rem] leading-[1.4] font-semibold text-balance-th sm:block",
                      isCurrent ? "text-brand-soft-fg" : isDone ? "text-fg" : "text-fg-muted",
                    )}
                  >
                    {step.title}
                  </span>
                </span>
              </button>
              {index < steps.length - 1 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "hidden h-px w-3 shrink-0 sm:block",
                    step.number < currentStep ? "bg-brand-solid" : "bg-hairline",
                  )}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
