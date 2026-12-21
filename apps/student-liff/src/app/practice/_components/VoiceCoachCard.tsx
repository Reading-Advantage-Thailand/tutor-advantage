import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock3, Lock, Mic } from "lucide-react";
import {
  Button,
  ReedyMascot,
  StarProgressBar,
  StatusBadge,
  SurfaceCard,
  type StatusTone,
} from "@tutor-advantage/ui";
import type { VoiceCoachModel, VoiceCoachStatus } from "../_lib/practiceModel";

export interface VoiceCoachCardProps {
  voice: VoiceCoachModel;
}

const STATUS_META: Record<
  VoiceCoachStatus,
  { tone: StatusTone; label: string; icon: typeof Mic }
> = {
  "active-session": { tone: "brand", label: "กำลังฝึกอยู่", icon: Mic },
  ready: { tone: "success", label: "พร้อมฝึก", icon: CheckCircle2 },
  "ready-no-article": { tone: "success", label: "พร้อมฝึก", icon: CheckCircle2 },
  "quota-empty": { tone: "neutral", label: "ใช้ครบแล้ว", icon: Clock3 },
  locked: { tone: "neutral", label: "รอปลดล็อก", icon: Lock },
};

/**
 * Reedy AI Voice Coach launcher card.
 *
 * Houses the ONLY `ReedyMascot` rendered on `/practice`.
 * Uses jade (`brand`) for progress bar so the page keeps at most 1 sunshine
 * reward group (inside `WeeklyGoalCard`).
 */
export function VoiceCoachCard({ voice }: VoiceCoachCardProps) {
  const statusInfo = STATUS_META[voice.status];
  const isLaunchable = Boolean(voice.href);
  const mascotMood = isLaunchable ? "happy" : "calm";
  const ctaLabel =
    voice.status === "active-session" ? "กลับไปคุยต่อกับรีดี้" : "ฝึกพูดกับรีดี้เลย";

  return (
    <SurfaceCard as="section" padding="md" aria-labelledby="practice-voice-title">
      <div className="flex items-start gap-3 sm:gap-4">
        <ReedyMascot
          mood={mascotMood}
          size="md"
          narrowSize="sm"
          narrowBelow={360}
          decorative
          className="mt-0.5"
        />

        <div className="min-w-0 flex-1">
          <StatusBadge
            tone={statusInfo.tone}
            label={statusInfo.label}
            icon={statusInfo.icon}
            size="sm"
          />
          <h2
            id="practice-voice-title"
            className="mt-2 font-heading text-[20px] leading-[1.35] font-bold text-fg text-balance"
          >
            ฝึกพูดกับรีดี้
          </h2>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="font-sans text-[13px] font-medium text-fg-muted">
              เวลาฝึกพูดคงเหลือ
            </span>
            <span className="font-sans text-[16px] leading-[1.4] font-bold text-brand-fg tabular-nums">
              {voice.remainingLabel}
            </span>
          </div>
        </div>
      </div>

      {voice.totalSeconds > 0 ? (
        <div className="mt-4">
          <StarProgressBar
            value={voice.remainingSeconds}
            max={voice.totalSeconds}
            tone="brand"
            size="sm"
            label={`เวลาฝึกพูดคงเหลือ ${voice.remainingLabel}`}
          />
          <div className="mt-1.5 flex items-center justify-between gap-2 font-sans text-[12px] text-fg-subtle tabular-nums">
            <span>ปลดล็อกแล้ว {Math.floor(voice.unlockedSeconds / 60)} นาที</span>
            <span>ฝึกแล้ว {voice.completedSessionsCount} ครั้ง</span>
          </div>
        </div>
      ) : null}

      <p className="mt-3.5 font-sans text-[14px] leading-[1.6] text-fg-muted text-balance">
        {voice.note}
      </p>

      <div className="mt-4">
        {voice.href ? (
          <Button asChild variant="primary" size="md" fullWidth>
            <Link href={voice.href}>
              <Mic className="size-5 shrink-0" aria-hidden="true" />
              <span>{ctaLabel}</span>
            </Link>
          </Button>
        ) : (
          <Button asChild variant="outline" size="md" fullWidth>
            <Link href="/dashboard">
              <span>ไปดูบทเรียนในหน้าเรียน</span>
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>
    </SurfaceCard>
  );
}
