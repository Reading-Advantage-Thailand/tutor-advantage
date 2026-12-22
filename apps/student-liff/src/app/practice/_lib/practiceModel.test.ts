import { describe, expect, it } from "vitest";
import {
  ENCOURAGING_ZERO_WEEK_COPY,
  WEEKLY_GOAL_DAYS,
  buildArcadeSectionModel,
  buildStorytimePracticeFromOutline,
  buildVoiceCoachModel,
  buildWeeklyGoalModel,
  derivePracticeModelFromHome,
  derivePracticeModelFromLegacy,
  formatVoiceShortClock,
  formatVoiceTime,
  type PracticeLearningHome,
  type StorytimeOutlineInput,
} from "./practiceModel";

function makeBaseHome(overrides: Partial<PracticeLearningHome> = {}): PracticeLearningHome {
  return {
    generatedAt: "2026-12-21T04:00:00.000Z",
    activeEnrollments: 1,
    selectedClassId: "cls-1",
    selectedCycleId: "cyc-1",
    primaryClass: {
      classId: "cls-1",
      name: "English Adventures A1",
      status: "ACTIVE",
      tutorName: "ครูนก",
      nextSession: "เสาร์ 10:00",
      bookId: "book-1",
      bookName: "Reading 3.1",
      bookCode: "RA-3.1",
      seriesCefr: "A1",
      isStorytime: false,
      isLive: false,
      progressPercent: 40,
      activeCycleId: "cyc-1",
      cycles: [
        {
          id: "cyc-1",
          title: "Reading 3.1",
          bookCode: "RA-3.1",
          cefr: "A1",
          sequence: 1,
          status: "ACTIVE",
          hasAccess: true,
          completedCount: 2,
          totalCount: 5,
          percent: 40,
          isComplete: false,
          isStorytime: false,
        },
      ],
    },
    classes: [],
    pendingPayments: [],
    adventurePath: {
      classId: "cls-1",
      cycleId: "cyc-1",
      bookTitle: "Reading 3.1",
      bookCode: "RA-3.1",
      isStorytime: false,
      completedCount: 2,
      totalCount: 5,
      percent: 40,
      nodes: [
        {
          nodeId: "n-1",
          kind: "article",
          order: 1,
          title: "Morning Walk",
          state: "done",
          isMilestone: false,
          href: "/student/read/art-1",
          articleId: "art-1",
          minutes: 10,
        },
        {
          nodeId: "n-2",
          kind: "article",
          order: 2,
          title: "Sky Bridges",
          state: "current",
          isMilestone: false,
          href: "/student/read/art-2",
          articleId: "art-2",
          minutes: 12,
        },
      ],
    },
    voice: {
      enabled: true,
      cycleId: "cyc-1",
      totalSeconds: 600,
      unlockedSeconds: 300,
      usedSeconds: 90,
      remainingSeconds: 210,
      completedArticles: 2,
      completedSessionsCount: 1,
      activeSession: null,
    },
    rewards: {
      stars: 4,
      weekStreak: 2,
      weeklyActivity: [
        { day: "จ.", minutes: 15, active: true },
        { day: "อ.", minutes: 0, active: false },
        { day: "พ.", minutes: 30, active: true },
        { day: "พฤ.", minutes: 0, active: false },
        { day: "ศ.", minutes: 0, active: false },
        { day: "ส.", minutes: 0, active: false },
        { day: "อา.", minutes: 0, active: false },
      ],
    },
    unreadMessages: 0,
    todayHistory: [],
    ...overrides,
  };
}

describe("formatVoiceTime & formatVoiceShortClock", () => {
  it("formats zero, seconds-only, minutes-only, and mixed values cleanly", () => {
    expect(formatVoiceTime(0)).toBe("0 นาที");
    expect(formatVoiceTime(-12)).toBe("0 นาที");
    expect(formatVoiceTime(45)).toBe("45 วินาที");
    expect(formatVoiceTime(120)).toBe("2 นาที");
    expect(formatVoiceTime(210)).toBe("3 นาที 30 วินาที");
    expect(formatVoiceShortClock(210)).toBe("3:30");
    expect(formatVoiceShortClock(65)).toBe("1:05");
  });
});

