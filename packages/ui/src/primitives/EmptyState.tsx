"use client";

import type { ReactNode } from "react";
import { Inbox, type LucideIcon } from "lucide-react";
import { cn } from "../lib/cn";
import { useThemeVolume } from "../lib/volume";
import { ReedyMascot } from "../edtech/ReedyMascot";
import { SurfaceCard } from "./SurfaceCard";

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  mood?: "calm" | "sleepy";
  icon?: LucideIcon;
  className?: string;
}

/**
 * Plain `SurfaceCard` empty state (NO dashed borders).
 * Automatically hides Reedy on `admin` volume (uses a 40px neutral IconTile instead).
 */
export function EmptyState({
  title,
  description,
  action,
  mood = "calm",
  icon: Icon = Inbox,
  className,
}: EmptyStateProps) {
  const volume = useThemeVolume();
  const showReedy = volume === "student" || volume === "storytime" || volume === "tutor";

  return (
    <SurfaceCard
      tone="default"
      padding="lg"
      className={cn("flex flex-col items-center gap-3 text-center", className)}
    >
      {showReedy ? (
        <ReedyMascot
          mood={mood}
          size={volume === "tutor" ? "smd" : "md"}
          decorative
        />
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex size-10 items-center justify-center rounded-[var(--radius-tile)] bg-tile-neutral text-icon-neutral"
        >
          <Icon className="size-5" strokeWidth={2} />
        </span>
      )}

      <div className="max-w-[340px] space-y-1">
        <h3 className="font-heading text-[18px] font-bold leading-[1.4] text-fg [text-wrap:balance]">
          {title}
        </h3>
        <p className="font-sans text-[14px] leading-[1.6] text-fg-muted [text-wrap:balance]">
          {description}
        </p>
      </div>

      {action ? <div className="mt-1">{action}</div> : null}
    </SurfaceCard>
  );
}
