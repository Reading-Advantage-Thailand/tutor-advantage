"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { CheckCircle2, Sparkles } from "lucide-react";
import { cn } from "../lib/cn";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { useSoundEffects } from "../hooks/useSoundEffects";
import { useHaptics } from "../hooks/useHaptics";
import { Button } from "../primitives/Button";
import { ReedyMascot } from "./ReedyMascot";

export interface CelebrationAction {
  label: string;
  onClick: () => void;
}

export interface CelebrationOverlayProps {
  open: boolean;
  title: string;
  subtitle?: string;
  rewardChip?: string;
  mood?: "cheer" | "happy";
  primaryAction: CelebrationAction;
  secondaryAction?: CelebrationAction;
  variant?: "banner" | "fullscreen";
  onDismiss?: () => void;
  className?: string;
}

const CONFETTI_PIECES = [
  { left: "12%", color: "bg-answer-a", x: "-18px", rot: "160deg", delay: "0ms" },
  { left: "24%", color: "bg-answer-b", x: "20px", rot: "-140deg", delay: "60ms" },
  { left: "36%", color: "bg-answer-c", x: "-12px", rot: "200deg", delay: "110ms" },
  { left: "49%", color: "bg-answer-d", x: "16px", rot: "-170deg", delay: "40ms" },
  { left: "62%", color: "bg-answer-a", x: "22px", rot: "150deg", delay: "90ms" },
  { left: "73%", color: "bg-answer-b", x: "-20px", rot: "-190deg", delay: "30ms" },
  { left: "84%", color: "bg-answer-c", x: "14px", rot: "130deg", delay: "130ms" },
  { left: "90%", color: "bg-answer-d", x: "-14px", rot: "-150deg", delay: "75ms" },
] as const;

/**
 * Celebrates real milestones (lesson reveal, Storytime week complete, checkout success).
 * - GPU-composited confetti (`transform` + `opacity` only), runs once, disabled under reduced motion.
 * - Fires gentle `celebration` sound + `success` haptic once per open (honors mute flags).
 */
export function CelebrationOverlay({
  open,
  title,
  subtitle,
  rewardChip,
  mood = "cheer",
  primaryAction,
  secondaryAction,
  variant = "banner",
  onDismiss,
  className,
}: CelebrationOverlayProps) {
  const reducedMotion = useReducedMotion();
  const { play } = useSoundEffects();
  const { notify } = useHaptics();
  const firedRef = useRef(false);

  useEffect(() => {
    if (open && !firedRef.current) {
      firedRef.current = true;
      play("celebration");
      notify("success");
    } else if (!open) {
      firedRef.current = false;
    }
  }, [open, play, notify]);

  useEffect(() => {
    if (!open || variant !== "fullscreen" || !onDismiss) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, variant, onDismiss]);

  if (!open) return null;

  if (variant === "banner") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "relative flex items-center gap-4 overflow-hidden rounded-[var(--radius-card)] border-[1.5px] border-success-border bg-success-bg p-5 text-success-fg",
          !reducedMotion && "ru-animate-pop-in",
          className,
        )}
      >
        <ReedyMascot mood={mood} size="xl" narrowSize="sm" decorative className="shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CheckCircle2 className="size-6 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            <h3 className="font-heading text-[22px] font-bold leading-[1.3] text-success-fg">
              {title}
            </h3>
          </div>
          {subtitle ? (
            <p className="font-sans text-[15px] leading-[1.6] text-fg">{subtitle}</p>
          ) : null}
          {rewardChip ? (
            <span
              data-reward-group="sunshine"
              className="inline-flex h-8 w-fit items-center gap-1.5 rounded-full bg-accent-solid px-3 font-sans text-[14px] font-semibold text-on-accent shadow-[inset_0_0_0_1.5px_var(--accent-edge)] tabular-nums"
            >
              <Sparkles className="size-4" aria-hidden="true" />
              {rewardChip}
            </span>
          ) : null}
          <div className="mt-1 flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={primaryAction.onClick}>
              {primaryAction.label}
            </Button>
            {secondaryAction ? (
              <Button variant="outline" size="sm" onClick={secondaryAction.onClick}>
                {secondaryAction.label}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ru-celebration-title"
      className={cn(
        "fixed inset-0 z-[var(--z-overlay)] flex flex-col items-center justify-center overflow-hidden bg-app px-6 py-8 text-center",
        !reducedMotion && "ru-animate-fade-in",
        className,
      )}
    >
      {/* Flat rounded confetti — transform/opacity only, disabled under prefers-reduced-motion */}
      {!reducedMotion ? (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          {CONFETTI_PIECES.map((piece, idx) => (
            <span
              key={idx}
              style={
                {
                  left: piece.left,
                  top: "12%",
                  "--confetti-x": piece.x,
                  "--confetti-rot": piece.rot,
                  animationDelay: piece.delay,
                } as CSSProperties
              }
              className={cn(
                "ru-animate-confetti absolute h-3.5 w-2.5 rounded-[4px] opacity-0",
                piece.color,
              )}
            />
          ))}
        </div>
      ) : null}

      <div
        className={cn(
          "relative z-10 flex w-full max-w-[380px] flex-col items-center gap-4",
          !reducedMotion && "ru-animate-pop-in",
        )}
      >
        <ReedyMascot mood={mood} size="lg" decorative />

        <h2
          id="ru-celebration-title"
          className="font-heading text-[28px] font-bold leading-[1.3] text-fg [text-wrap:balance]"
        >
          {title}
        </h2>

        {subtitle ? (
          <p className="font-sans text-[16px] leading-[1.65] text-fg-muted [text-wrap:balance]">
            {subtitle}
          </p>
        ) : null}

        {rewardChip ? (
          <span
            data-reward-group="sunshine"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-solid px-4 font-sans text-[15px] font-semibold text-on-accent shadow-[inset_0_0_0_1.5px_var(--accent-edge)] tabular-nums"
          >
            <Sparkles className="size-4" aria-hidden="true" />
            {rewardChip}
          </span>
        ) : null}

        <div className="mt-4 flex w-full flex-col gap-3">
          <Button variant="primary" size="lg" fullWidth onClick={primaryAction.onClick}>
            {primaryAction.label}
          </Button>
          {secondaryAction ? (
            <Button variant="outline" size="md" fullWidth onClick={secondaryAction.onClick}>
              {secondaryAction.label}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
