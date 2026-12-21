import { describe, expect, it } from "vitest";
import {
  bangkokMondayDateKey,
  buildBangkokWeeklyActivity,
  buildRegularAdventurePathNodes,
  buildStorytimeAdventurePathNodes,
  computeBangkokWeekStreak,
  computeSafeV1Rewards,
  type StorytimePart,
} from "./safeGamification";

describe("bangkokMondayDateKey & computeBangkokWeekStreak (ICT UTC+7)", () => {
  it("groups instants around Sunday midnight UTC into Monday ICT week", () => {
    // 2026-12-20T16:59:59Z = 2026-12-20 23:59:59 ICT (Sunday) -> week starting 2026-12-14
    const sundayLateIct = new Date("2026-12-20T16:59:59.000Z");
    // 2026-12-20T17:00:00Z = 2026-12-21 00:00:00 ICT (Monday) -> week starting 2026-12-21
    const mondayStartIct = new Date("2026-12-20T17:00:00.000Z");

    expect(bangkokMondayDateKey(sundayLateIct)).toBe("2026-12-14");
    expect(bangkokMondayDateKey(mondayStartIct)).toBe("2026-12-21");
  });

  it("counts consecutive ICT weeks ending this week or last open week", () => {
    const now = new Date("2026-12-21T03:00:00.000Z"); // Mon 10:00 ICT (week 2026-12-21)

    // No event this week yet, but active last 3 weeks -> streak 3
    expect(
      computeBangkokWeekStreak(
        [
          new Date("2026-12-15T10:00:00.000Z"), // week 2026-12-14
          new Date("2026-12-08T10:00:00.000Z"), // week 2026-12-07
          new Date("2026-12-01T10:00:00.000Z"), // week 2026-11-30
        ],
        now,
      ),
    ).toBe(3);

    // Event across Sunday 23:59 ICT vs Monday 00:00 ICT counts as 2 consecutive weeks
    expect(
      computeBangkokWeekStreak(
        [
          new Date("2026-12-20T16:59:00.000Z"), // Sun 23:59 ICT (week 2026-12-14)
          new Date("2026-12-20T17:01:00.000Z"), // Mon 00:01 ICT (week 2026-12-21)
        ],
        now,
      ),
    ).toBe(2);

    // Gap breaks streak to 0 when neither this week nor last week has activity
    expect(
      computeBangkokWeekStreak([new Date("2026-12-05T10:00:00.000Z")], now),
    ).toBe(0);
  });

  it("builds Mon..Sun ICT weekly activity without fabricating minutes for active-only days", () => {
    const now = new Date("2026-12-23T02:00:00.000Z"); // Wed 09:00 ICT
    const activity = buildBangkokWeeklyActivity(
      now,
      new Map([["2026-12-21", 25]]),
      new Set(["2026-12-22"]),
    );

    expect(activity).toHaveLength(7);
    expect(activity[0]).toEqual({ day: "จ", minutes: 25, active: true });
    expect(activity[1]).toEqual({ day: "อ", minutes: 0, active: true });
    expect(activity[2]).toEqual({ day: "พ", minutes: 0, active: false });
  });
});

