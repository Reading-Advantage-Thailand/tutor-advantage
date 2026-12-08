import type { LessonGameResult } from "../../../../lib/games/lessonGameResult";
import { PLAYABLE_LIVE_LESSON_GAME_IDS, getEnabledGamesByCategory, type LiveLessonGame } from "../../../../lib/liveLessonGames";

export type StudyTermStatus = "NEEDS_REVIEW" | "LEARNING" | "MASTERED";
export type StudyTermSource = "MISSED_IN_GAME" | "MISSED_IN_CLASS" | "LESSON_VOCAB" | "LESSON_SENTENCE";

export interface StudyMasteryItem {
  termKey: string;
  kind: "VOCAB" | "SENTENCE";
  term: string;
  meaning: string;
  example: string | null;
  audioUrl: string | null;
  status: StudyTermStatus;
  source: StudyTermSource;
  correctStreak: number;
  reviewCount: number;
}

export interface SoloGameStats {
  gameId: string;
  category: "vocabulary" | "sentence";
  bestScore: number;
  bestCorrect: number;
  bestTotal: number;
  bestDurationMs: number;
  lastScore: number;
  playCount: number;
  lastPlayedAt: string | null;
}

export interface AvailableStudyArticle {
  id: string;
  no: number;
  title: string;
  done: boolean;
  current: boolean;
  unlocked: boolean;
}

export interface StudyHubData {
  article: {
    id: string;
    no: number;
    title: string;
    bookTitle: string;
    cefr: string;
    passage: string | null;
    words: unknown[];
    sentences: unknown[];
  };
  classId: string | null;
  bookCycleId: string | null;
  weekStreak: number;
  availableArticles: AvailableStudyArticle[];
  mastery: {
    masteredCount: number;
    learningCount: number;
    needsReviewCount: number;
    totalTerms: number;
    items: StudyMasteryItem[];
  };
  arcade: {
    games: SoloGameStats[];
  };
}

export interface SoloRoundOutcome {
  game: LiveLessonGame;
  result: LessonGameResult;
  isNewPersonalBest: boolean;
  previousBestScore: number;
  bestScore: number;
  playCount: number;
}

const STATUS_PRIORITY: Record<StudyTermStatus, number> = {
  NEEDS_REVIEW: 0,
  LEARNING: 1,
  MASTERED: 2,
};

export function normalizeTermKey(term: string): string {
  return term.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 160);
}

export function recountMastery(items: StudyMasteryItem[]) {
  let masteredCount = 0;
  let learningCount = 0;
  let needsReviewCount = 0;
  for (const item of items) {
    if (item.status === "MASTERED") masteredCount++;
    else if (item.status === "NEEDS_REVIEW") needsReviewCount++;
    else learningCount++;
  }
  return {
    masteredCount,
    learningCount,
    needsReviewCount,
    totalTerms: items.length,
    items: [...items].sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]),
  };
}

/**
 * Returns the cards to review in Step 1: prioritizes NEEDS_REVIEW and LEARNING
 * terms (up to 8 per quick round). When everything is already MASTERED, returns
 * up to 6 terms so the student can still do a refresher pass anytime.
 */
export function buildReviewQueue(items: StudyMasteryItem[], maxCards = 8): StudyMasteryItem[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]);
  const unmastered = sorted.filter((item) => item.status !== "MASTERED");
  if (unmastered.length > 0) {
    return unmastered.slice(0, maxCards);
  }
  return sorted.slice(0, Math.min(6, maxCards));
}

/**
 * Decides which step of the 3-step Guided Loop should be highlighted as the
 * next recommended action.
 */
export function getRecommendedStep(data: StudyHubData): 1 | 2 | 3 {
  if (
    data.mastery.totalTerms > 0 &&
    (data.mastery.needsReviewCount > 0 || data.mastery.masteredCount === 0)
  ) {
    return 1;
  }
  const vocabGames = data.arcade.games.filter((g) => g.category === "vocabulary");
  const hasPlayedVocab = vocabGames.some((g) => g.playCount > 0);
  if (!hasPlayedVocab) {
    return 2;
  }
  return 3;
}

/**
 * Optimistically applies a Smart Review flashcard answer to StudyHubData.
 */
