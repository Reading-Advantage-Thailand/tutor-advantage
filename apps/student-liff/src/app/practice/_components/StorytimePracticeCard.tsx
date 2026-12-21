"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  BookOpen,
  Check,
  ChevronRight,
  Globe2,
  Music2,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { StarProgressBar, StatusBadge, SurfaceCard } from "@tutor-advantage/ui";
import { IconTile, type IconTileTone } from "@/components/mobile";
import { cn } from "@/lib/utils";
import {
  STORYTIME_PARTS,
  STORYTIME_PART_LABELS,
  type StorytimeAction,
  type StorytimePart,
  type StorytimePracticeModel,
} from "../_lib/practiceModel";

export interface StorytimePracticeCardProps {
  storytime: StorytimePracticeModel;
  userId: string;
  onRefresh?: () => Promise<unknown>;
}

const PART_ICONS: Record<StorytimePart, typeof BookOpen> = {
  book: BookOpen,
  decodable: Volume2,
  song: Music2,
};

const PART_TONES: Record<StorytimePart, IconTileTone> = {
  book: "brand",
  decodable: "orange",
  song: "purple",
};

const PART_SUBTITLES: Record<StorytimePart, string> = {
  book: "อ่านและฟังนิทานประกอบภาพ",
  decodable: "ออกเสียงและผสมคำทีละขั้น",
  song: "ร้องเพลงทบทวนคำศัพท์ประจำสัปดาห์",
};

function initialLocale(storageKey: string): "th" | "en" {
  try {
    return localStorage.getItem(storageKey) === "en" ? "en" : "th";
  } catch {
    return "th";
  }
}

/**
 * Storytime home practice card launching directly via POST `/api/storytime/enter`
 * (mirroring `classes/[id]/_components/StorytimeActivities.tsx`).
 *
 * Uses jade (`brand`) and semantic tile tones only (no sunshine yellow here).
 */
