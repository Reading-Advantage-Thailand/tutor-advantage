"use client";

import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { PathNode, type PathNodeData } from "./PathNode";

export type BiomeTint = "meadow" | "grove" | "trail" | "oak" | "jade";

export interface AdventurePathUnit {
  id: string;
  title: string;
  subtitle?: string;
  biomeTint?: BiomeTint;
  nodes: PathNodeData[];
}

export interface AdventurePathMapProps {
  units: AdventurePathUnit[];
  activeNodeId?: string;
  onNodeSelect: (node: PathNodeData) => void;
  /** Optional single Reedy anchor placed beside the active node. */
  mascotSlot?: ReactNode;
  className?: string;
}

const UNIT_HEADER_TONE: Record<BiomeTint, string> = {
  jade: "bg-brand-soft border-brand-soft-border text-brand-soft-fg",
  meadow: "bg-success-bg border-success-border text-success-fg",
  grove: "bg-tile-teal border-brand-soft-border text-icon-teal",
  trail: "bg-tile-orange border-clay-rim text-icon-orange",
  oak: "bg-tile-neutral border-clay-rim text-icon-neutral",
};

// Gentle alternating sine offsets (kept narrow so nodes & labels fit cleanly at 320px).
const WAVE_OFFSETS = [0, 48, 0, -48] as const;

/**
 * Winding vertical Duolingo-inspired Adventure Learning Path using pure CSS + crisp inline SVG
 * bezier centerlines (zero canvas, zero blur, 60fps in LINE WebView).
 * Semantic `<ol>` preserves top-to-bottom keyboard tab order.
 */
export function AdventurePathMap({
  units,
  activeNodeId,
  onNodeSelect,
  mascotSlot,
  className,
}: AdventurePathMapProps) {
  return (
    <div className={cn("flex w-full flex-col gap-6", className)}>
      {units.map((unit) => {
        const headerTone = UNIT_HEADER_TONE[unit.biomeTint ?? "jade"];
        const resolvedActiveId =
          activeNodeId ?? unit.nodes.find((n) => n.state === "current" || n.state === "live")?.id;

        return (
          <section key={unit.id} aria-label={unit.title} className="flex flex-col gap-4">
            <header
              className={cn(
                "rounded-[var(--radius-card)] border-[1.5px] px-4 py-3",
                headerTone,
              )}
            >
              <h2 className="font-heading text-[18px] font-bold leading-[1.35]">
                {unit.title}
              </h2>
              {unit.subtitle ? (
                <p className="mt-0.5 font-sans text-[14px] leading-[1.55] opacity-90">
                  {unit.subtitle}
                </p>
              ) : null}
            </header>

            <ol className="relative flex flex-col items-center py-2">
              {unit.nodes.map((node, index) => {
                const offset = WAVE_OFFSETS[index % WAVE_OFFSETS.length];
                const nextNode = unit.nodes[index + 1];
                const nextOffset = nextNode
                  ? WAVE_OFFSETS[(index + 1) % WAVE_OFFSETS.length]
                  : 0;
                const segmentDone = node.state === "done";
                const attachMascot = mascotSlot && node.id === resolvedActiveId;

                return (
                  <li key={node.id} className="relative flex w-full flex-col items-center">
                    <PathNode
                      {...node}
                      offsetPx={offset}
                      onPress={onNodeSelect}
                      mascotSlot={attachMascot ? mascotSlot : undefined}
                    />
                    {nextNode ? (
                      <svg
                        viewBox="-90 0 180 48"
                        className="-my-1 h-12 w-[180px] shrink-0 overflow-visible"
                        aria-hidden="true"
                      >
                        <path
                          d={`M ${offset} 0 C ${offset} 26, ${nextOffset} 22, ${nextOffset} 48`}
                          fill="none"
                          stroke={segmentDone ? "var(--path-done)" : "var(--path-stroke)"}
                          strokeWidth="4"
                          strokeLinecap="round"
                          strokeDasharray={segmentDone ? undefined : "8 10"}
                        />
                      </svg>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
