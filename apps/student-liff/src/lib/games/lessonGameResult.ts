import type { ArcadeRecap } from "@tutor-advantage/lesson-arcade";

/** Why the round ended and the words to read again. Shown to the student; never sent to the server. */
export type RoundReview = {
  heading: string;
  missed: { term: string; meaning: string }[];
};

export type PotionRushResultStats = {
  served: number;
  serviceMs: number | null;
};

/** What a game hands to the lesson runtime. Games report counts; the rule below sets the points. */
export type ArcadeResult = {
  score?: number;
  xp?: number;
  accuracy?: number;
  correctAnswers?: number;
  totalAttempts?: number;
  correctWords?: number;
  total?: number;
  durationMs?: number;
  review?: RoundReview;
  recap?: ArcadeRecap;
  potionRush?: PotionRushResultStats;
  /** Keep the game on screen this long for its own finish. The result is already safe meanwhile. */
  outroMs?: number;
};

export type LessonGameResult = {
  score: number;
  correct: number;
  total: number;
  durationMs: number;
  review?: RoundReview;
  recap?: ArcadeRecap;
  potionRush?: PotionRushResultStats;
};

const MAX_GAME_POINTS = 10;
// LessonSessionService bounds correct and total to this.
const MAX_RESULT_COUNT = 100;

/**
 * Dragon Flight now deals ten gates, so each correct gate is one point.
 * Continue to interpret older, shorter Dragon rounds proportionally.
 * Other games earn one point per correct answer, up to ten.
 */
export function toLessonGameResult(result: ArcadeResult, elapsedMs: number, gameId?: string): LessonGameResult {
  const total = Math.min(Math.max(result.totalAttempts ?? result.total ?? 1, 1), MAX_RESULT_COUNT);
  const accuracyCount = typeof result.accuracy === "number" ? result.accuracy * total : 0;
  const reported = result.correctAnswers ?? result.correctWords ?? accuracyCount;
  const correct = Math.min(Math.max(Math.round(reported), 0), total);

  return {
    score: gameId === "dragon-flight"
      ? Math.round((correct / total) * MAX_GAME_POINTS)
      : Math.min(correct, MAX_GAME_POINTS),
    correct,
    total: Math.round(total),
    durationMs: Math.max(0, Math.round(result.durationMs ?? elapsedMs)),
    ...(result.review ? { review: result.review } : {}),
    ...(result.recap?.length ? { recap: result.recap } : {}),
    ...(result.potionRush ? { potionRush: result.potionRush } : {}),
  };
}