export function StorytimePracticeCard({
  storytime,
  userId,
  onRefresh,
}: StorytimePracticeCardProps) {
  const languageKey = `storytime:locale:${userId}`;
  const [locale, setLocale] = useState<"th" | "en">(() => initialLocale(languageKey));
  const [opening, setOpening] = useState<StorytimeAction | null>(null);
  const submitting = useRef(false);
  const headingId = useId();

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      submitting.current = false;
      setOpening(null);
      if (event.persisted) {
        void onRefresh?.();
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, [onRefresh]);

  const week = storytime.activeWeek;
  if (!week) return null;

  const isReviewWeek = week.kind === "review";

  function changeLocale(value: string) {
    const next: "th" | "en" = value === "en" ? "en" : "th";
    setLocale(next);
    try {
      localStorage.setItem(languageKey, next);
    } catch {
      // Storage may be restricted in some WebViews.
    }
  }

  function handleLaunch(fallbackAction: StorytimeAction, event: FormEvent<HTMLFormElement>) {
    if (submitting.current) {
      event.preventDefault();
      return;
    }
    submitting.current = true;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    setOpening((submitter?.value || fallbackAction) as StorytimeAction);
  }

  return (
    <SurfaceCard as="section" padding="none" aria-labelledby={headingId} className="overflow-hidden">
      <div className="px-5 pt-4 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusBadge tone="brand" label={`สัปดาห์ที่ ${week.week}`} dot size="sm" />
          <label className="relative flex min-h-11 min-w-16 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 font-sans text-[14px] font-medium text-fg-muted hover:bg-surface-muted focus-within:outline-3 focus-within:outline-focus-ring">
            <Globe2 className="size-4 shrink-0" aria-hidden="true" />
            <span aria-hidden="true">{locale === "en" ? "English" : "ไทย"}</span>
            <select
              aria-label="ภาษาใน Storytime"
              name="localePreference"
              value={locale}
              onChange={(event) => changeLocale(event.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer touch-manipulation bg-surface text-base text-fg opacity-0"
            >
              <option value="th">ไทย</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>

        <h2
          id={headingId}
          className="mt-1.5 font-heading text-[20px] leading-[1.35] font-bold text-fg text-balance"
        >
          ฝึกนิทานที่บ้าน ·{" "}
          <span lang={isReviewWeek ? "th" : "en"}>
            {isReviewWeek ? "สัปดาห์ทบทวน" : week.title}
          </span>
        </h2>
        <p className="mt-1 font-sans text-[14px] leading-[1.6] text-fg-muted">
          {storytime.className}
        </p>

        {/* Active week launch tiles (book / decodable / song or review) */}
        <form
          method="post"
          action="/api/storytime/enter"
          onSubmit={(event) => handleLaunch(storytime.primaryAction, event)}
          className="mt-4 flex flex-col gap-2"
        >
          <input type="hidden" name="cycleId" value={storytime.cycleId} />
          <input type="hidden" name="week" value={week.week} />
          <input type="hidden" name="locale" value={locale} />

          {!isReviewWeek ? (
            STORYTIME_PARTS.map((part) => {
              const Icon = PART_ICONS[part];
              const isDone = week.completedParts.includes(part);
              const isPrimary = storytime.primaryAction === part;
              return (
                <button
                  key={part}
                  type="submit"
                  name="part"
                  value={part}
                  aria-disabled={opening !== null}
                  className={cn(
                    "flex min-h-[60px] w-full touch-manipulation items-center gap-3 rounded-[var(--radius-ctl-sm)] border-[1.5px] px-3 py-2.5 text-left transition-colors duration-[var(--duration-fast)] focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-[-3px]",
                    isPrimary
                      ? "border-brand-soft-border bg-brand-soft/60 hover:bg-brand-soft"
                      : "border-clay-rim bg-surface hover:bg-surface-muted",
                    opening !== null && "opacity-75",
                  )}
                >
                  <IconTile icon={Icon} tone={PART_TONES[part]} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-sans text-[15px] leading-[1.45] font-semibold text-fg">
                      {opening === part ? "กำลังเปิด…" : STORYTIME_PART_LABELS[part]}
                    </span>
                    <span className="block font-sans text-[12px] leading-[1.5] text-fg-muted">
                      {PART_SUBTITLES[part]}
                    </span>
                  </span>
                  {isDone ? (
                    <StatusBadge tone="success" label="ทำแล้ว" icon={Check} size="sm" />
                  ) : null}
                  <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                </button>
              );
            })
          ) : (
            <button
              type="submit"
              value="review"
              aria-disabled={opening !== null}
              className="flex min-h-[60px] w-full touch-manipulation items-center gap-3 rounded-[var(--radius-ctl-sm)] border-[1.5px] border-brand-soft-border bg-brand-soft/60 px-3 py-2.5 text-left transition-colors duration-[var(--duration-fast)] hover:bg-brand-soft focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-[-3px]"
            >
              <IconTile icon={RotateCcw} tone="teal" size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block font-sans text-[15px] leading-[1.45] font-semibold text-fg">
                  {opening === "review" ? "กำลังเปิด…" : "ทบทวน"}
                </span>
                <span className="block font-sans text-[12px] leading-[1.5] text-fg-muted">
                  ทบทวนนิทานและคำศัพท์สัปดาห์ 1–7
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
            </button>
          )}
        </form>

        {/* Dedicated Review Week launch tile when currently on a teach week */}
        {!isReviewWeek && storytime.hasReviewWeek ? (
          <form
            method="post"
            action="/api/storytime/enter"
            onSubmit={(event) => handleLaunch("review", event)}
            className="mt-2"
          >
            <input type="hidden" name="cycleId" value={storytime.cycleId} />
            <input type="hidden" name="week" value={storytime.reviewWeekNumber} />
            <input type="hidden" name="locale" value={locale} />
            <button
              type="submit"
              value="review"
              aria-disabled={opening !== null}
              className={cn(
                "flex min-h-[60px] w-full touch-manipulation items-center gap-3 rounded-[var(--radius-ctl-sm)] border-[1.5px] border-clay-rim bg-surface px-3 py-2.5 text-left transition-colors duration-[var(--duration-fast)] hover:bg-surface-muted focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-[-3px]",
                opening !== null && "opacity-75",
              )}
            >
              <IconTile icon={RotateCcw} tone="teal" size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block font-sans text-[15px] leading-[1.45] font-semibold text-fg">
                  {opening === "review" ? "กำลังเปิด…" : "ทบทวน"}
                </span>
                <span className="block font-sans text-[12px] leading-[1.5] text-fg-muted">
                  ทบทวนเรื่องที่ผ่านมา (สัปดาห์ที่ {storytime.reviewWeekNumber})
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
            </button>
          </form>
        ) : null}

        <span role="status" className="sr-only">
          {opening ? "กำลังเปิดกิจกรรม Storytime…" : ""}
        </span>
      </div>

      <div className="flex flex-col gap-2.5 border-t border-hairline bg-surface-muted px-5 py-3.5">
        {storytime.totalActivities > 0 ? (
          <StarProgressBar
            value={storytime.completedActivities}
            max={storytime.totalActivities}
            tone="brand"
            size="sm"
            showText
            label="กิจกรรมทั้งเล่มที่ทำแล้ว"
          />
        ) : null}
        <Link
          href={storytime.allWeeksHref}
          className="inline-flex min-h-11 items-center justify-between gap-2 rounded-xl px-1 font-sans text-[14px] font-semibold text-brand-fg hover:underline focus-visible:outline-3 focus-visible:outline-focus-ring"
        >
          <span>เลือกสัปดาห์ทั้งหมด</span>
          <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </SurfaceCard>
  );
}