export function applyLocalReviewUpdate(
  data: StudyHubData,
  termKey: string,
  remembered: boolean,
): StudyHubData {
  const normalized = normalizeTermKey(termKey);
  const nextItems = data.mastery.items.map((item) => {
    if (normalizeTermKey(item.termKey) !== normalized) return item;
    return {
      ...item,
      status: (remembered ? "MASTERED" : "NEEDS_REVIEW") as StudyTermStatus,
      correctStreak: remembered ? item.correctStreak + 1 : 0,
      reviewCount: item.reviewCount + 1,
    };
  });
  return {
    ...data,
    mastery: recountMastery(nextItems),
  };
}

/**
 * Optimistically applies a Solo Arcade round completion to StudyHubData,
 * updating personal bests and feeding any missed terms into Step 1 Smart Review.
 */
export function applyLocalArcadeResult(
  data: StudyHubData,
  game: LiveLessonGame,
  result: LessonGameResult,
): { nextData: StudyHubData; outcome: SoloRoundOutcome } {
  const existing = data.arcade.games.find((g) => g.gameId === game.id);
  const previousBestScore = existing?.bestScore ?? 0;
  const playCount = (existing?.playCount ?? 0) + 1;
  const isNewPersonalBest =
    playCount === 1 ? result.score > 0 : result.score > previousBestScore;
  const bestScore = Math.max(result.score, previousBestScore);
  const beatsBest =
    !existing ||
    result.score > existing.bestScore ||
    (result.score === existing.bestScore && result.correct > existing.bestCorrect);

  const updatedStat: SoloGameStats = {
    gameId: game.id,
    category: game.category,
    bestScore,
    bestCorrect: beatsBest ? result.correct : (existing?.bestCorrect ?? result.correct),
    bestTotal: beatsBest ? result.total : (existing?.bestTotal ?? result.total),
    bestDurationMs: beatsBest ? result.durationMs : (existing?.bestDurationMs ?? result.durationMs),
    lastScore: result.score,
    playCount,
    lastPlayedAt: new Date().toISOString(),
  };

  const gameExists = data.arcade.games.some((g) => g.gameId === game.id);
  const nextGames = gameExists
    ? data.arcade.games.map((g) => (g.gameId === game.id ? updatedStat : g))
    : [...data.arcade.games, updatedStat];

  // Feed missed words from the round into Step 1 Smart Review
  const missedList = result.review?.missed ?? [];
  const nextItems = [...data.mastery.items];
  for (const missed of missedList) {
    const key = normalizeTermKey(missed.term);
    if (!key) continue;
    const idx = nextItems.findIndex((i) => normalizeTermKey(i.termKey) === key);
    if (idx >= 0) {
      nextItems[idx] = {
        ...nextItems[idx],
        status: "NEEDS_REVIEW",
        source: "MISSED_IN_GAME",
        correctStreak: 0,
      };
    } else if (PLAYABLE_LIVE_LESSON_GAME_IDS.has(game.id)) {
      nextItems.push({
        termKey: key,
        kind: game.category === "sentence" ? "SENTENCE" : "VOCAB",
        term: missed.term.trim(),
        meaning: missed.meaning?.trim() || "คำที่ตอบพลาดในเกม",
        example: null,
        audioUrl: null,
        status: "NEEDS_REVIEW",
        source: "MISSED_IN_GAME",
        correctStreak: 0,
        reviewCount: 0,
      });
    }
  }

  return {
    nextData: {
      ...data,
      mastery: recountMastery(nextItems),
      arcade: { games: nextGames },
    },
    outcome: {
      game,
      result,
      isNewPersonalBest,
      previousBestScore,
      bestScore,
      playCount,
    },
  };
}

/** Pairs catalog game definitions with the student's persisted solo stats. */
export function getStepGamesWithStats(
  category: "vocabulary" | "sentence",
  stats: SoloGameStats[],
): Array<{ game: LiveLessonGame; stats: SoloGameStats }> {
  const byId = new Map(stats.map((s) => [s.gameId, s]));
  return getEnabledGamesByCategory(category).map((game) => ({
    game,
    stats: byId.get(game.id) ?? {
      gameId: game.id,
      category: game.category,
      bestScore: 0,
      bestCorrect: 0,
      bestTotal: 0,
      bestDurationMs: 0,
      lastScore: 0,
      playCount: 0,
      lastPlayedAt: null,
    },
  }));
}