describe("buildWeeklyGoalModel", () => {
  it("returns calm non-punitive copy when week has zero activity", () => {
    const goal = buildWeeklyGoalModel(undefined, [], 0);
    expect(goal.isEmpty).toBe(true);
    expect(goal.activeDays).toBe(0);
    expect(goal.ringRatio).toBe(0);
    expect(goal.encouragement).toBe(ENCOURAGING_ZERO_WEEK_COPY);
    expect(goal.bars).toHaveLength(7);
    expect(goal.bars.every((b) => b.barRatio === 0.08)).toBe(true);
  });

  it("uses todayHistory to avoid showing 0 active days when student attended today", () => {
    const goal = buildWeeklyGoalModel(
      [{ day: "จ.", minutes: 0, active: false }],
      [{ sessionId: "s-1" }],
      1,
    );
    expect(goal.isEmpty).toBe(false);
    expect(goal.activeDays).toBe(1);
    expect(goal.ringRatio).toBeCloseTo(1 / WEEKLY_GOAL_DAYS);
  });

  it("marks goal met when active days reach target", () => {
    const goal = buildWeeklyGoalModel(
      [
        { day: "จ.", minutes: 10, active: true },
        { day: "อ.", minutes: 20, active: true },
        { day: "พ.", minutes: 30, active: true },
      ],
      [],
      3,
    );
    expect(goal.isGoalMet).toBe(true);
    expect(goal.ringRatio).toBe(1);
    expect(goal.totalMinutes).toBe(60);
    expect(goal.bars[2].barRatio).toBe(1);
    expect(goal.bars[0].barRatio).toBeCloseTo(10 / 30);
  });
});

describe("buildVoiceCoachModel", () => {
  it("links to current article when voice quota is ready", () => {
    const home = makeBaseHome();
    const voice = buildVoiceCoachModel(home.voice, home.adventurePath);
    expect(voice.status).toBe("ready");
    expect(voice.href).toBe("/voice-practice?cycleId=cyc-1&articleId=art-2");
    expect(voice.remainingLabel).toBe("3 นาที 30 วินาที");
    expect(voice.articleTitle).toBe("Sky Bridges");
  });

  it("prioritizes active session resume link", () => {
    const home = makeBaseHome({
      voice: {
        ...makeBaseHome().voice,
        activeSession: {
          sessionId: "vs-1",
          expiresAt: "2026-12-21T04:15:00.000Z",
          articleId: "art/special 1",
          classBookCycleId: "cyc 1",
        },
      },
    });
    const voice = buildVoiceCoachModel(home.voice, home.adventurePath);
    expect(voice.status).toBe("active-session");
    expect(voice.href).toBe("/voice-practice?cycleId=cyc%201&articleId=art%2Fspecial%201");
  });

  it("explains calmly when locked or quota-empty without dead links", () => {
    const locked = buildVoiceCoachModel(
      { ...makeBaseHome().voice, enabled: false, completedArticles: 0 },
      null,
    );
    expect(locked.status).toBe("locked");
    expect(locked.href).toBeNull();
    expect(locked.note).toContain("เรียนบทแรก");

    const empty = buildVoiceCoachModel(
      { ...makeBaseHome().voice, enabled: true, remainingSeconds: 0, unlockedSeconds: 300 },
      makeBaseHome().adventurePath,
    );
    expect(empty.status).toBe("quota-empty");
    expect(empty.href).toBeNull();
    expect(empty.note).toContain("ใช้ครบแล้ว");
  });
});

