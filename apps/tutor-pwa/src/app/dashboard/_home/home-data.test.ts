import { describe, expect, it } from "vitest";
import type { TutorCockpit } from "@tutor-advantage/api-client";
import {
  classStatusTone,
  computeRateGoal,
  computeWalletBreakdown,
  DEFAULT_RATE_TARGET_THB,
  resolveCockpitView,
  setupNoticeLine,
  signInSetupRedirect,
  type ClassNeedingSetup,
} from "./home-data";

describe("computeRateGoal", () => {
  it("falls back to the default target with no finance data", () => {
    expect(computeRateGoal(null)).toEqual({
      rate: 0,
      grossVolume: 0,
      target: DEFAULT_RATE_TARGET_THB,
      progress: 0,
      remaining: DEFAULT_RATE_TARGET_THB,
      state: "progress",
    });
  });

  it("computes progress and remaining towards the next tier", () => {
    const goal = computeRateGoal({ currentRate: 0.43, grossVolumeTHB: 5000, nextTierTargetTHB: 10000 });
    expect(goal.rate).toBe(0.43);
    expect(goal.progress).toBe(50);
    expect(goal.remaining).toBe(5000);
    expect(goal.state).toBe("progress");
  });

  it("caps progress at 100 and marks the goal as reached", () => {
    const goal = computeRateGoal({ currentRate: 0.5, grossVolumeTHB: 30000, nextTierTargetTHB: 20000 });
    expect(goal.progress).toBe(100);
    expect(goal.remaining).toBe(0);
    expect(goal.state).toBe("reached");
  });

  it("treats a zero target as the max rate", () => {
    const goal = computeRateGoal({ currentRate: 0.6, grossVolumeTHB: 600000, nextTierTargetTHB: 0 });
    expect(goal.state).toBe("max");
    expect(goal.progress).toBe(100);
  });

  it("uses the default target when the API omits it", () => {
    const goal = computeRateGoal({ currentRate: 0.4, grossVolumeTHB: 2000 });
    expect(goal.target).toBe(DEFAULT_RATE_TARGET_THB);
    expect(goal.progress).toBe(10);
  });
});

describe("classStatusTone", () => {
  it("maps known statuses", () => {
    expect(classStatusTone("open")).toEqual({ key: "open", tone: "success" });
    expect(classStatusTone("FULL")).toEqual({ key: "full", tone: "warning" });
  });
  it("falls back to closed", () => {
    expect(classStatusTone("cancelled").key).toBe("closed");
    expect(classStatusTone(undefined).tone).toBe("neutral");
  });
});

describe("classes needing setup", () => {
  const classes: ClassNeedingSetup[] = [
    { classId: "class-1", title: "English", bookTitle: "Primary Origins 2", activeStudents: 3, setupRequiredAt: "2026-11-02T09:00:00.000Z" },
    { classId: "class-2", title: "Reading", bookTitle: null, activeStudents: 0, setupRequiredAt: "2026-11-01T09:00:00.000Z" },
  ];

  it("sends a tutor who just signed in to the first class waiting for setup", () => {
    expect(signInSetupRedirect("1", classes)).toBe("/dashboard/classes/class-1/setup");
  });

  it("stays on Home without the sign-in flag or without classes to set up", () => {
    expect(signInSetupRedirect(undefined, classes)).toBeNull();
    expect(signInSetupRedirect(["1"], classes)).toBeNull();
    expect(signInSetupRedirect("1", [])).toBeNull();
    expect(signInSetupRedirect("1", undefined)).toBeNull();
  });

  it("describes each class in the notice", () => {
    expect(setupNoticeLine(classes[0])).toBe(
      '"English" · นักเรียนชำระเงินแล้ว 3 คน — ตั้งชื่อคลาส ตารางเรียน และลิงก์ห้องเรียน',
    );
  });
});

