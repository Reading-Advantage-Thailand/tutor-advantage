/**
 * Unified Student Learning Home loader using @tutor-advantage/api-client.
 * Calls GET /v1/student/learning-home (via Next.js /api/learning proxy) and
 * gracefully falls back to legacy /dashboard/summary + /student/progress if
 * the new endpoint is unavailable or mocked out in older environments.
 */

import {
  createApiClient,
  learningEndpoints,
  type AdventurePathNode,
  type LearningHomeClassSummary,
  type LearningHomePendingPayment,
  type StudentLearningHome,
  type StudentLearningHomeParams,
} from "@tutor-advantage/api-client";
import { isStorytimeBook } from "@tutor-advantage/shared-config/dist/storytimeCatalog";
import { studentApi } from "./api";
import {
  groupEnrollments,
  isPendingPayment,
  type DashboardSummary,
  type Enrollment,
} from "./enrollmentStatus";
import { getTodayHistoryRange } from "./resourceKeys";

const learningClient = createApiClient({
  baseUrl: () => (typeof window === "undefined" ? "http://localhost:3002/v1" : "/api/learning"),
  credentials: "same-origin",
  cache: "no-store",
});

export function learningHomeResourceKey(
  userId: string,
  classId?: string | null,
  cycleId?: string | null,
): string {
  return `${userId}:learning-home:${classId || "auto"}:${cycleId || "auto"}`;
}

interface LegacyProgressArticle {
  id?: string;
  articleId?: string;
  title?: string;
  status?: string;
  completed?: boolean;
  minutes?: number;
}

interface LegacyProgressPayload {
  selectedClassId?: string | null;
  selectedCycleId?: string | null;
  classId?: string | null;
  cycleId?: string | null;
  bookTitle?: string | null;
  bookCode?: string | null;
  percent?: number;
  completedCount?: number;
  totalCount?: number;
  articles?: LegacyProgressArticle[];
  weeks?: Array<{
    week: number;
    taught?: boolean;
    taughtDays?: number[];
    parts?: Array<{ part: "book" | "decodable" | "song"; completed: boolean }>;
  }>;
}

function mapLegacyEnrollmentToSummary(item: Enrollment): LearningHomeClassSummary {
  const isStorytime = Boolean(item.bookCode && isStorytimeBook(item.bookCode));
  return {
    classId: item.id ?? "",
    name: item.name,
    status: item.status,
    tutorName: item.tutorName,
    nextSession: item.nextSession,
    bookId: item.cycleId ?? item.id ?? "",
    bookName: item.bookName,
    bookCode: item.bookCode ?? null,
    seriesCefr: item.seriesCefr ?? "",
    isStorytime,
    isLive: Boolean(item.isLive),
    progressPercent: Math.max(0, Math.min(100, Math.round(item.progress ?? 0))),
    activeCycleId: item.cycleId ?? null,
    cycles: item.cycleId
      ? [
          {
            id: item.cycleId,
            title: item.bookName ?? item.name,
            bookCode: item.bookCode ?? null,
            cefr: item.seriesCefr ?? "",
            sequence: 1,
            status: "OPEN",
            hasAccess: !isPendingPayment(item.status),
            completedCount: 0,
            totalCount: 0,
            percent: Math.max(0, Math.min(100, Math.round(item.progress ?? 0))),
            isComplete: (item.progress ?? 0) >= 100,
            isStorytime,
          },
        ]
      : [],
  };
}

function mapLegacyPending(item: Enrollment): LearningHomePendingPayment {
  return {
    classId: item.id ?? "",
    cycleId: item.cycleId ?? null,
    name: item.name,
    status: item.status,
    tutorName: item.tutorName,
    nextSession: item.nextSession,
    bookName: item.bookName,
    bookCode: item.bookCode ?? null,
    seriesCefr: item.seriesCefr ?? "",
    priceThb: item.price ?? 0,
  };
}

