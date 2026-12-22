import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getClassStudySummary,
  getStudentStudyHub,
  saveStudentSoloArcadeResult,
  saveStudentStudyReview,
} from "./studyController";
import { bangkokWeekStartKey, bangkokWeekdayIndex, buildWeeklyPracticeGrid } from "../services/bangkokTime";

const mocks = vi.hoisted(() => ({
  classFindUnique: vi.fn(),
  userFindMany: vi.fn(),
  interactiveSessionFindMany: vi.fn(),
  enrollmentFindMany: vi.fn(),
  sessionParticipantFindMany: vi.fn(),
  sessionParticipantFindFirst: vi.fn(),
  sessionAnswerFindMany: vi.fn(),
  articleFindMany: vi.fn(),
  articleFindFirst: vi.fn(),
  studyTermMasteryFindMany: vi.fn(),
  studyTermMasteryFindUnique: vi.fn(),
  studyTermMasteryUpsert: vi.fn(),
  soloGameProgressFindMany: vi.fn(),
  soloGameProgressFindUnique: vi.fn(),
  soloGameProgressUpsert: vi.fn(),
  getArticleDetails: vi.fn(),
}));

vi.mock("@tutor-advantage/database", () => ({
  prisma: {
    class: { findUnique: mocks.classFindUnique },
    user: { findMany: mocks.userFindMany },
    interactiveSession: { findMany: mocks.interactiveSessionFindMany },
    enrollment: { findMany: mocks.enrollmentFindMany },
    sessionParticipant: {
      findMany: mocks.sessionParticipantFindMany,
      findFirst: mocks.sessionParticipantFindFirst,
    },
    sessionAnswer: { findMany: mocks.sessionAnswerFindMany },
    article: {
      findMany: mocks.articleFindMany,
      findFirst: mocks.articleFindFirst,
    },
    studyTermMastery: {
      findMany: mocks.studyTermMasteryFindMany,
      findUnique: mocks.studyTermMasteryFindUnique,
      upsert: mocks.studyTermMasteryUpsert,
    },
    soloGameProgress: {
      findMany: mocks.soloGameProgressFindMany,
      findUnique: mocks.soloGameProgressFindUnique,
      upsert: mocks.soloGameProgressUpsert,
    },
  },
}));

vi.mock("../services/ReadingAdvantageDB", () => ({
  getArticleDetails: mocks.getArticleDetails,
}));