describe("computeWalletBreakdown", () => {
  it("is unknown without finance data", () => {
    expect(computeWalletBreakdown(null)).toEqual({ kind: "unknown" });
  });

  it("is unknown when the personal volume or the network bonus is missing", () => {
    expect(computeWalletBreakdown({ currentRate: 0.5, grossVolumeTHB: 20_000 })).toEqual({ kind: "unknown" });
  });

  it("is unknown when only the network bonus is missing", () => {
    expect(computeWalletBreakdown({ currentRate: 0.5, grossVolumeTHB: 20_000, personalVolumeTHB: 5_000 })).toEqual({ kind: "unknown" });
    expect(
      computeWalletBreakdown({ currentRate: 0.5, grossVolumeTHB: 20_000, personalVolumeTHB: 5_000, networkBonusTHB: null }),
    ).toEqual({ kind: "unknown" });
  });

  it("is unknown when the personal volume is not a number", () => {
    expect(
      computeWalletBreakdown({ currentRate: 0.5, grossVolumeTHB: 20_000, personalVolumeTHB: Number.NaN, networkBonusTHB: 375 }),
    ).toEqual({ kind: "unknown" });
  });

  it("is solo when the group volume equals the tutor's own volume", () => {
    expect(
      computeWalletBreakdown({ currentRate: 0.4423, grossVolumeTHB: 8_450, personalVolumeTHB: 8_450, networkBonusTHB: 0 }),
    ).toEqual({ kind: "solo" });
  });

  it("shows the network bonus when the downline sold", () => {
    expect(
      computeWalletBreakdown({ currentRate: 0.5, grossVolumeTHB: 20_000, personalVolumeTHB: 5_000, networkBonusTHB: 375 }),
    ).toEqual({ kind: "network", personalVolume: 5_000, networkBonus: 375 });
  });

  it("is network for a downline-only month, with bonus 0", () => {
    expect(
      computeWalletBreakdown({ currentRate: 0.5, grossVolumeTHB: 20_000, personalVolumeTHB: 0, networkBonusTHB: 0 }),
    ).toEqual({ kind: "network", personalVolume: 0, networkBonus: 0 });
  });
});

describe("resolveCockpitView", () => {
  const sampleCockpit: TutorCockpit = {
    generatedAt: "2026-12-21T05:00:00.000Z",
    summary: { openClasses: 2, totalStudents: 12, openSeats: 48, classesThisWeek: 4, unreadMessages: 1 },
    classes: [
      {
        id: "st-1",
        classId: "st-1",
        name: "Storytime L2 Mon-Fri",
        book: "Storytime Level 2 Unit 1",
        bookTitle: "Storytime Level 2 Unit 1",
        bookId: "b-st",
        bookCode: "Storytime L2 U1",
        cefrLevel: "A0",
        status: "open",
        students: 5,
        enrolledCount: 5,
        capacity: 30,
        maxStudents: 30,
        packagePriceSatang: 300000,
        nextSession: "จ–ศ 18:00-18:30",
        scheduleData: [],
        startsAt: null,
        endsAt: null,
        isDemo: false,
        expiresAt: null,
        referralToken: null,
        setupRequired: false,
        isLive: false,
        isStorytime: true,
        storytime: {
          cycleId: "cyc-1",
          currentWeek: 2,
          taughtDaysCount: 7,
          totalDailyPlans: 40,
          lastTaughtAt: "2026-12-20T11:30:00.000Z",
        },
      },
    ],
    classesNeedingSetup: [],
    storytimeTotals: { activeClasses: 1, totalTaughtDays: 7, totalPossibleDays: 40 },
  };

  it("prefers /v1/tutor/cockpit and preserves Storytime teaching day totals", () => {
    const view = resolveCockpitView(sampleCockpit, null, null);
    expect(view.source).toBe("cockpit");
    expect(view.learning?.openClasses).toBe(2);
    expect(view.storytimeTotals).toEqual({ activeClasses: 1, totalTaughtDays: 7, totalPossibleDays: 40 });
    expect(view.classes?.[0].storytime?.taughtDaysCount).toBe(7);
    expect(view.learning?.recentClasses?.[0].isStorytime).toBe(true);
  });

  it("falls back gracefully to legacy summary + classes when cockpit is null", () => {
    const legacyLearning = { openClasses: 1, totalStudents: 3, classesThisWeek: 1, recentClasses: [] };
    const legacyClasses = [{ id: "c1", name: "Origins A1" }];
    const view = resolveCockpitView(null, legacyLearning, legacyClasses);
    expect(view.source).toBe("legacy");
    expect(view.learning).toBe(legacyLearning);
    expect(view.classes).toBe(legacyClasses);
    expect(view.storytimeTotals).toBeNull();
  });
});