function buildFallbackNodes(
  primary: LearningHomeClassSummary | null,
  progress: LegacyProgressPayload | null,
): AdventurePathNode[] {
  if (!primary) return [];

  if (primary.isStorytime) {
    const serverWeeks = new Map((progress?.weeks ?? []).map((w) => [w.week, w]));
    const nodes: AdventurePathNode[] = [];
    for (let week = 1; week <= 7; week += 1) {
      const data = serverWeeks.get(week);
      const parts = data?.parts ?? [
        { part: "book" as const, completed: false },
        { part: "decodable" as const, completed: false },
        { part: "song" as const, completed: false },
      ];
      const allDone = parts.length > 0 && parts.every((p) => p.completed);
      const isCurrent = !allDone && !nodes.some((n) => n.state === "current");
      nodes.push({
        nodeId: `st-week-${week}`,
        kind: "storytime_week",
        order: week,
        title: `สัปดาห์ที่ ${week}`,
        state: allDone ? "done" : isCurrent ? "current" : "available",
        isMilestone: week === 4,
        href: `/classes/${encodeURIComponent(primary.classId)}?cycleId=${encodeURIComponent(primary.activeCycleId ?? "")}#storytime-activities`,
        week,
        taught: Boolean(data?.taught),
        taughtDays: data?.taughtDays ?? [],
        launchable: true,
        storytimeParts: parts,
      });
    }
    nodes.push({
      nodeId: "st-week-8",
      kind: "storytime_review",
      order: 8,
      title: "สัปดาห์ทบทวน",
      state: nodes.every((n) => n.state === "done") ? "current" : "available",
      isMilestone: true,
      href: `/classes/${encodeURIComponent(primary.classId)}?cycleId=${encodeURIComponent(primary.activeCycleId ?? "")}#storytime-activities`,
      week: 8,
      launchable: true,
    });
    return nodes;
  }

  const articles = progress?.articles ?? [];
  if (articles.length > 0) {
    let foundCurrent = false;
    return articles.map((art, index) => {
      const articleId = art.articleId ?? art.id ?? `art-${index + 1}`;
      const done = art.completed === true || art.status === "done" || art.status === "COMPLETED";
      let state: AdventurePathNode["state"] = "locked";
      if (done) {
        state = "done";
      } else if (!foundCurrent) {
        state = "current";
        foundCurrent = true;
      }
      const isHalf = articles.length >= 4 && index + 1 === Math.ceil(articles.length / 2);
      const isLast = index + 1 === articles.length;
      return {
        nodeId: articleId,
        kind: "article",
        order: index + 1,
        title: art.title || `บทที่ ${index + 1}`,
        state,
        isMilestone: isHalf || isLast,
        href: `/student/read/${encodeURIComponent(articleId)}`,
        articleId,
        minutes: art.minutes ?? null,
      };
    });
  }

  return [
    {
      nodeId: `${primary.classId}-lesson-1`,
      kind: "article",
      order: 1,
      title: primary.bookName || primary.name,
      state: primary.progressPercent >= 100 ? "done" : "current",
      isMilestone: true,
      href: primary.isLive ? `/lesson/${encodeURIComponent(primary.classId)}` : `/classes/${encodeURIComponent(primary.classId)}`,
    },
  ];
}