function createRes() {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe("studyController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads Guided Loop study hub with prioritized Smart Review items and Solo Arcade scores", async () => {
    mocks.enrollmentFindMany.mockResolvedValue([
      {
        classId: "class-1",
        class: {
          classId: "class-1",
          bookId: "book-1",
          book: {
            bookId: "book-1",
            title: "Origins 2",
            series: { cefrLevel: "A1" },
          },
          bookCycles: [],
        },
        packageAccess: [],
      },
    ]);
    mocks.sessionParticipantFindMany.mockResolvedValue([
      {
        joinedAt: new Date(),
        session: {
          sessionId: "sess-1",
          articleId: "art-1",
          bookId: "book-1",
          status: "FINISHED",
        },
      },
    ]);
    mocks.articleFindMany.mockImplementation(async (args: any) => {
      if (args?.where?.articleId) {
        return [{ articleId: "art-1", bookId: "book-1" }];
      }
      return [
        { articleId: "art-1", bookId: "book-1", title: "The Jungle Rescue", createdAt: new Date() },
        { articleId: "art-2", bookId: "book-1", title: "Mountain Climb", createdAt: new Date() },
      ];
    });
    mocks.getArticleDetails.mockResolvedValue({
      id: "art-1",
      title: "The Jungle Rescue",
      cefr_level: "A1",
      passage: "The rescue team walked deep into the green forest.",
      words: [
        { vocabulary: "forest", definition_th: "ป่าไม้", example: "Walk in the forest." },
        { vocabulary: "rescue", definition_th: "ช่วยเหลือ", example: "Rescue the cat." },
      ],
      sentences: ["The rescue team walked deep into the green forest."],
    });
    mocks.sessionParticipantFindFirst.mockResolvedValue({
      sessionId: "sess-1",
      session: { sessionId: "sess-1", articleId: "art-1" },
    });
    mocks.sessionAnswerFindMany.mockResolvedValue([
      { questionText: "What means ช่วยเหลือ?", correctAnswer: "rescue" },
    ]);
    mocks.studyTermMasteryFindMany.mockResolvedValue([
      { termKey: "forest", status: "MASTERED", correctStreak: 2, reviewCount: 2 },
    ]);
    mocks.soloGameProgressFindMany.mockResolvedValue([
      {
        gameId: "dragon-flight",
        category: "vocabulary",
        bestScore: 9,
        bestCorrect: 9,
        bestTotal: 10,
        bestDurationMs: 45000,
        lastScore: 8,
        playCount: 3,
        missedTerms: [],
        lastPlayedAt: new Date("2026-11-23T06:00:00Z"),
      },
    ]);

    const req: any = {
      user: { userId: "student-1", role: "STUDENT" },
      params: { articleId: "current" },
      query: {},
    };
    const res = createRes();

    await getStudentStudyHub(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    const body = res.json.mock.calls[0][0];
    expect(body.article.id).toBe("art-1");
    expect(body.article.title).toBe("The Jungle Rescue");
    expect(body.mastery.masteredCount).toBe(1);
    expect(body.mastery.needsReviewCount).toBe(1);
    expect(body.mastery.items[0].termKey).toBe("rescue");
    expect(body.mastery.items[0].status).toBe("NEEDS_REVIEW");
    const dragon = body.arcade.games.find((g: any) => g.gameId === "dragon-flight");
    expect(dragon?.bestScore).toBe(9);
    expect(dragon?.playCount).toBe(3);
    expect(body.arcade.games).toHaveLength(7);
    expect(body.arcade.games).toContainEqual(expect.objectContaining({
      gameId: "rune-forge-chamber",
      category: "sentence",
      bestScore: 0,
      playCount: 0,
    }));
  });

  it("saves Smart Review updates for an authorized student", async () => {
    mocks.articleFindMany.mockResolvedValue([{ articleId: "art-1", bookId: "book-1" }]);
    mocks.enrollmentFindMany.mockResolvedValue([
      {
        classId: "class-1",
        class: { bookId: "book-1", bookCycles: [] },
        packageAccess: [],
      },
    ]);
    mocks.studyTermMasteryFindUnique.mockResolvedValue(null);
    mocks.studyTermMasteryUpsert.mockResolvedValue({});

    const req: any = {
      user: { userId: "student-1", role: "STUDENT" },
      params: { articleId: "art-1" },
      body: {
        updates: [
          { termKey: "rescue", kind: "VOCAB", remembered: true },
          { termKey: "forest", kind: "VOCAB", remembered: false },
        ],
      },
    };
    const res = createRes();

    await saveStudentStudyReview(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ updated: 2 });
    expect(mocks.studyTermMasteryUpsert).toHaveBeenCalledTimes(2);
  });

  it.each([
    { score: 8, correct: 5, missed: [{ term: "rescue", meaning: "ช่วยเหลือ" }] },
    { score: 10, correct: 6, missed: [] },
  ])("saves a Solo Arcade score of $score with actual counts and a new Personal Best", async ({ score, correct, missed }) => {
    mocks.articleFindMany.mockResolvedValue([{ articleId: "art-1", bookId: "book-1" }]);
    mocks.enrollmentFindMany.mockResolvedValue([
      {
        classId: "class-1",
        class: { bookId: "book-1", bookCycles: [] },
        packageAccess: [],
      },
    ]);
    mocks.soloGameProgressFindUnique.mockResolvedValue({
      gameId: "dragon-flight",
      bestScore: 7,
      bestCorrect: 7,
      bestTotal: 10,
      bestDurationMs: 52000,
      playCount: 2,
    });
    mocks.soloGameProgressUpsert.mockResolvedValue({
      gameId: "dragon-flight",
      category: "vocabulary",
      bestScore: score,
      bestCorrect: correct,
      bestTotal: 6,
      bestDurationMs: 32000,
      lastScore: score,
      playCount: 3,
      lastPlayedAt: new Date("2026-11-23T07:00:00Z"),
    });
    mocks.studyTermMasteryUpsert.mockResolvedValue({});

    const req: any = {
      user: { userId: "student-1", role: "STUDENT" },
      params: { articleId: "art-1" },
      body: {
        gameId: "dragon-flight",
        category: "vocabulary",
        score,
        correct,
        total: 6,
        durationMs: 32000,
        missed,
      },
    };
    const res = createRes();

    await saveStudentSoloArcadeResult(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    const payload = res.json.mock.calls[0][0];
    expect(payload.isNewPersonalBest).toBe(true);
    expect(payload.previousBestScore).toBe(7);
    expect(payload.progress).toMatchObject({ bestScore: score, bestCorrect: correct, bestTotal: 6 });
    expect(mocks.soloGameProgressUpsert).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ bestScore: score, bestCorrect: correct, bestTotal: 6, lastScore: score }),
    }));
    expect(mocks.studyTermMasteryUpsert).toHaveBeenCalledTimes(missed.length);
  });

  it("accepts rune-forge-chamber for Solo Arcade sentence tracking", async () => {
    mocks.articleFindMany.mockResolvedValue([{ articleId: "art-1", bookId: "book-1" }]);
    mocks.enrollmentFindMany.mockResolvedValue([
      {
        classId: "class-1",
        class: { bookId: "book-1", bookCycles: [] },
        packageAccess: [],
      },
    ]);
    mocks.soloGameProgressFindUnique.mockResolvedValue(null);
    mocks.soloGameProgressUpsert.mockResolvedValue({
      gameId: "rune-forge-chamber",
      category: "sentence",
      bestScore: 8,
      bestCorrect: 8,
      bestTotal: 10,
      bestDurationMs: 41000,
      lastScore: 8,
      playCount: 1,
      lastPlayedAt: new Date("2026-12-22T07:00:00Z"),
    });

    const req: any = {
      user: { userId: "student-1", role: "STUDENT" },
      params: { articleId: "art-1" },
      body: {
        gameId: "rune-forge-chamber",
        score: 8,
        correct: 8,
        total: 10,
        durationMs: 41000,
        missed: [],
      },
    };
    const res = createRes();

    await saveStudentSoloArcadeResult(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    const payload = res.json.mock.calls[0][0];
    expect(payload.isNewPersonalBest).toBe(true);
    expect(payload.progress).toMatchObject({
      gameId: "rune-forge-chamber",
      category: "sentence",
      bestScore: 8,
      playCount: 1,
    });
    expect(mocks.soloGameProgressUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        gameId: "rune-forge-chamber",
        category: "sentence",
        bestScore: 8,
      }),
    }));
  });

  it("returns per-student practice summary and ranked tricky terms for the owning tutor", async () => {
    const now = new Date();
    mocks.classFindUnique.mockResolvedValue({
      classId: "class-1",
      tutorUserId: "tutor-1",
      bookId: "book-1",
      bookCycles: [{ bookId: "book-1" }],
      enrollments: [
        { studentUserId: "stu-1" },
        { studentUserId: "stu-2" },
      ],
    });
    mocks.userFindMany.mockResolvedValue([
      { userId: "stu-1", displayName: "น้องมิน" },
      { userId: "stu-2", displayName: "น้องต้น" },
    ]);
    mocks.interactiveSessionFindMany.mockResolvedValue([{ articleId: "art-1" }]);
    mocks.articleFindMany.mockResolvedValue([{ articleId: "art-1" }, { articleId: "art-2" }]);
    mocks.studyTermMasteryFindMany.mockResolvedValue([
      {
        studentUserId: "stu-1",
        articleId: "art-1",
        termKey: "rescue",
        kind: "VOCAB",
        status: "NEEDS_REVIEW",
        reviewCount: 2,
        lastReviewedAt: now,
      },
      {
        studentUserId: "stu-1",
        articleId: "art-1",
        termKey: "forest",
        kind: "VOCAB",
        status: "MASTERED",
        reviewCount: 4,
        lastReviewedAt: now,
      },
      {
        studentUserId: "stu-2",
        articleId: "art-1",
        termKey: "rescue",
        kind: "VOCAB",
        status: "NEEDS_REVIEW",
        reviewCount: 1,
        lastReviewedAt: new Date("2025-01-01T00:00:00Z"),
      },
    ]);
    mocks.soloGameProgressFindMany.mockResolvedValue([
      {
        studentUserId: "stu-1",
        articleId: "art-1",
        category: "vocabulary",
        playCount: 3,
        missedTerms: [{ term: "rescue" }, { term: "castle" }],
        lastPlayedAt: now,
      },
    ]);

    const req: any = {
      user: { userId: "tutor-1", role: "TUTOR" },
      params: { classId: "class-1" },
    };
    const res = createRes();

    await getClassStudySummary(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    const payload = res.json.mock.calls[0][0];
    expect(payload.totals).toEqual({
      activeStudents: 2,
      practicedThisWeekCount: 1,
      totalReviews: 7,
      totalSoloPlays: 3,
      masteredTerms: 1,
    });
    expect(payload.trickyTerms[0]).toMatchObject({
      termKey: "rescue",
      studentCount: 2,
      missCount: 3,
    });
    expect(payload.students[0]).toMatchObject({
      userId: "stu-1",
      practicedThisWeek: true,
      masteredCount: 1,
      needsReviewCount: 1,
      soloPlayCount: 3,
    });
    expect(payload.students[1]).toMatchObject({
      userId: "stu-2",
      practicedThisWeek: false,
      needsReviewCount: 1,
    });
  });

  it("blocks another tutor from reading a class study summary", async () => {
    mocks.classFindUnique.mockResolvedValue({
      classId: "class-1",
      tutorUserId: "tutor-owner",
      bookId: "book-1",
      bookCycles: [],
      enrollments: [],
    });

    const req: any = {
      user: { userId: "tutor-other", role: "TUTOR" },
      params: { classId: "class-1" },
    };
    const res = createRes();

    await getClassStudySummary(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("computes Bangkok Monday-Sunday practice grid accurately", () => {
    // 2026-12-16 is Wednesday in Bangkok
    const wednesdayBkk = new Date("2026-12-16T05:00:00Z"); // 12:00 ICT
    expect(bangkokWeekdayIndex(wednesdayBkk)).toBe(2);
    expect(bangkokWeekStartKey(wednesdayBkk)).toBe("2026-12-14");

    const grid = buildWeeklyPracticeGrid(
      [
        new Date("2026-12-13T17:30:00Z"), // Monday 00:30 ICT (counts as Mon!)
        new Date("2026-12-16T02:00:00Z"), // Wednesday 09:00 ICT (today)
        new Date("2026-12-10T05:00:00Z"), // Previous week (ignored)
      ],
      wednesdayBkk,
    );
    expect(grid.todayIndex).toBe(2);
    expect(grid.practicedToday).toBe(true);
    expect(grid.activeDaysThisWeek).toBe(2);
    expect(grid.weekDays).toEqual([true, false, true, false, false, false, false]);
  });
});
