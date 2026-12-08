import { describe, expect, it } from "vitest";
import { toLessonGameResult } from "../../../../lib/games/lessonGameResult";
import {
  applyLocalArcadeResult,
  applyLocalReviewUpdate,
  buildReviewQueue,
  getRecommendedStep,
  getStepGamesWithStats,
  type StudyHubData,
} from "./studyModel";

function createSampleStudyHub(): StudyHubData {
  return {
    article: {
      id: "art-1",
      no: 4,
      title: "The Jungle Rescue",
      bookTitle: "Origins 2",
      cefr: "A1",
      passage: "The rescue team walked deep into the green forest.",
      words: [],
      sentences: [],
    },
    classId: "class-1",
    bookCycleId: "cycle-1",
    weekStreak: 3,
    availableArticles: [
      { id: "art-1", no: 4, title: "The Jungle Rescue", done: true, current: false, unlocked: true },
    ],
    mastery: {
      masteredCount: 1,
      learningCount: 1,
      needsReviewCount: 1,
      totalTerms: 3,
      items: [
        {
          termKey: "rescue",
          kind: "VOCAB",
          term: "rescue",
          meaning: "ช่วยเหลือ",
          example: "Rescue the cat.",
          audioUrl: null,
          status: "NEEDS_REVIEW",
          source: "MISSED_IN_CLASS",
          correctStreak: 0,
          reviewCount: 0,
        },
        {
          termKey: "forest",
          kind: "VOCAB",
          term: "forest",
          meaning: "ป่าไม้",
          example: "Walk in the forest.",
          audioUrl: null,
          status: "LEARNING",
          source: "LESSON_VOCAB",
          correctStreak: 0,
          reviewCount: 0,
        },
        {
          termKey: "team",
          kind: "VOCAB",
          term: "team",
          meaning: "ทีม",
          example: null,
          audioUrl: null,
          status: "MASTERED",
          source: "LESSON_VOCAB",
          correctStreak: 2,
          reviewCount: 2,
        },
      ],
    },
    arcade: {
      games: [
        {
          gameId: "dragon-flight",
          category: "vocabulary",
          bestScore: 8,
          bestCorrect: 8,
          bestTotal: 10,
          bestDurationMs: 42000,
          lastScore: 8,
          playCount: 2,
          lastPlayedAt: "2026-11-23T06:00:00.000Z",
        },
      ],
    },
  };
}

describe("studyModel", () => {
  it("prioritizes unmastered items in buildReviewQueue and falls back to full refresher when all are mastered", () => {
    const sample = createSampleStudyHub();
    const queue = buildReviewQueue(sample.mastery.items);
    expect(queue.map((i) => i.termKey)).toEqual(["rescue", "forest"]);

    const allMastered = sample.mastery.items.map((item) => ({ ...item, status: "MASTERED" as const }));
    expect(buildReviewQueue(allMastered)).toHaveLength(3);
  });

  it("recommends Step 1 when terms need review, Step 2 when vocab games are unplayed, and Step 3 after vocab games", () => {
    const sample = createSampleStudyHub();
    expect(getRecommendedStep(sample)).toBe(1);

    const reviewed = applyLocalReviewUpdate(sample, "rescue", true);
    expect(reviewed.mastery.needsReviewCount).toBe(0);
    // Dragon Flight has playCount 2, so Step 2 is done -> recommends Step 3
    expect(getRecommendedStep(reviewed)).toBe(3);

    const noVocabPlays: StudyHubData = {
      ...reviewed,
      arcade: { games: [] },
    };
    expect(getRecommendedStep(noVocabPlays)).toBe(2);
  });

  it("updates Solo Arcade personal best and feeds missed words into Step 1 Smart Review", () => {
    const sample = createSampleStudyHub();
    const reviewed = applyLocalReviewUpdate(sample, "rescue", true);
    const vocabGames = getStepGamesWithStats("vocabulary", reviewed.arcade.games);
    const dragon = vocabGames.find((g) => g.game.id === "dragon-flight")!.game;

    const { nextData, outcome } = applyLocalArcadeResult(reviewed, dragon, {
      score: 10,
      correct: 10,
      total: 10,
      durationMs: 39000,
      review: {
        heading: "Missed words",
        missed: [{ term: "team", meaning: "ทีม" }],
      },
    });

    expect(outcome.isNewPersonalBest).toBe(true);
    expect(outcome.previousBestScore).toBe(8);
    expect(outcome.bestScore).toBe(10);
    expect(outcome.playCount).toBe(3);

    // "team" was previously MASTERED, now moved back to NEEDS_REVIEW
    const teamItem = nextData.mastery.items.find((i) => i.termKey === "team");
    expect(teamItem?.status).toBe("NEEDS_REVIEW");
    expect(teamItem?.source).toBe("MISSED_IN_GAME");
    expect(nextData.mastery.needsReviewCount).toBe(1);
  });

  it("stores all ten Dragon Flight gate results in Solo Arcade", () => {
    const sample = createSampleStudyHub();
    const dragon = getStepGamesWithStats("vocabulary", sample.arcade.games).find(({ game }) => game.id === "dragon-flight")!.game;
    const result = toLessonGameResult({ correctAnswers: 10, totalAttempts: 10 }, 32_000, dragon.id);
    const { nextData, outcome } = applyLocalArcadeResult(sample, dragon, result);

    expect(outcome.result).toMatchObject({ score: 10, correct: 10, total: 10 });
    expect(nextData.arcade.games).toContainEqual(expect.objectContaining({
      gameId: dragon.id,
      bestScore: 10,
      bestCorrect: 10,
      bestTotal: 10,
      lastScore: 10,
    }));
  });
});