/** Build a StudentLearningHome shape from legacy dashboard/summary + student/progress. */
export function buildLearningHomeFallback(
  summary: DashboardSummary,
  progress: LegacyProgressPayload | null,
  params?: StudentLearningHomeParams,
): StudentLearningHome {
  const { active, pending } = groupEnrollments(summary);
  const classes = active.filter((c) => Boolean(c.id)).map(mapLegacyEnrollmentToSummary);
  const liveFirst =
    (params?.classId ? classes.find((c) => c.classId === params.classId) : undefined) ??
    classes.find((c) => c.isLive) ??
    classes[0] ??
    null;

  const nodes = buildFallbackNodes(liveFirst, progress);
  const completedCount =
    progress?.completedCount ??
    nodes.filter((n) => n.state === "done").length;
  const totalCount =
    progress?.totalCount ??
    nodes.length;
  const percent =
    progress?.percent ??
    liveFirst?.progressPercent ??
    (totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0);

  const earnedBadges: StudentLearningHome["rewards"]["badges"] = [];
  if (completedCount >= 1) earnedBadges.push({ code: "FIRST_STEP", unlockedAt: null });
  if (percent >= 50 && totalCount > 0) earnedBadges.push({ code: "HALFWAY_EXPLORER", unlockedAt: null });
  if (percent >= 100 && totalCount > 0) earnedBadges.push({ code: "BOOK_FINISHER", unlockedAt: null });
  if ((summary.weekStreak ?? 0) >= 3) earnedBadges.push({ code: "STEADY_READER", unlockedAt: null });
  if ((summary.todayHistory?.length ?? 0) >= 1) earnedBadges.push({ code: "LIVE_STAR", unlockedAt: null });

  return {
    generatedAt: new Date().toISOString(),
    activeEnrollments: summary.activeEnrollments ?? active.length,
    selectedClassId: liveFirst?.classId ?? null,
    selectedCycleId: liveFirst?.activeCycleId ?? null,
    primaryClass: liveFirst,
    classes,
    pendingPayments: pending.filter((p) => Boolean(p.id)).map(mapLegacyPending),
    adventurePath: {
      classId: liveFirst?.classId ?? null,
      cycleId: liveFirst?.activeCycleId ?? null,
      bookTitle: progress?.bookTitle ?? liveFirst?.bookName ?? liveFirst?.name ?? null,
      bookCode: progress?.bookCode ?? liveFirst?.bookCode ?? null,
      isStorytime: Boolean(liveFirst?.isStorytime),
      completedCount,
      totalCount,
      percent: Math.max(0, Math.min(100, percent)),
      nodes,
    },
    voice: {
      enabled: false,
      cycleId: liveFirst?.activeCycleId ?? null,
      totalSeconds: 0,
      unlockedSeconds: 0,
      usedSeconds: 0,
      remainingSeconds: 0,
      completedArticles: completedCount,
      completedSessionsCount: 0,
      activeSession: null,
    },
    rewards: {
      stars: completedCount + (summary.todayHistory?.length ?? 0),
      starsBreakdown: {
        articles: liveFirst?.isStorytime ? 0 : completedCount,
        storytimeParts: liveFirst?.isStorytime ? completedCount : 0,
        liveSessions: summary.todayHistory?.length ?? 0,
        voiceSessions: 0,
      },
      weekStreak: summary.weekStreak ?? 0,
      weeklyActivity: [],
      badges: earnedBadges,
    },
    unreadMessages: summary.unreadMessages ?? 0,
    todayHistory: (summary.todayHistory ?? []) as unknown as Array<Record<string, unknown>>,
  };
}

/**
 * Fetch GET /v1/student/learning-home via @tutor-advantage/api-client.
 * Falls back gracefully to legacy summary + progress endpoints on non-401 failures
 * so older backend environments and legacy mocks continue working seamlessly.
 */
export async function fetchStudentLearningHome(
  params?: Pick<StudentLearningHomeParams, "classId" | "cycleId">,
): Promise<StudentLearningHome> {
  const { historyFrom, historyTo } = getTodayHistoryRange();
  const fullParams: StudentLearningHomeParams = {
    classId: params?.classId,
    cycleId: params?.cycleId,
    historyFrom,
    historyTo,
  };

  try {
    return await learningClient.get<StudentLearningHome>(
      learningEndpoints.studentLearningHome(fullParams),
    );
  } catch (err: unknown) {
    const status = typeof err === "object" && err !== null ? (err as { status?: number }).status : undefined;
    // Propagate auth failures so useCachedResource runs its session retry flow.
    if (status === 401) throw err;

    const summary = (await studentApi.getDashboard({ historyFrom, historyTo })) as DashboardSummary;
    const progress = (await studentApi
      .getStudentProgress(params?.classId, params?.cycleId)
      .catch(() => null)) as LegacyProgressPayload | null;
    return buildLearningHomeFallback(summary, progress, fullParams);
  }
}