describe("Storytime practice derivation", () => {
  it("extracts Storytime practice directly from adventurePath when primary class is Storytime", () => {
    const home = makeBaseHome({
      primaryClass: {
        ...makeBaseHome().primaryClass!,
        isStorytime: true,
        bookCode: "Storytime Level 2 Unit 1",
        cycles: [
          {
            id: "cyc-st",
            title: "Storytime Level 2 Unit 1",
            bookCode: "Storytime Level 2 Unit 1",
            cefr: "A0",
            sequence: 1,
            status: "ACTIVE",
            hasAccess: true,
            completedCount: 1,
            totalCount: 21,
            percent: 5,
            isComplete: false,
            isStorytime: true,
          },
        ],
      },
      adventurePath: {
        classId: "cls-1",
        cycleId: "cyc-st",
        bookTitle: "Storytime Level 2 Unit 1",
        bookCode: "Storytime Level 2 Unit 1",
        isStorytime: true,
        completedCount: 1,
        totalCount: 21,
        percent: 5,
        nodes: [
          {
            nodeId: "st-w1",
            kind: "storytime_week",
            order: 1,
            title: "Hello!",
            state: "current",
            isMilestone: false,
            href: "/classes/cls-1",
            week: 1,
            launchable: true,
            taughtDays: [1, 2],
            storytimeParts: [
              { part: "book", completed: true },
              { part: "decodable", completed: false },
              { part: "song", completed: false },
            ],
          },
          {
            nodeId: "st-w8",
            kind: "storytime_review",
            order: 8,
            title: "Unit 1 Review",
            state: "available",
            isMilestone: true,
            href: "/classes/cls-1",
            week: 8,
            launchable: true,
            storytimeParts: [],
          },
        ],
      },
    });

    const model = derivePracticeModelFromHome(home);
    expect(model.storytimeClass?.cycleId).toBe("cyc-st");
    expect(model.storytimeFromPath?.activeWeek?.week).toBe(1);
    expect(model.storytimeFromPath?.primaryAction).toBe("decodable");
    expect(model.storytimeFromPath?.completedActivities).toBe(1);
    expect(model.storytimeFromPath?.totalActivities).toBe(3);
    expect(model.storytimeFromPath?.hasReviewWeek).toBe(true);
    expect(model.storytimeFromPath?.reviewWeekNumber).toBe(8);
  });

  it("builds from StorytimeOutline when student has secondary Storytime class", () => {
    const outline: StorytimeOutlineInput = {
      classId: "cls-st",
      cycleId: "cyc-st-2",
      role: "student",
      currentWeek: 2,
      weeks: [
        {
          week: 1,
          title: "Hello!",
          kind: "teach",
          launchable: true,
          taughtDays: [1],
          completedParts: ["book", "decodable", "song"],
          reviewWeeks: [],
        },
        {
          week: 2,
          title: "How Many?",
          kind: "teach",
          launchable: true,
          taughtDays: [1],
          completedParts: ["book"],
          reviewWeeks: [],
        },
        {
          week: 8,
          title: "Unit 1 Review",
          kind: "review",
          launchable: true,
          taughtDays: [],
          completedParts: [],
          reviewWeeks: [1, 2],
        },
      ],
    };

    const st = buildStorytimePracticeFromOutline(outline, "Storytime Kids");
    expect(st?.activeWeek?.week).toBe(2);
    expect(st?.primaryAction).toBe("decodable");
    expect(st?.completedActivities).toBe(4);
    expect(st?.totalActivities).toBe(6);
    expect(st?.allWeeksHref).toBe("/classes/cls-st?cycleId=cyc-st-2#storytime-activities");
  });
});

describe("buildArcadeSectionModel", () => {
  it("lists strictly the 7 playable mini-games grouped 4 vocab / 3 sentence", () => {
    const arcade = buildArcadeSectionModel(null);
    expect(arcade.totalPlayableCount).toBe(7);
    expect(arcade.groups[0].title).toBe("คำศัพท์");
    expect(arcade.groups[0].games.map((g) => g.title)).toEqual([
      "Dragon Flight",
      "Wizard vs Zombie",
      "Enchanted Library",
      "Rune Match",
    ]);
    expect(arcade.groups[1].title).toBe("เรียงประโยค");
    expect(arcade.groups[1].games.map((g) => g.title)).toEqual([
      "Castle Defense",
      "Potion Rush",
      "Rune Forge Chamber",
    ]);
    expect(arcade.groups[1].games[2].cover).toBe("/games/v3/rune-forge-chamber/cover.webp");
    expect(arcade.actionHref).toBe("/classes");
  });

  it("links straight to the live class room when a class is live", () => {
    const arcade = buildArcadeSectionModel({ classId: "cls/live", name: "Live Room" });
    expect(arcade.actionHref).toBe("/lesson/cls%2Flive");
    expect(arcade.actionLabel).toBe("เข้าห้องเรียนสดเลย");
  });
});

describe("derivePracticeModelFromLegacy", () => {
  it("produces a safe model from dashboard summary and student progress", () => {
    const model = derivePracticeModelFromLegacy(
      {
        weekStreak: 1,
        recentClasses: [
          {
            id: "cls-st",
            cycleId: "cyc-st",
            name: "Storytime Class",
            tutorName: "ครูเอ",
            status: "ACTIVE",
            nextSession: "อาทิตย์ 09:00",
            progress: 10,
            bookName: "Storytime Level 2 Unit 1",
            bookCode: "Storytime Level 2 Unit 1",
            seriesCefr: "A0",
            isLive: true,
          },
        ],
      },
      {
        selectedBookCycleId: "cyc-ra",
        stats: { weekStreak: 2, articlesRead: 1, totalArticles: 4 },
        weeklyActivity: [{ day: "จ.", minutes: 20, active: true }],
        articles: [{ id: "art-1", no: 1, title: "Intro", minutes: 10, done: false }],
      },
    );

    expect(model.source).toBe("legacy");
    expect(model.weeklyGoal.activeDays).toBe(1);
    expect(model.weeklyGoal.weekStreak).toBe(2);
    expect(model.storytimeClass?.cycleId).toBe("cyc-st");
    expect(model.arcade.liveClassId).toBe("cls-st");
    expect(model.voice.href).toBe("/voice-practice?cycleId=cyc-ra&articleId=art-1");
  });
});
