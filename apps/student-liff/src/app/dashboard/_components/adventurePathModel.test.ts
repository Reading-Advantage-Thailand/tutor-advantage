import { describe, expect, it } from "vitest";
import type { AdventurePathNode, StudentLearningHome } from "@tutor-advantage/api-client";
import {
  buildAdventureUnits,
  findCurrentUnlockedNode,
  findPreviousLockedLabel,
  getAdventureMascotLine,
  mapNodeToPathData,
} from "./adventurePathModel";

function makeHome(overrides: Partial<StudentLearningHome> = {}): StudentLearningHome {
  return {
    generatedAt: "2026-12-21T04:00:00.000Z",
    activeEnrollments: 1,
    selectedClassId: "cls-1",
    selectedCycleId: "cyc-1",
    primaryClass: {
      classId: "cls-1",
      name: "Origins A1",
      status: "ACTIVE",
      tutorName: "ครูนก",
      nextSession: "เสาร์ 10:00",
      bookId: "book-1",
      bookName: "Reading Origins 1",
      bookCode: "RA-1",
      seriesCefr: "A1",
      isStorytime: false,
      isLive: false,
      progressPercent: 50,
      activeCycleId: "cyc-1",
      cycles: [],
    },
    classes: [],
    pendingPayments: [],
    adventurePath: {
      classId: "cls-1",
      cycleId: "cyc-1",
      bookTitle: "Reading Origins 1",
      bookCode: "RA-1",
      isStorytime: false,
      completedCount: 1,
      totalCount: 3,
      percent: 33,
      nodes: [
        {
          nodeId: "n1",
          kind: "article",
          order: 1,
          title: "Hello Cat",
          state: "done",
          isMilestone: false,
          href: "/student/read/a1",
          articleId: "a1",
          minutes: 8,
        },
        {
          nodeId: "n2",
          kind: "article",
          order: 2,
          title: "Sunny Park",
          state: "current",
          isMilestone: false,
          href: "/student/read/a2",
          articleId: "a2",
          minutes: 10,
        },
        {
          nodeId: "n3",
          kind: "article",
          order: 3,
          title: "Night Market",
          state: "locked",
          isMilestone: true,
          href: "/student/read/a3",
          articleId: "a3",
          minutes: 12,
        },
      ],
    },
    voice: {
      enabled: true,
      cycleId: "cyc-1",
      totalSeconds: 600,
      unlockedSeconds: 200,
      usedSeconds: 0,
      remainingSeconds: 200,
      completedArticles: 1,
      completedSessionsCount: 0,
      activeSession: null,
    },
    rewards: {
      stars: 2,
      starsBreakdown: { articles: 1, storytimeParts: 0, liveSessions: 1, voiceSessions: 0 },
      weekStreak: 2,
      weeklyActivity: [],
      badges: [{ code: "FIRST_STEP", unlockedAt: null }],
    },
    unreadMessages: 1,
    todayHistory: [],
    ...overrides,
  };
}

describe("adventurePathModel", () => {
  it("maps regular article nodes and highlights live node", () => {
    const home = makeHome();
    const mapped = mapNodeToPathData(home.adventurePath.nodes[1], true, "a2");
    expect(mapped.state).toBe("live");
    expect(mapped.kind).toBe("live");
    expect(mapped.unitLabel).toBe("บทที่ 2");
    expect(mapped.metaLabel).toBe("10 นาที");
  });

  it("maps storytime week stars and taught marker cleanly", () => {
    const stNode: AdventurePathNode = {
      nodeId: "w1",
      kind: "storytime_week",
      order: 1,
      title: "Me and My Cat",
      state: "done",
      isMilestone: false,
      href: "/classes/c1",
      week: 1,
      taught: true,
      storytimeParts: [
        { part: "book", completed: true },
        { part: "decodable", completed: true },
        { part: "song", completed: false },
      ],
    };
    const mapped = mapNodeToPathData(stNode, false);
    expect(mapped.kind).toBe("storytime");
    expect(mapped.starsEarned).toBe(2);
    expect(mapped.metaLabel).toContain("2/3 กิจกรรม");
    expect(mapped.metaLabel).toContain("ครูสอนแล้ว");
  });

  it("builds a single adventure unit with factual progress subtitle", () => {
    const units = buildAdventureUnits(makeHome());
    expect(units).toHaveLength(1);
    expect(units[0].title).toBe("Reading Origins 1");
    expect(units[0].subtitle).toBe("ผ่านแล้ว 1 จาก 3 บท (33%)");
    expect(units[0].nodes).toHaveLength(3);
  });

  it("produces factual Reedy mascot lines from live data", () => {
    expect(getAdventureMascotLine(makeHome())).toBe("ไปต่อบทที่ 2 กันนะ");
    expect(
      getAdventureMascotLine(
        makeHome({
          primaryClass: { ...makeHome().primaryClass!, isLive: true },
        }),
      ),
    ).toBe("ครูกำลังสอนอยู่ เข้าเรียนเลยนะ");
  });

  it("returns encouraging previous-lesson hint for locked nodes", () => {
    const home = makeHome();
    const locked = home.adventurePath.nodes[2];
    expect(findPreviousLockedLabel(home.adventurePath.nodes, locked)).toBe("เรียนบทที่ 2 ให้จบก่อนนะ");
    expect(findCurrentUnlockedNode(home.adventurePath.nodes)?.nodeId).toBe("n2");
  });
});
