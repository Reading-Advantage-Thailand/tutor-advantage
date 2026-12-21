import { Check } from "lucide-react";
// Relative import so root vitest (which maps "@" to another app) can load this component.
import { cn } from "../../../lib/utils";

export interface CheckoutStepMeta {
  step: 1 | 2;
  label: string;
  /** Phrases kept whole when wrapping on 320px phones. */
  nowrapTail?: string;
}

export const CHECKOUT_STEPS: readonly CheckoutStepMeta[] = [
  { step: 1, label: "ตรวจสอบคลาส & โค้ดส่วนลด" },
  { step: 2, label: "ชำระเงิน", nowrapTail: "PromptPay QR / บัตร" },
] as const;

export interface CheckoutStepperProps {
  /** Which major step the family is currently on (1 = /enroll, 2 = /payment). */
  currentStep: 1 | 2;
  /** Marks both steps completed (paid or free enrollment success screens). */
  completed?: boolean;
  /** Optional concise context line for sub-steps inside Step 2 (e.g. PDPA age check, QR scan). */
  subStepLabel?: string;
  className?: string;
}

/**
 * Accessible 2-step checkout progress indicator shared between /enroll (Step 1)
 * and /payment (Step 2). Flat informational chrome: semantic tokens only, no
 * ledges, no backdrop-filter, >= 12px reading face with tabular numerals.
 */
export function CheckoutStepper({
  currentStep,
  completed = false,
  subStepLabel,
  className,
}: CheckoutStepperProps) {
  return (
    <nav aria-label="ขั้นตอนการสมัครเรียน" className={cn("px-4 pt-3", className)}>
      <ol className="grid grid-cols-2 gap-3">
        {CHECKOUT_STEPS.map(({ step, label, nowrapTail }) => {
          const isDone = completed || step < currentStep;
          const isCurrent = !completed && step === currentStep;
          const statusSr = isDone
            ? "ผ่านแล้ว:"
            : isCurrent
              ? "ขั้นตอนปัจจุบัน:"
              : "ขั้นตอนถัดไป:";

          return (
            <li
              key={step}
              aria-current={isCurrent ? "step" : undefined}
              className="flex min-w-0 flex-col gap-1.5"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "h-1.5 w-full rounded-full",
                  isDone || isCurrent ? "bg-brand-vivid" : "bg-track",
                )}
              />
              <div className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs leading-none font-semibold tabular-nums",
                    isDone || isCurrent
                      ? "bg-brand-solid text-on-brand"
                      : "border border-clay-rim bg-surface-muted text-fg-muted",
                  )}
                >
                  {isDone ? <Check className="size-3.5" strokeWidth={3} /> : step}
                </span>
                <span
                  className={cn(
                    "min-w-0 text-xs leading-[1.5] text-balance sm:text-[13px]",
                    isCurrent || isDone ? "font-semibold text-fg" : "font-medium text-fg-muted",
                  )}
                >
                  <span className="sr-only">{statusSr} </span>
                  <span className="tabular-nums">{step}.</span>{" "}
                  {nowrapTail ? (
                    <>
                      {label}{" "}
                      <span className="whitespace-nowrap">{nowrapTail}</span>
                    </>
                  ) : (
                    label
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {subStepLabel && !completed ? (
        <p className="mt-2 rounded-full bg-surface-muted px-3 py-1 text-center text-xs leading-[1.6] font-medium text-fg-muted">
          {subStepLabel}
        </p>
      ) : null}
    </nav>
  );
}
