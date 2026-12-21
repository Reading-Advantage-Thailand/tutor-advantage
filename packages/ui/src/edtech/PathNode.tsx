"use client";

import type { ReactNode } from "react";
import {
  BookOpen,
  Check,
  Lock,
  Mic,
  Play,
  Radio,
  RotateCcw,
  Star,
  Trophy,
} from "lucide-react";
import { cn } from "../lib/cn";
import { useSoundEffects } from "../hooks/useSoundEffects";
import { useHaptics } from "../hooks/useHaptics";
import { useReducedMotion } from "../hooks/useReducedMotion";

export type PathNodeKind = "lesson" | "storytime" | "voice" | "review" | "live" | "milestone";
export type PathNodeState = "locked" | "available" | "current" | "live" | "done";

export interface PathNodeData {
  id: string;
  title: string;
  unitLabel?: string;
  kind: PathNodeKind;
  state: PathNodeState;
  starsEarned?: 0 | 1 | 2 | 3;
  metaLabel?: string;
  /** Optional custom icon override. */
  href?: string;
}

export interface PathNodeProps extends PathNodeData {
  onPress?: (node: PathNodeData) => void;
  /** Optional mascot anchor placed beside the node (never overlaps the tap target). */
  mascotSlot?: ReactNode;
  className?: string;
  /** Visual alignment slot along the winding path. */
  offsetPx?: number;
}

function getNodeIcon(kind: PathNodeKind, state: PathNodeState) {
  if (state === "locked") return Lock;
  if (state === "done" && kind !== "milestone") return Check;
  if (state === "live" || kind === "live") return Radio;
  switch (kind) {
    case "storytime":
      return BookOpen;
    case "voice":
      return Mic;
    case "review":
      return RotateCcw;
    case "milestone":
      return Trophy;
    default:
      return Play;
  }
}

const STATE_LABEL: Record<PathNodeState, string> = {
  locked: "รอปลดล็อก",
  available: "พร้อมเรียน",
  current: "บทปัจจุบัน",
  live: "ครูกำลังสอนอยู่",
  done: "ผ่านแล้ว",
};

const NODE_STYLE: Record<PathNodeState, string> = {
  locked:
    "bg-node-locked-bg text-node-locked-fg shadow-[0_4px_0_var(--node-locked-edge)] active:translate-y-[3px] active:shadow-[0_1px_0_var(--node-locked-edge)]",
  available:
    "bg-node-current-bg text-node-current-fg shadow-[0_5px_0_var(--node-current-edge)] active:translate-y-[4px] active:shadow-[0_1px_0_var(--node-current-edge)]",
  current:
    "bg-node-current-bg text-node-current-fg shadow-[0_5px_0_var(--node-current-edge)] ring-4 ring-brand-vivid/35 ring-offset-4 ring-offset-app active:translate-y-[4px] active:shadow-[0_1px_0_var(--node-current-edge)]",
  live:
    "bg-node-live-bg text-node-live-fg shadow-[0_5px_0_var(--node-live-edge)] ring-4 ring-node-live-bg/30 ring-offset-4 ring-offset-app active:translate-y-[4px] active:shadow-[0_1px_0_var(--node-live-edge)]",
  done:
    "bg-node-done-bg text-node-done-fg shadow-[0_4px_0_var(--node-done-edge)] active:translate-y-[3px] active:shadow-[0_1px_0_var(--node-done-edge)]",
};

/**
 * Tactile circular clay node on the Adventure Learning Path (64px default, 72px active/live/milestone).
 * Locked nodes remain gently tappable so children receive an encouraging unlock hint instead of a dead tap.
 */
export function PathNode({
  id,
  title,
  unitLabel,
  kind,
  state,
  starsEarned = 0,
  metaLabel,
  href,
  onPress,
  mascotSlot,
  className,
  offsetPx = 0,
}: PathNodeProps) {
  const { play } = useSoundEffects();
  const { impact } = useHaptics();
  const reducedMotion = useReducedMotion();

  const Icon = getNodeIcon(kind, state);
  const isHeroSize = state === "current" || state === "live" || kind === "milestone";
  const isRewardMilestone = kind === "milestone" && state !== "locked";

  const handleClick = () => {
    play("tap");
    impact("light");
    onPress?.({ id, title, unitLabel, kind, state, starsEarned, metaLabel, href });
  };

  const stateStyle = isRewardMilestone
    ? "bg-node-reward-bg text-node-reward-fg shadow-[0_5px_0_var(--node-reward-edge)] active:translate-y-[4px] active:shadow-[0_1px_0_var(--node-reward-edge)]"
    : NODE_STYLE[state];

  const starsCount = Math.min(3, Math.max(0, starsEarned));
  const accessibleName = [
    unitLabel,
    title,
    STATE_LABEL[state],
    starsCount > 0 ? `ได้ ${starsCount} ดาว` : undefined,
    metaLabel,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      data-path-node={id}
      data-state={state}
      className={cn("relative flex flex-col items-center gap-2", className)}
      style={{ transform: offsetPx !== 0 ? `translateX(${offsetPx}px)` : undefined }}
    >
      <div className="relative flex items-center justify-center">
        <button
          type="button"
          onClick={handleClick}
          aria-label={accessibleName}
          aria-current={state === "current" ? "step" : undefined}
          className={cn(
            "relative flex cursor-pointer items-center justify-center rounded-full border-0 transition-transform duration-[var(--duration-press)] ease-[var(--ease-out)] focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-4",
            isHeroSize ? "size-[72px]" : "size-[64px]",
            stateStyle,
          )}
        >
          {state === "current" && !reducedMotion ? (
            <span
              aria-hidden="true"
              className="ru-animate-pulse-soft pointer-events-none absolute -inset-2 rounded-full border-2 border-brand-vivid"
            />
          ) : null}
          <Icon className={cn(isHeroSize ? "size-8" : "size-7")} strokeWidth={2.3} aria-hidden="true" />
        </button>

        {mascotSlot ? (
          <div className="pointer-events-none absolute left-[calc(100%+12px)] top-1/2 -translate-y-1/2">
            {mascotSlot}
          </div>
        ) : null}
      </div>

      {/* Live dot + Thai word badge */}
      {state === "live" ? (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-node-live-bg px-2.5 py-0.5 text-[12px] font-semibold leading-[1.4] text-node-live-fg">
          <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
          สดตอนนี้
        </span>
      ) : null}

      {/* Stars earned badge (completed nodes keep history subtle in brand icon tone so Sunshine stays budgeted) */}
      {state === "done" && starsCount > 0 ? (
        <div className="inline-flex items-center gap-0.5" aria-hidden="true">
          {[1, 2, 3].map((starIdx) => (
            <Star
              key={starIdx}
              className={cn(
                "size-4",
                starIdx <= starsCount
                  ? "fill-icon-brand text-icon-brand"
                  : "text-field-border/45",
              )}
              strokeWidth={2}
            />
          ))}
        </div>
      ) : null}

      {/* Title pill over SVG connector */}
      <div className="max-w-[148px] rounded-[10px] bg-app/95 px-2 py-0.5 text-center">
        <span className="block font-sans text-[14px] font-semibold leading-[1.4] text-fg [text-wrap:balance]">
          {title}
        </span>
        {metaLabel ? (
          <span className="mt-0.5 block font-sans text-[12px] font-medium leading-[1.4] text-fg-subtle tabular-nums">
            {metaLabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}
