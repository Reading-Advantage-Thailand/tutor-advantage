"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Check,
  Flame,
  LockKeyhole,
  Play,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { LiffErrorState } from "@/app/dashboard/_components/LiffErrorState";
import { useReadAloud, useSpeechSupported } from "@/app/student/read/[articleId]/_components/useReadAloud";
import { preloadGame } from "@/components/lesson/gameRegistry";
import {
  AppBar,
  Chip,
  EmptyState,
  ErrorState,
  FilterChip,
  HScroll,
  LevelChip,
  ProgressBar,
  Screen,
  Surface,
} from "@/components/mobile";
import { useLiff } from "@/components/providers/LiffProvider";
import { Button, buttonVariants } from "@/components/ui/button";
import { studentApi, StudentApiError } from "@/lib/api";
import { useCachedResource } from "@/lib/cachedResource";
import type { LessonArticle } from "@/lib/games/lessonContent";
import type { LessonGameResult } from "@/lib/games/lessonGameResult";
import { t } from "@/lib/i18n";
import type { LiveLessonGame } from "@/lib/liveLessonGames";
import { studyResourceKey } from "@/lib/resourceKeys";
import { cn } from "@/lib/utils";
import { SmartReviewDeck } from "./_components/SmartReviewDeck";
import { SoloGameOverlay } from "./_components/SoloGameOverlay";
import { StudySkeleton } from "./_components/StudySkeleton";
import {
  applyLocalArcadeResult,
  applyLocalReviewUpdate,
  buildReviewQueue,
  getRecommendedStep,
  getStepGamesWithStats,
  type SoloGameStats,
  type SoloRoundOutcome,
  type StudyHubData,
  type StudyMasteryItem,
} from "./_lib/studyModel";

interface StudyPageProps {
  params: Promise<{ id: string }>;
}

function StepNumber({ step, state }: { step: 1 | 2 | 3; state: "active" | "done" | "idle" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-[12px] font-heading text-base leading-none font-bold",
        state === "active"
          ? "bg-brand-solid text-on-brand"
          : state === "done"
            ? "bg-success-bg text-success-fg"
            : "bg-tile-neutral text-icon-neutral",
      )}
    >
      {state === "done" ? <Check className="size-5" strokeWidth={2.6} /> : step}
    </span>
  );
}

function SoloGameTile({
  game,
  stats,
  onSelect,
}: {
  game: LiveLessonGame;
  stats: SoloGameStats;
  onSelect: (game: LiveLessonGame) => void;
}) {
  const hasPlayed = stats.playCount > 0;
  return (
    <button
      type="button"
      onClick={() => onSelect(game)}
      onPointerEnter={() => void preloadGame(game.id)}
      className="group flex min-h-24 flex-col justify-between rounded-[18px] border-[1.5px] border-clay-rim bg-surface p-3.5 text-left shadow-[0_var(--ledge-sm)_0_var(--clay-ledge)] transition-[translate,box-shadow] duration-[var(--duration-press)] ease-[var(--ease-out)] active:translate-y-[2px] active:shadow-[0_1px_0_var(--clay-ledge)]"
    >
      <div className="flex items-start justify-between gap-2">
        <span lang="en" className="font-heading text-[15px] leading-[1.3] font-bold text-fg">
          {game.title}
        </span>
        <Play aria-hidden="true" className="size-4 shrink-0 text-brand-fg" />
      </div>
      <p className="mt-1 line-clamp-2 text-xs leading-[1.55] text-fg-muted">{game.description}</p>
      <div className="mt-2.5 flex items-center justify-between gap-1 border-t border-hairline pt-2 text-xs font-semibold tabular-nums">
        {hasPlayed ? (
          <>
            <span className="text-brand-fg">
              {t("study.bestScorePrefix")} {stats.bestScore}/10
            </span>
            <span className="text-fg-subtle">
              {stats.playCount} {t("study.playedCountSuffix")}
            </span>
          </>
        ) : (
          <span className="text-fg-muted">{t("study.unplayedLabel")}</span>
        )}
      </div>
    </button>
  );
}

