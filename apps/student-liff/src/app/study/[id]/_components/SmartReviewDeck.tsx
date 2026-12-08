"use client";

import { useState } from "react";
import { Check, Eye, EyeOff, RotateCcw, Sparkles, Volume2 } from "lucide-react";
import { Chip, Notice, ProgressBar } from "@/components/mobile";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { StudyMasteryItem, StudyTermSource } from "../_lib/studyModel";

function sourceLabel(source: StudyTermSource): { text: string; tone: "danger" | "warning" | "brand" | "info" } {
  switch (source) {
    case "MISSED_IN_GAME":
      return { text: t("study.sourceMissedGame"), tone: "danger" };
    case "MISSED_IN_CLASS":
      return { text: t("study.sourceMissedClass"), tone: "warning" };
    case "LESSON_SENTENCE":
      return { text: t("study.sourceLessonSentence"), tone: "info" };
    default:
      return { text: t("study.sourceLessonVocab"), tone: "brand" };
  }
}

export interface SmartReviewDeckProps {
  queue: StudyMasteryItem[];
  canSpeak: boolean;
  onSpeak: (text: string, audioUrl?: string | null) => void;
  onAnswerCard: (item: StudyMasteryItem, remembered: boolean) => void;
  onFinishDeck: () => void;
  onRestartDeck: () => void;
}

export function SmartReviewDeck({
  queue,
  canSpeak,
  onSpeak,
  onAnswerCard,
  onFinishDeck,
  onRestartDeck,
}: SmartReviewDeckProps) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [rememberedInSession, setRememberedInSession] = useState(0);

  if (queue.length === 0) return null;

  const isDone = index >= queue.length;
  if (isDone) {
    return (
      <div className="flex flex-col gap-3 pt-1">
        <Notice
          tone="success"
          icon={Sparkles}
          title={t("study.reviewCompleteTitle")}
          description={`${t("study.reviewCompleteSub")} (${rememberedInSession}/${queue.length})`}
        />
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            variant="outline"
            size="touch"
            onClick={() => {
              setIndex(0);
              setRevealed(false);
              setRememberedInSession(0);
              onRestartDeck();
            }}
          >
            <RotateCcw aria-hidden="true" />
            {t("study.reviewAgainCta")}
          </Button>
          <Button variant="brand" size="touch" onClick={onFinishDeck}>
            <Check aria-hidden="true" />
            {t("common.done")}
          </Button>
        </div>
      </div>
    );
  }

  const current = queue[index];
  const badge = sourceLabel(current.source);
  const progressPercent = Math.round((index / queue.length) * 100);

  const handleGrade = (remembered: boolean) => {
    if (remembered) {
      setRememberedInSession((c) => c + 1);
    }
    onAnswerCard(current, remembered);
    setRevealed(false);
    setIndex((i) => i + 1);
  };

  return (
    <div className="flex flex-col gap-3 pt-1">
      <div className="flex items-center justify-between gap-2">
        <Chip tone={badge.tone} size="sm" dot>
          {badge.text}
        </Chip>
        <span className="text-sm font-semibold text-fg-muted tabular-nums">
          {index + 1} / {queue.length}
        </span>
      </div>

      <ProgressBar value={progressPercent} tone="brand" size="sm" aria-label={t("study.masteryProgressLabel")} />

      <div className="rounded-[20px] border-[1.5px] border-clay-rim bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <p
            lang="en"
            className={cn(
              "min-w-0 flex-1 font-semibold text-fg",
              current.kind === "SENTENCE" ? "text-base leading-[1.55]" : "text-xl leading-[1.35]",
            )}
          >
            {current.term}
          </p>
          {canSpeak ? (
            <Button
              type="button"
              variant="brandSoft"
              size="touch"
              aria-label={`${t("study.listenWord")} ${current.term}`}
              onClick={() => onSpeak(current.term, current.audioUrl)}
              className="shrink-0"
            >
              <Volume2 aria-hidden="true" />
              {t("articleReader.listen")}
            </Button>
          ) : null}
        </div>

        <div className="mt-3 border-t border-hairline pt-3">
          {revealed ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-base leading-[1.6] font-semibold text-brand-fg">{current.meaning}</p>
              {current.example ? (
                <p lang="en" className="text-sm leading-[1.55] text-fg-muted">
                  “{current.example}”
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => setRevealed(false)}
                className="mt-1 inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-fg-muted"
              >
                <EyeOff aria-hidden="true" className="size-4" />
                {t("study.hideMeaning")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-surface-muted px-3 py-2.5 text-sm font-semibold text-fg transition-colors active:bg-press"
            >
              <Eye aria-hidden="true" className="size-4 text-brand-fg" />
              {t("study.showMeaning")}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <Button variant="outline" size="cta" className="min-w-0 px-3" onClick={() => handleGrade(false)}>
          <RotateCcw aria-hidden="true" />
          {t("study.reviewLaterBtn")}
        </Button>
        <Button variant="brand" size="cta" className="min-w-0 px-3" onClick={() => handleGrade(true)}>
          <Check aria-hidden="true" />
          {t("study.rememberedBtn")}
        </Button>
      </div>
    </div>
  );
}
