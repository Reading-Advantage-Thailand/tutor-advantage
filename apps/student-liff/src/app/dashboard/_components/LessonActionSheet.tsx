"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { BookOpen, Check, Clock, Lock, Mic, Music2, Radio, RotateCcw, Volume2 } from "lucide-react";
import type {
  AdventurePathNode,
  LearningHomeClassSummary,
  StorytimePart,
} from "@tutor-advantage/api-client";
import { StatusBadge } from "@tutor-advantage/ui/primitives/StatusBadge";
import { BottomSheet } from "@/components/mobile";
import { Button, buttonVariants } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { findPreviousLockedLabel } from "./adventurePathModel";

const STORYTIME_PART_META: Record<StorytimePart, { label: string; icon: typeof BookOpen; tileClass: string }> = {
  book: { label: t("dashboard.pathStorytimeBook"), icon: BookOpen, tileClass: "bg-tile-brand text-icon-brand" },
  decodable: { label: t("dashboard.pathStorytimeDecodable"), icon: Volume2, tileClass: "bg-tile-orange text-icon-orange" },
  song: { label: t("dashboard.pathStorytimeSong"), icon: Music2, tileClass: "bg-tile-purple text-icon-purple" },
};

export interface LessonActionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  node: AdventurePathNode | null;
  allNodes: AdventurePathNode[];
  primaryClass: LearningHomeClassSummary | null;
  cycleId: string | null;
  voiceEligible: boolean;
  onJumpToCurrent: () => void;
}

/**
 * 1-tap Lesson Action Sheet opened from any AdventurePathMap node.
 * Preserves Storytime's POST /api/storytime/enter single-use handoff form.
 */
