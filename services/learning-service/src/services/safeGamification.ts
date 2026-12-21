import { STORYTIME_UNIT_WEEK_TITLES } from "@tutor-advantage/shared-config";
import { addDays, bangkokDateKey } from "./bangkokTime";

export type StorytimePart = "book" | "decodable" | "song";
export const STORYTIME_PARTS: readonly StorytimePart[] = ["book", "decodable", "song"];
export const STORYTIME_RELEASED_WEEKS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];
export const STORYTIME_TOTAL_PARTS = 21; // 7 published weeks * 3 home activities

export type StudentBadgeCode =
  | "FIRST_STEP"
  | "VOICE_BUDDY"
  | "LIVE_STAR"
  | "TRIO_WEEK"
  | "HALFWAY_EXPLORER"
  | "BOOK_FINISHER"
  | "STEADY_READER"
  | "WEEK8_REVIEWER";

export type AdventurePathNode = {
  nodeId: string;
  kind: "article" | "storytime_week" | "storytime_review";
  order: number;
  title: string;
  state: "done" | "current" | "available" | "locked";
  isMilestone: boolean;
  href: string;
  articleId?: string | null;
  minutes?: number | null;
  assessmentSupported?: boolean;
  assessmentDone?: boolean;
  week?: number | null;
  taughtDays?: number[];
  taught?: boolean;
  launchable?: boolean;
  storytimeParts?: Array<{ part: StorytimePart; completed: boolean }>;
};

export type CycleProgressSummary = {
  id: string;
  isStorytime: boolean;
  completedCount: number;
  totalCount: number;
  percent: number;
  isComplete: boolean;
};

const THAI_WEEKDAY_LABELS = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"] as const;

/** yyyy-MM-dd of the ISO Monday starting the Asia/Bangkok week containing `instant`. */
export function bangkokMondayDateKey(instant: Date): string {
  const dateKey = bangkokDateKey(instant);
  const weekday = new Date(`${dateKey}T00:00:00Z`).getUTCDay(); // 0 = Sun .. 6 = Sat
  const diffToMonday = weekday === 0 ? -6 : 1 - weekday;
  return addDays(dateKey, diffToMonday);
}

/**
 * Consecutive Asia/Bangkok (UTC+7) ISO Monday-start weeks ending this week
 * (or last week while the current week has no event yet).
 */
export function computeBangkokWeekStreak(eventDates: Date[], now: Date): number {
  if (eventDates.length === 0) return 0;
  const activeMondays = new Set<string>();
  for (const date of eventDates) {
    if (date instanceof Date && !Number.isNaN(date.getTime())) {
      activeMondays.add(bangkokMondayDateKey(date));
    }
  }
  const thisMonday = bangkokMondayDateKey(now);
  const lastMonday = addDays(thisMonday, -7);
  let cursor: string;
  if (activeMondays.has(thisMonday)) {
    cursor = thisMonday;
  } else if (activeMondays.has(lastMonday)) {
    cursor = lastMonday;
  } else {
    return 0;
  }

  let streak = 0;
  while (activeMondays.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -7);
  }
  return streak;
}

/** Builds Mon..Sun weekly activity for the current Asia/Bangkok calendar week. */
export function buildBangkokWeeklyActivity(
  now: Date,
  minutesByDate: Map<string, number>,
  activeDates: Set<string>,
): Array<{ day: string; minutes: number; active: boolean }> {
  const monday = bangkokMondayDateKey(now);
  return THAI_WEEKDAY_LABELS.map((day, index) => {
    const dateKey = addDays(monday, index);
    const minutes = Math.max(0, Math.round(minutesByDate.get(dateKey) ?? 0));
    return {
      day,
      minutes,
      active: minutes > 0 || activeDates.has(dateKey),
    };
  });
}

function earliestDate(dates: Date[]): string | null {
  let min: number | null = null;
  for (const date of dates) {
    const ms = date.getTime();
    if (Number.isNaN(ms)) continue;
    if (min === null || ms < min) min = ms;
  }
  return min === null ? null : new Date(min).toISOString();
}

export function isStorytimePart(value: string): value is StorytimePart {
  return (STORYTIME_PARTS as readonly string[]).includes(value);
}

/** Computes measured session duration in minutes (capped at 90m, matching getStudentProgress). */
export function measureSessionMinutes(createdAt: Date, updatedAt: Date): number {
  const mins = Math.min(Math.round((updatedAt.getTime() - createdAt.getTime()) / 60000), 90);
  return mins > 0 ? mins : 25;
}

