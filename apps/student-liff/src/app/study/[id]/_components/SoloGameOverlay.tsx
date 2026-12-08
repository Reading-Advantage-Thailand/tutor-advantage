"use client";

import { ArrowLeft, Gamepad2, RotateCcw, Trophy } from "lucide-react";
import { isLessonArcadeGame } from "@tutor-advantage/lesson-arcade";
import { LazyArcadeRuntime } from "@/components/lesson/gameRegistry";
import { RoundReviewList } from "@/components/lesson/RoundReviewList";
import { RoundRecap } from "@/components/lesson/RoundRecap";
import { AppBar, Chip, Screen, StatStrip, Surface } from "@/components/mobile";
import { Button } from "@/components/ui/button";
import type { LessonArticle } from "@/lib/games/lessonContent";
import type { LessonGameResult } from "@/lib/games/lessonGameResult";
import { t } from "@/lib/i18n";
import type { LiveLessonGame } from "@/lib/liveLessonGames";
import type { SoloRoundOutcome } from "../_lib/studyModel";

export interface SoloGameOverlayProps {
  game: LiveLessonGame;
  articleData: LessonArticle;
  outcome: SoloRoundOutcome | null;
  roundKey: number;
  onCompleteRound: (result: LessonGameResult) => void;
  onPlayAgain: () => void;
  onExit: () => void;
}

export function SoloGameOverlay({
  game,
  articleData,
  outcome,
  roundKey,
  onCompleteRound,
  onPlayAgain,
  onExit,
}: SoloGameOverlayProps) {
  const showWizardResult = game.id === "wizard-vs-zombie" && outcome && outcome.result.total > 0;
  if (!outcome || showWizardResult) {
    return (
      <div className="fixed inset-0 z-[var(--z-sheet)] flex flex-col bg-app">
        <div className={`flex h-14 shrink-0 items-center justify-between border-b border-hairline bg-surface ${showWizardResult ? "gap-2 px-3" : "px-4"}`}>
          {showWizardResult ? (
            <div className="flex min-w-0 items-center gap-2">
              <Trophy aria-hidden="true" className="size-5 shrink-0 text-brand-fg" />
              <div className="text-sm leading-tight text-fg">
                <p>{outcome.isNewPersonalBest ? "สถิติใหม่" : t("study.bestScorePrefix")}</p>
                <strong className="tabular-nums">{outcome.bestScore}/10</strong>
              </div>
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              <Gamepad2 aria-hidden="true" className="size-5 shrink-0 text-brand-fg" />
              <span lang="en" className="truncate font-heading text-base font-bold text-fg">{game.title}</span>
            </div>
          )}
          <div className="flex shrink-0 items-center gap-1">
            {showWizardResult && <Button variant="brand" size="touch" onClick={onPlayAgain}>เล่นอีกครั้ง</Button>}
            <Button variant="outline" size="touch" onClick={onExit} aria-label={t("study.exitGameLabel")}>
              {showWizardResult ? "ออก" : <><ArrowLeft aria-hidden="true" />{t("study.exitGameLabel")}</>}
            </Button>
          </div>
        </div>
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <LazyArcadeRuntime
            key={`${game.id}-${roundKey}`}
            gameId={game.id}
            category={game.category}
            articleData={articleData}
            autoStart={!isLessonArcadeGame(game.id)}
            restartOnComplete={false}
            onComplete={onCompleteRound}
          />
        </div>
      </div>
    );
  }

  const { result, isNewPersonalBest, bestScore } = outcome;
  const missedCount = result.review?.missed?.length ?? 0;
  const lessonArcade = isLessonArcadeGame(game.id);
  const showAccuracy = !lessonArcade || game.category === "vocabulary";

  return (
    <Screen>
      <AppBar title={game.title} back onBack={onExit} fallbackHref="/progress" />
      <div className="flex flex-col gap-4 px-4 pt-3 pb-8">
        <Surface className="flex flex-col items-center gap-3 p-5 text-center">
          {isNewPersonalBest ? (
            <Chip tone="sun" size="md" icon={Trophy} iconFilled>
              {t("study.newPersonalBestBadge")}
            </Chip>
          ) : null}
          <h2 className="font-heading text-xl leading-[1.3] font-bold text-fg">
            {t("study.roundCompleteTitle")}
          </h2>
          <p className="text-sm leading-[1.6] text-fg-muted">{game.description}</p>

          <div className="w-full pt-1">
            <StatStrip
              aria-label={t("study.roundCompleteTitle")}
              numbers="tabular"
              items={[
                {
                  value: `${result.score}/10`,
                  label: lessonArcade ? "คะแนน Lesson" : t("study.roundScoreLabel"),
                },
                {
                  value: `${bestScore}/10`,
                  label: t("study.personalBestLabel"),
                },
                ...(showAccuracy ? [{
                  value: `${result.correct}/${result.total}`,
                  label: t("study.accuracyLabel"),
                }] : []),
              ]}
            />
          </div>
          <RoundRecap recap={result.recap} />
          {result.potionRush && (
            <p className="text-sm font-semibold text-fg tabular-nums">เสิร์ฟลูกค้า {result.potionRush.served} คน</p>
          )}
        </Surface>

        {result.review && missedCount > 0 ? (
          <Surface className="flex flex-col gap-3 p-4">
            <p className="font-heading text-base leading-[1.35] font-bold text-fg">
              {t("study.missedWordsHeading")}
            </p>
            <RoundReviewList review={result.review} />
          </Surface>
        ) : null}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Button variant="brand" size="cta-lg" onClick={onPlayAgain} className="w-full">
            <RotateCcw aria-hidden="true" />
            {t("study.playAgainCta")}
          </Button>
          <Button variant="outline" size="cta-lg" onClick={onExit} className="w-full">
            <ArrowLeft aria-hidden="true" />
            {t("study.backToLoopCta")}
          </Button>
        </div>
      </div>
    </Screen>
  );
}