export function LessonActionSheet({
  open,
  onOpenChange,
  node,
  allNodes,
  primaryClass,
  cycleId,
  voiceEligible,
  onJumpToCurrent,
}: LessonActionSheetProps) {
  const [openingPart, setOpeningPart] = useState<string | null>(null);
  const submittingRef = useRef(false);

  if (!node || !primaryClass) {
    return (
      <BottomSheet open={open} onOpenChange={onOpenChange} title={t("dashboard.pathTitle")}>
        <div className="py-4" />
      </BottomSheet>
    );
  }

  const isLocked = node.state === "locked";
  const isDone = node.state === "done";
  const isLiveNode =
    primaryClass.isLive &&
    ((primaryClass.liveArticleId && node.articleId === primaryClass.liveArticleId) ||
      (!primaryClass.liveArticleId && node.state === "current"));

  const statusBadge = isLocked ? (
    <StatusBadge tone="neutral" icon={Lock} label="รอปลดล็อก" />
  ) : isLiveNode ? (
    <StatusBadge tone="danger" label="ครูกำลังสอนอยู่" />
  ) : isDone ? (
    <StatusBadge tone="success" icon={Check} label="ผ่านแล้ว" />
  ) : (
    <StatusBadge tone="brand" label="บทปัจจุบัน" />
  );

  const unitLabel =
    node.kind === "storytime_week" && node.week
      ? `${t("dashboard.pathWeekPrefix")} ${node.week}`
      : node.kind === "storytime_review"
        ? "สัปดาห์ที่ 8 · ทบทวน"
        : `บทที่ ${node.order}`;

  const handleStorytimeSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (submittingRef.current) {
      event.preventDefault();
      return;
    }
    submittingRef.current = true;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    setOpeningPart(submitter?.value || "review");
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          submittingRef.current = false;
          setOpeningPart(null);
        }
        onOpenChange(nextOpen);
      }}
      title={node.title}
      description={unitLabel}
      footer={
        <Button
          variant="ghost"
          size="cta"
          className="w-full text-fg-muted"
          onClick={() => onOpenChange(false)}
        >
          {t("dashboard.pathActionClose")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 pt-1 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          {statusBadge}
          {typeof node.minutes === "number" && node.minutes > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-1 text-[13px] font-medium text-fg-muted tabular-nums">
              <Clock aria-hidden="true" className="size-3.5" />
              {node.minutes} {t("dashboard.pathEstimatedMinutes")}
            </span>
          ) : null}
          {node.taught ? (
            <StatusBadge tone="success" icon={Check} label={t("dashboard.pathStorytimeTaught")} />
          ) : null}
        </div>

        {isLocked ? (
          <div className="flex flex-col gap-3 rounded-[20px] border-[1.5px] border-clay-rim bg-surface-muted p-4">
            <p className="text-[15px] leading-[1.65] text-fg">
              {findPreviousLockedLabel(allNodes, node)}
            </p>
            <Button
              variant="brand"
              size="cta"
              className="w-full"
              onClick={() => {
                onOpenChange(false);
                onJumpToCurrent();
              }}
            >
              {t("dashboard.pathJumpCurrent")}
            </Button>
          </div>
        ) : node.kind === "storytime_week" && cycleId && node.week ? (
          <form method="post" action="/api/storytime/enter" onSubmit={handleStorytimeSubmit} className="flex flex-col gap-2.5">
            <input type="hidden" name="cycleId" value={cycleId} />
            <input type="hidden" name="week" value={node.week} />
            <input type="hidden" name="locale" value="th" />
            {(node.storytimeParts ?? [
              { part: "book" as const, completed: false },
              { part: "decodable" as const, completed: false },
              { part: "song" as const, completed: false },
            ]).map(({ part, completed }) => {
              const meta = STORYTIME_PART_META[part];
              const Icon = meta.icon;
              return (
                <button
                  key={part}
                  type="submit"
                  name="part"
                  value={part}
                  disabled={openingPart !== null}
                  className={cn(
                    "tap flex min-h-[56px] w-full items-center justify-between gap-3 rounded-[18px] border-[1.5px] border-clay-rim bg-surface px-4 py-3 text-left text-fg focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
                    openingPart === part && "opacity-70",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-[12px]", meta.tileClass)}>
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="font-heading text-[16px] font-semibold leading-[1.4]">
                      {openingPart === part ? "กำลังเปิด…" : meta.label}
                    </span>
                  </span>
                  {completed ? (
                    <StatusBadge tone="success" icon={Check} label="ทำแล้ว" size="sm" />
                  ) : null}
                </button>
              );
            })}
          </form>
        ) : node.kind === "storytime_review" && cycleId ? (
          <form method="post" action="/api/storytime/enter" onSubmit={handleStorytimeSubmit} className="flex flex-col gap-3">
            <input type="hidden" name="cycleId" value={cycleId} />
            <input type="hidden" name="week" value={8} />
            <input type="hidden" name="locale" value="th" />
            <Button type="submit" variant="brand" size="cta" className="w-full" disabled={openingPart !== null}>
              <RotateCcw aria-hidden="true" />
              {openingPart ? "กำลังเปิด…" : t("dashboard.pathStorytimeReview")}
            </Button>
          </form>
        ) : (
          <div className="flex flex-col gap-2.5">
            {isLiveNode ? (
              <Link
                href={`/lesson/${encodeURIComponent(primaryClass.classId)}`}
                onClick={() => onOpenChange(false)}
                className={cn(buttonVariants({ variant: "brand", size: "cta" }), "w-full")}
              >
                <Radio aria-hidden="true" />
                {t("dashboard.pathJoinLive")}
              </Link>
            ) : null}

            <Link
              href={node.href}
              onClick={() => onOpenChange(false)}
              className={cn(
                buttonVariants({ variant: isLiveNode ? "brandSoft" : "brand", size: "cta" }),
                "w-full",
              )}
            >
              <BookOpen aria-hidden="true" />
              {isDone ? t("dashboard.pathReviewLesson") : t("dashboard.pathOpenLesson")}
            </Link>

            {node.articleId && cycleId && voiceEligible ? (
              <Link
                href={`/voice-practice?cycleId=${encodeURIComponent(cycleId)}&articleId=${encodeURIComponent(node.articleId)}`}
                onClick={() => onOpenChange(false)}
                className={cn(buttonVariants({ variant: "outline", size: "cta" }), "w-full")}
              >
                <Mic aria-hidden="true" />
                {t("dashboard.pathVoicePractice")}
              </Link>
            ) : null}

            {!isLiveNode && primaryClass.isLive ? (
              <Link
                href={`/lesson/${encodeURIComponent(primaryClass.classId)}`}
                onClick={() => onOpenChange(false)}
                className={cn(buttonVariants({ variant: "brandSoft", size: "cta" }), "w-full")}
              >
                <Radio aria-hidden="true" />
                {t("dashboard.pathJoinLive")}
              </Link>
            ) : null}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