export interface SafeV1RewardsInput {
  now: Date;
  participations: Array<{
    joinedAt: Date;
    score: number;
    session: {
      sessionId: string;
      bookId: string | null;
      articleId: string;
      createdAt: Date;
      updatedAt: Date;
    };
  }>;
  answeredSessionIds: Set<string>;
  assessments: Array<{
    classBookCycleId: string;
    articleId: string;
    submittedAt: Date | null;
  }>;
  cycleBookIdMap: Map<string, string>;
  storytimeCompletions: Array<{
    cycleId: string;
    week: number;
    part: string;
    completedAt: Date;
  }>;
  voiceSessions: Array<{
    consumedSeconds: number;
    startedAt: Date | null;
    createdAt: Date;
  }>;
  cycleSummaries: CycleProgressSummary[];
}

export function computeSafeV1Rewards(input: SafeV1RewardsInput) {
  const { now, participations, answeredSessionIds, assessments, cycleBookIdMap, storytimeCompletions, voiceSessions, cycleSummaries } = input;

  const articleCompletionDates = new Map<string, Date>();
  const recordArticleCompletion = (key: string, when: Date) => {
    const existing = articleCompletionDates.get(key);
    if (!existing || when.getTime() < existing.getTime()) {
      articleCompletionDates.set(key, when);
    }
  };

  const streakDates: Date[] = [];
  const minutesByDate = new Map<string, number>();
  const activeDates = new Set<string>();
  const countedSessionDurations = new Set<string>();
  const liveBonusSessions = new Map<string, Date>();

  for (const p of participations) {
    const eventAt = p.joinedAt || p.session.createdAt;
    streakDates.push(eventAt);
    const dayKey = bangkokDateKey(eventAt);
    activeDates.add(dayKey);

    if (!countedSessionDurations.has(p.session.sessionId)) {
      countedSessionDurations.add(p.session.sessionId);
      const mins = measureSessionMinutes(p.session.createdAt, p.session.updatedAt);
      minutesByDate.set(dayKey, (minutesByDate.get(dayKey) ?? 0) + mins);
    }

    const articleKey = `${p.session.bookId || "legacy"}:${p.session.articleId}`;
    recordArticleCompletion(articleKey, eventAt);

    if ((p.score ?? 0) > 0 || answeredSessionIds.has(p.session.sessionId)) {
      const prev = liveBonusSessions.get(p.session.sessionId);
      if (!prev || eventAt.getTime() < prev.getTime()) {
        liveBonusSessions.set(p.session.sessionId, eventAt);
      }
    }
  }

  for (const attempt of assessments) {
    if (!attempt.submittedAt) continue;
    streakDates.push(attempt.submittedAt);
    activeDates.add(bangkokDateKey(attempt.submittedAt));
    const resolvedBookId = cycleBookIdMap.get(attempt.classBookCycleId) ?? attempt.classBookCycleId;
    recordArticleCompletion(`${resolvedBookId}:${attempt.articleId}`, attempt.submittedAt);
  }

  // Distinct Storytime (cycleId, week, part) for released weeks 1..7.
  const distinctStorytime = new Map<string, { cycleId: string; week: number; part: StorytimePart; completedAt: Date }>();
  for (const row of storytimeCompletions) {
    streakDates.push(row.completedAt);
    activeDates.add(bangkokDateKey(row.completedAt));
    if (row.week < 1 || row.week > 7 || !isStorytimePart(row.part)) continue;
    const key = `${row.cycleId}:${row.week}:${row.part}`;
    const existing = distinctStorytime.get(key);
    if (!existing || row.completedAt.getTime() < existing.completedAt.getTime()) {
      distinctStorytime.set(key, {
        cycleId: row.cycleId,
        week: row.week,
        part: row.part,
        completedAt: row.completedAt,
      });
    }
  }

  const qualifyingVoiceDates: Date[] = [];
  for (const session of voiceSessions) {
    if (session.startedAt) {
      streakDates.push(session.startedAt);
      const dayKey = bangkokDateKey(session.startedAt);
      activeDates.add(dayKey);
      if (session.consumedSeconds > 0) {
        minutesByDate.set(dayKey, (minutesByDate.get(dayKey) ?? 0) + Math.ceil(session.consumedSeconds / 60));
      }
    }
    if (session.consumedSeconds >= 30) {
      qualifyingVoiceDates.push(session.startedAt ?? session.createdAt);
    }
  }

  const articlesStars = articleCompletionDates.size;
  const storytimePartsStars = distinctStorytime.size;
  const liveSessionsStars = liveBonusSessions.size;
  const voiceSessionsStars = qualifyingVoiceDates.length;
  const stars = articlesStars + storytimePartsStars + liveSessionsStars + voiceSessionsStars;

  const weekStreak = computeBangkokWeekStreak(streakDates, now);
  const weeklyActivity = buildBangkokWeeklyActivity(now, minutesByDate, activeDates);

  // Badge derivation (strictly unlocked shelf — zero fake/locked-shaming).
  const badges: Array<{ code: StudentBadgeCode; unlockedAt: string | null }> = [];

  if (articlesStars + storytimePartsStars >= 1) {
    const firstDates = [
      ...articleCompletionDates.values(),
      ...Array.from(distinctStorytime.values(), (row) => row.completedAt),
    ];
    badges.push({ code: "FIRST_STEP", unlockedAt: earliestDate(firstDates) });
  }

  if (voiceSessionsStars >= 1) {
    badges.push({ code: "VOICE_BUDDY", unlockedAt: earliestDate(qualifyingVoiceDates) });
  }

  if (liveSessionsStars >= 1) {
    badges.push({ code: "LIVE_STAR", unlockedAt: earliestDate([...liveBonusSessions.values()]) });
  }

  // TRIO_WEEK: >= 1 Storytime week with all 3 parts completed.
  const partsByCycleWeek = new Map<string, Map<StorytimePart, Date>>();
  const datesByStorytimeCycle = new Map<string, Date[]>();
  for (const row of distinctStorytime.values()) {
    const cwKey = `${row.cycleId}:${row.week}`;
    const parts = partsByCycleWeek.get(cwKey) ?? new Map<StorytimePart, Date>();
    parts.set(row.part, row.completedAt);
    partsByCycleWeek.set(cwKey, parts);

    const cycleDates = datesByStorytimeCycle.get(row.cycleId) ?? [];
    cycleDates.push(row.completedAt);
    datesByStorytimeCycle.set(row.cycleId, cycleDates);
  }

  const trioCompletionDates: Date[] = [];
  for (const parts of partsByCycleWeek.values()) {
    if (parts.size === 3) {
      const latestMs = Math.max(...Array.from(parts.values(), (d) => d.getTime()));
      trioCompletionDates.push(new Date(latestMs));
    }
  }
  if (trioCompletionDates.length > 0) {
    badges.push({ code: "TRIO_WEEK", unlockedAt: earliestDate(trioCompletionDates) });
  }

  if (cycleSummaries.some((cycle) => cycle.totalCount > 0 && cycle.percent >= 50)) {
    badges.push({ code: "HALFWAY_EXPLORER", unlockedAt: null });
  }

  if (cycleSummaries.some((cycle) => cycle.isComplete)) {
    badges.push({ code: "BOOK_FINISHER", unlockedAt: null });
  }

  if (weekStreak >= 3) {
    badges.push({ code: "STEADY_READER", unlockedAt: null });
  }

  // WEEK8_REVIEWER: all 7 published Storytime weeks completed (21/21 distinct parts).
  const week8Dates: Date[] = [];
  for (const cycleDates of datesByStorytimeCycle.values()) {
    if (cycleDates.length >= STORYTIME_TOTAL_PARTS) {
      const sorted = [...cycleDates].sort((a, b) => a.getTime() - b.getTime());
      week8Dates.push(sorted[STORYTIME_TOTAL_PARTS - 1]!);
    }
  }
  if (week8Dates.length > 0) {
    badges.push({ code: "WEEK8_REVIEWER", unlockedAt: earliestDate(week8Dates) });
  }

  return {
    stars,
    starsBreakdown: {
      articles: articlesStars,
      storytimeParts: storytimePartsStars,
      liveSessions: liveSessionsStars,
      voiceSessions: voiceSessionsStars,
    },
    weekStreak,
    weeklyActivity,
    badges,
  };
}