describe("computeSafeV1Rewards", () => {
  it("derives stars, deduped article counts, live bonus, voice >=30s, and all 8 badges honestly", () => {
    const now = new Date("2026-12-21T04:00:00.000Z");
    const cycleBookIdMap = new Map([["cycle-ra-1", "book-ra-1"]]);

    // Build all 21 Storytime parts across weeks 1..7
    const storytimeCompletions = [1, 2, 3, 4, 5, 6, 7].flatMap((week, idx) =>
      (["book", "decodable", "song"] as StorytimePart[]).map((part, pIdx) => ({
        cycleId: "cycle-st-1",
        week,
        part,
        completedAt: new Date(Date.UTC(2026, 11, 21 - idx * 7, 1, pIdx)),
      })),
    );

    const rewards = computeSafeV1Rewards({
      now,
      participations: [
        {
          joinedAt: new Date("2026-12-21T02:00:00.000Z"),
          score: 0, // Still earns LIVE_STAR via answeredSessionIds
          session: {
            sessionId: "sess-1",
            bookId: "book-ra-1",
            articleId: "art-1",
            createdAt: new Date("2026-12-21T02:00:00.000Z"),
            updatedAt: new Date("2026-12-21T02:30:00.000Z"),
          },
        },
        {
          joinedAt: new Date("2026-12-20T02:00:00.000Z"),
          score: 0, // No score and no answer -> no live bonus
          session: {
            sessionId: "sess-2",
            bookId: "book-ra-1",
            articleId: "art-2",
            createdAt: new Date("2026-12-20T02:00:00.000Z"),
            updatedAt: new Date("2026-12-20T02:20:00.000Z"),
          },
        },
      ],
      answeredSessionIds: new Set(["sess-1"]),
      assessments: [
        // Same article as sess-1 -> must deduplicate (still 1 star, not 2!)
        { classBookCycleId: "cycle-ra-1", articleId: "art-1", submittedAt: new Date("2026-12-21T03:00:00.000Z") },
        // New article -> +1 star
        { classBookCycleId: "cycle-ra-1", articleId: "art-3", submittedAt: new Date("2026-12-19T03:00:00.000Z") },
      ],
      cycleBookIdMap,
      storytimeCompletions,
      voiceSessions: [
        { consumedSeconds: 29, startedAt: new Date("2026-12-21T02:40:00.000Z"), createdAt: new Date("2026-12-21T02:40:00.000Z") }, // under 30s
        { consumedSeconds: 45, startedAt: new Date("2026-12-21T02:50:00.000Z"), createdAt: new Date("2026-12-21T02:50:00.000Z") }, // qualifies
      ],
      cycleSummaries: [
        { id: "cycle-st-1", isStorytime: true, completedCount: 21, totalCount: 21, percent: 100, isComplete: true },
      ],
    });

    expect(rewards.starsBreakdown).toEqual({
      articles: 3, // art-1 (deduped), art-2, art-3
      storytimeParts: 21,
      liveSessions: 1, // sess-1 only
      voiceSessions: 1, // 45s session only
    });
    expect(rewards.stars).toBe(26);
    expect(rewards.weekStreak).toBe(7);

    const badgeCodes = rewards.badges.map((b) => b.code);
    expect(badgeCodes).toEqual([
      "FIRST_STEP",
      "VOICE_BUDDY",
      "LIVE_STAR",
      "TRIO_WEEK",
      "HALFWAY_EXPLORER",
      "BOOK_FINISHER",
      "STEADY_READER",
      "WEEK8_REVIEWER",
    ]);
  });

  it("returns zeroes and empty badge shelf when there is no learning history", () => {
    const rewards = computeSafeV1Rewards({
      now: new Date("2026-12-21T04:00:00.000Z"),
      participations: [],
      answeredSessionIds: new Set(),
      assessments: [],
      cycleBookIdMap: new Map(),
      storytimeCompletions: [],
      voiceSessions: [],
      cycleSummaries: [],
    });

    expect(rewards.stars).toBe(0);
    expect(rewards.weekStreak).toBe(0);
    expect(rewards.badges).toEqual([]);
    expect(rewards.weeklyActivity.every((d) => !d.active && d.minutes === 0)).toBe(true);
  });
});

describe("Adventure Path builders", () => {
  it("marks regular articles sequentially as done / current / locked with milestones", () => {
    const nodes = buildRegularAdventurePathNodes({
      orderedArticles: [
        { articleId: "a1", title: "One" },
        { articleId: "a2", title: "Two" },
        { articleId: "a3", title: "Three" },
        { articleId: "a4", title: "Four" },
        { articleId: "a5", title: "Five" },
      ],
      completedArticleIds: new Set(["a1"]),
      articleMinutes: new Map([["a1", 25]]),
      supportedAssessmentArticleIds: new Set(["a1", "a2"]),
      submittedAssessmentArticleIds: new Set(["a1"]),
    });

    expect(nodes.map((n) => n.state)).toEqual(["done", "current", "locked", "locked", "locked"]);
    expect(nodes[0]).toMatchObject({ kind: "article", order: 1, minutes: 25, assessmentSupported: true, assessmentDone: true });
    expect(nodes[2]?.isMilestone).toBe(true); // halfway ceil(5/2) = 3
    expect(nodes[4]?.isMilestone).toBe(true); // final & multiple of 5
  });

  it("builds Storytime 8-week Adventure Path with W1-W7 activities and W8 review", () => {
    const built = buildStorytimeAdventurePathNodes({
      classId: "cls-1",
      cycleId: "cyc-1",
      completedPartsByWeek: new Map([
        [1, new Set<StorytimePart>(["book", "decodable", "song"])],
        [2, new Set<StorytimePart>(["book"])],
      ]),
      taughtDaysByWeek: new Map([
        [1, new Set([1, 2, 3, 4, 5])],
        [2, new Set([1, 2])],
      ]),
      launchable: true,
    });

    expect(built.totalCount).toBe(21);
    expect(built.completedCount).toBe(4);
    expect(built.percent).toBe(19);
    expect(built.nodes).toHaveLength(8);
    expect(built.nodes[0]).toMatchObject({ kind: "storytime_week", week: 1, state: "done", taught: true });
    expect(built.nodes[1]).toMatchObject({ kind: "storytime_week", week: 2, state: "current", taughtDays: [1, 2], taught: false });
    expect(built.nodes[2]).toMatchObject({ kind: "storytime_week", week: 3, state: "available" });
    expect(built.nodes[7]).toMatchObject({ kind: "storytime_review", week: 8, state: "available", isMilestone: true });
  });
});