export default function StudyPage({ params }: StudyPageProps) {
  const { id } = use(params);
  const { isReady, profile, error: liffError } = useLiff();
  const [selectedArticleId, setSelectedArticleId] = useState<string>(id || "current");
  const [reviewOpen, setReviewOpen] = useState<boolean>(false);
  const [activeGame, setActiveGame] = useState<LiveLessonGame | null>(null);
  const [roundOutcome, setRoundOutcome] = useState<SoloRoundOutcome | null>(null);
  const [roundKey, setRoundKey] = useState(0);

  const canSpeak = useSpeechSupported();
  const { speakWord } = useReadAloud([]);

  const resourceKey = profile ? studyResourceKey(profile.userId, selectedArticleId) : null;
  const { data, error, isLoading, isValidating, mutate, refetch } = useCachedResource<StudyHubData>(
    resourceKey,
    () => studentApi.getStudyHub(selectedArticleId) as Promise<StudyHubData>,
    { enabled: isReady, keepPreviousData: true },
  );

  const reviewQueue = useMemo(() => buildReviewQueue(data?.mastery.items ?? []), [data?.mastery.items]);

  if (!isReady || isLoading) return <StudySkeleton />;

  if (!profile) {
    return (
      <Screen>
        <AppBar title={t("study.appBarTitle")} back fallbackHref="/progress" />
        <div className="px-4 pt-3 pb-6">
          <LiffErrorState card />
        </div>
      </Screen>
    );
  }

  const isNoEnrollment = error instanceof StudentApiError && error.code === "NO_ACTIVE_ENROLLMENT";

  if (!data) {
    return (
      <Screen>
        <AppBar title={t("study.appBarTitle")} back fallbackHref="/progress" />
        <div className="px-4 pt-3 pb-6">
          {liffError ? (
            <LiffErrorState card />
          ) : isNoEnrollment ? (
            <EmptyState
              card
              icon={BookOpen}
              mascot="calm"
              title={t("study.noEnrollmentTitle")}
              description={t("study.noEnrollmentDesc")}
              action={
                <Link href="/classes" className={buttonVariants({ variant: "brand", size: "cta" })}>
                  {t("study.findClass")}
                </Link>
              }
            />
          ) : (
            <ErrorState
              card
              description={t("study.loadFailed")}
              onRetry={() => void refetch()}
              retrying={isValidating}
            />
          )}
        </div>
      </Screen>
    );
  }

  const { article, weekStreak, availableArticles, mastery, arcade } = data;
  const articleDataForArcade: LessonArticle = {
    words: (article.words as LessonArticle["words"]) ?? [],
    sentences: (article.sentences as LessonArticle["sentences"]) ?? [],
  };

  if (activeGame) {
    return (
      <SoloGameOverlay
        game={activeGame}
        articleData={articleDataForArcade}
        outcome={roundOutcome}
        roundKey={roundKey}
        onCompleteRound={(result: LessonGameResult) => {
          const { nextData, outcome } = applyLocalArcadeResult(data, activeGame, result);
          mutate(nextData);
          setRoundOutcome(outcome);
          void studentApi
            .saveSoloArcadeResult(article.id, {
              gameId: activeGame.id,
              category: activeGame.category,
              score: result.score,
              correct: result.correct,
              total: result.total,
              durationMs: result.durationMs,
              missed: result.review?.missed,
            })
            .catch(() => {
              // Keep optimistic local score so a flaky mobile network never discards a finished round
            });
        }}
        onPlayAgain={() => {
          setRoundOutcome(null);
          setRoundKey((k) => k + 1);
        }}
        onExit={() => {
          setActiveGame(null);
          setRoundOutcome(null);
        }}
      />
    );
  }

  const recommendedStep = getRecommendedStep(data);
  const vocabGames = getStepGamesWithStats("vocabulary", arcade.games);
  const sentenceGames = getStepGamesWithStats("sentence", arcade.games);
  const masteryPercent = mastery.totalTerms > 0 ? Math.round((mastery.masteredCount / mastery.totalTerms) * 100) : 0;
  const step1Done = mastery.totalTerms > 0 && mastery.needsReviewCount === 0 && mastery.masteredCount > 0;
  const step2Done = vocabGames.some((g) => g.stats.playCount > 0);
  const step3Done = sentenceGames.some((g) => g.stats.playCount > 0);

  const handleAnswerReviewCard = (item: StudyMasteryItem, remembered: boolean) => {
    const nextData = applyLocalReviewUpdate(data, item.termKey, remembered);
    mutate(nextData);
    void studentApi
      .saveStudyReview(article.id, [{ termKey: item.termKey, kind: item.kind, remembered }])
      .catch(() => {});
  };

  const handleSelectGame = (game: LiveLessonGame) => {
    void preloadGame(game.id);
    setRoundOutcome(null);
    setRoundKey((k) => k + 1);
    setActiveGame(game);
  };

  return (
    <Screen>
      <AppBar
        title={t("study.appBarTitle")}
        back
        fallbackHref="/progress"
        actions={<LevelChip cefr={article.cefr} size="sm" />}
      />

      <div className="flex flex-col gap-4 px-4 pt-2 pb-8">
        {availableArticles.length > 1 ? (
          <HScroll aria-label={t("study.switchLessonAria")}>
            {availableArticles.map((item) => (
              <FilterChip
                key={item.id}
                selected={item.id === article.id}
                icon={item.unlocked ? BookOpen : LockKeyhole}
                onClick={() => {
                  if (!item.unlocked) {
                    toast.info(t("study.lockedLessonTitle"), {
                      description: t("study.lockedLessonSub"),
                    });
                    return;
                  }
                  setReviewOpen(false);
                  setSelectedArticleId(item.id);
                }}
              >
                <span className="tabular-nums">
                  {t("study.lessonPrefix")} {item.no}
                </span>
                <span lang="en" className="max-w-36 truncate">
                  {item.title}
                </span>
              </FilterChip>
            ))}
          </HScroll>
        ) : null}

        {/* Mastery Summary Card (one sunshine reward group on the screen: weekStreak) */}
        <Surface className="flex flex-col gap-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-heading text-lg leading-[1.3] font-bold text-fg">
                <span className="tabular-nums">
                  {t("study.lessonPrefix")} {article.no}
                </span>{" "}
                · <span lang="en">{article.title}</span>
              </h2>
              <p className="mt-0.5 text-sm leading-[1.6] text-fg-muted">{article.bookTitle}</p>
            </div>
            {weekStreak > 0 ? (
              <Chip tone="sun" size="md" icon={Flame} iconFilled>
                <span className="tabular-nums">{weekStreak}</span> {t("study.weekStreakSuffix")}
              </Chip>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-fg-muted">{t("study.masteryProgressLabel")}</span>
              <span className="font-semibold text-fg tabular-nums">
                {mastery.masteredCount} / {mastery.totalTerms} {t("study.wordUnit")}
              </span>
            </div>
            <ProgressBar
              value={masteryPercent}
              tone="brand"
              size="md"
              aria-label={t("study.masteryProgressLabel")}
            />
          </div>

          <div className="flex items-center justify-between border-t border-hairline pt-2.5">
            <Link
              href={`/student/read/${encodeURIComponent(article.id)}`}
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-fg"
            >
              <BookOpen aria-hidden="true" className="size-4" />
              {t("study.readArticleCta")}
            </Link>
          </div>
        </Surface>

        {/* Step 1: Smart Review */}
        <Surface
          tone={recommendedStep === 1 && !reviewOpen ? "brand" : "default"}
          className="flex flex-col gap-3 p-4"
        >
          <div className="flex items-start gap-3">
            <StepNumber
              step={1}
              state={step1Done && !reviewOpen ? "done" : recommendedStep === 1 || reviewOpen ? "active" : "idle"}
            />
            <div className="min-w-0 flex-1">
              <h3 className="font-heading text-base leading-[1.35] font-bold text-fg">
                {step1Done ? t("study.step1ReadyTitle") : t("study.step1Title")}
              </h3>
              <p className="mt-0.5 text-sm leading-[1.6] text-fg-muted">
                {mastery.needsReviewCount > 0
                  ? `${t("study.step1NeedsReviewSub")} (${mastery.needsReviewCount} ${t("study.wordUnit")})`
                  : t("study.step1AllMasteredSub")}
              </p>
            </div>
          </div>

          {reviewOpen ? (
            <>
              <SmartReviewDeck
                queue={reviewQueue}
                canSpeak={canSpeak}
                onSpeak={(text, audioUrl) => speakWord(text, audioUrl ?? undefined)}
                onAnswerCard={handleAnswerReviewCard}
                onFinishDeck={() => setReviewOpen(false)}
                onRestartDeck={() => {}}
              />
              <Button variant="ghost" size="touch" onClick={() => setReviewOpen(false)} className="self-center">
                {t("study.closeReviewCta")}
              </Button>
            </>
          ) : (
            <Button
              variant={recommendedStep === 1 ? "brand" : "brandSoft"}
              size="cta"
              className="w-full"
              disabled={reviewQueue.length === 0}
              onClick={() => setReviewOpen(true)}
            >
              <Sparkles aria-hidden="true" />
              {step1Done ? t("study.reviewAgainCta") : t("study.startReviewCta")} (
              <span className="tabular-nums">{reviewQueue.length}</span>)
            </Button>
          )}
        </Surface>

        {/* Step 2: Vocabulary Arcade Games (4 games) */}
        <Surface
          tone={recommendedStep === 2 ? "brand" : "default"}
          className="flex flex-col gap-3 p-4"
        >
          <div className="flex items-start gap-3">
            <StepNumber
              step={2}
              state={step2Done && recommendedStep !== 2 ? "done" : recommendedStep === 2 ? "active" : "idle"}
            />
            <div className="min-w-0 flex-1">
              <h3 className="font-heading text-base leading-[1.35] font-bold text-fg">
                {t("study.step2Title")}
              </h3>
              <p className="mt-0.5 text-sm leading-[1.6] text-fg-muted">{t("study.step2Sub")}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {vocabGames.map(({ game, stats }) => (
              <SoloGameTile key={game.id} game={game} stats={stats} onSelect={handleSelectGame} />
            ))}
          </div>
        </Surface>

        {/* Step 3: Sentence Arcade Games (2 games) */}
        <Surface
          tone={recommendedStep === 3 ? "brand" : "default"}
          className="flex flex-col gap-3 p-4"
        >
          <div className="flex items-start gap-3">
            <StepNumber
              step={3}
              state={step3Done && recommendedStep !== 3 ? "done" : recommendedStep === 3 ? "active" : "idle"}
            />
            <div className="min-w-0 flex-1">
              <h3 className="font-heading text-base leading-[1.35] font-bold text-fg">
                {t("study.step3Title")}
              </h3>
              <p className="mt-0.5 text-sm leading-[1.6] text-fg-muted">{t("study.step3Sub")}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {sentenceGames.map(({ game, stats }) => (
              <SoloGameTile key={game.id} game={game} stats={stats} onSelect={handleSelectGame} />
            ))}
          </div>
        </Surface>
      </div>
    </Screen>
  );
}