export function buildRegularAdventurePathNodes(params: {
  orderedArticles: Array<{ articleId: string; title: string }>;
  completedArticleIds: Set<string>;
  articleMinutes: Map<string, number>;
  supportedAssessmentArticleIds: Set<string>;
  submittedAssessmentArticleIds: Set<string>;
}): AdventurePathNode[] {
  const {
    orderedArticles,
    completedArticleIds,
    articleMinutes,
    supportedAssessmentArticleIds,
    submittedAssessmentArticleIds,
  } = params;
  const totalCount = orderedArticles.length;
  const halfwayOrder = totalCount >= 4 ? Math.ceil(totalCount / 2) : -1;
  let assignedCurrent = false;

  return orderedArticles.map((article, idx) => {
    const order = idx + 1;
    const isDone = completedArticleIds.has(article.articleId);
    let state: AdventurePathNode["state"];
    if (isDone) {
      state = "done";
    } else if (!assignedCurrent) {
      state = "current";
      assignedCurrent = true;
    } else {
      state = "locked";
    }
    const isMilestone = order === totalCount || order === halfwayOrder || order % 5 === 0;
    return {
      nodeId: `article:${article.articleId}`,
      kind: "article",
      order,
      title: article.title || "Untitled",
      state,
      isMilestone,
      href: `/student/read/${encodeURIComponent(article.articleId)}`,
      articleId: article.articleId,
      minutes: isDone ? (articleMinutes.get(article.articleId) ?? null) : null,
      assessmentSupported: supportedAssessmentArticleIds.has(article.articleId),
      assessmentDone: submittedAssessmentArticleIds.has(article.articleId),
    };
  });
}

export function buildStorytimeAdventurePathNodes(params: {
  classId: string;
  cycleId: string | null;
  completedPartsByWeek: Map<number, Set<StorytimePart>>;
  taughtDaysByWeek: Map<number, Set<number>>;
  launchable: boolean;
}): { nodes: AdventurePathNode[]; completedCount: number; totalCount: number; percent: number } {
  const { classId, cycleId, completedPartsByWeek, taughtDaysByWeek, launchable } = params;
  const baseHref = cycleId
    ? `/classes/${encodeURIComponent(classId)}?cycleId=${encodeURIComponent(cycleId)}#storytime-activities`
    : `/classes/${encodeURIComponent(classId)}#storytime-activities`;

  let completedCount = 0;
  let assignedCurrent = false;
  const nodes: AdventurePathNode[] = [];

  for (const week of STORYTIME_RELEASED_WEEKS) {
    const completedSet = completedPartsByWeek.get(week) ?? new Set<StorytimePart>();
    const storytimeParts = STORYTIME_PARTS.map((part) => ({
      part,
      completed: completedSet.has(part),
    }));
    const weekCompleted = storytimeParts.filter((p) => p.completed).length;
    completedCount += weekCompleted;

    const taughtDays = Array.from(taughtDaysByWeek.get(week) ?? new Set<number>()).sort((a, b) => a - b);
    const taught = taughtDays.length === 5;

    let state: AdventurePathNode["state"];
    if (weekCompleted === 3) {
      state = "done";
    } else if (!assignedCurrent && launchable) {
      state = "current";
      assignedCurrent = true;
    } else if (!launchable) {
      state = "locked";
    } else {
      state = "available";
    }

    nodes.push({
      nodeId: `storytime:w${week}`,
      kind: "storytime_week",
      order: week,
      title: STORYTIME_UNIT_WEEK_TITLES[week - 1] ?? `Week ${week}`,
      state,
      isMilestone: week === 4 || week === 7,
      href: baseHref,
      week,
      taughtDays,
      taught,
      launchable,
      storytimeParts,
    });
  }

  const week8TaughtDays = Array.from(taughtDaysByWeek.get(8) ?? new Set<number>()).sort((a, b) => a - b);
  const week8Taught = week8TaughtDays.length === 5;
  nodes.push({
    nodeId: "storytime:w8-review",
    kind: "storytime_review",
    order: 8,
    title: STORYTIME_UNIT_WEEK_TITLES[7],
    state: week8Taught || completedCount >= STORYTIME_TOTAL_PARTS ? "done" : launchable ? "available" : "locked",
    isMilestone: true,
    href: baseHref,
    week: 8,
    taughtDays: week8TaughtDays,
    taught: week8Taught,
    launchable,
  });

  return {
    nodes,
    completedCount,
    totalCount: STORYTIME_TOTAL_PARTS,
    percent: Math.min(100, Math.round((completedCount / STORYTIME_TOTAL_PARTS) * 100)),
  };
}
