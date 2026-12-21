/**
 * Pure view-model helpers for the v2 Practice Playground (`/practice`).
 *
 * Uses relative imports (plus `@tutor-advantage/shared-config/dist/*` matching
 * `lib/enrollmentStatus.ts`) and zero React / "@/..." imports so root Vitest
 * runs cleanly across timezones.
 *
 * Mirrors `StudentLearningHome` (`packages/api-client/src/types/learningHome.ts`)
 * structurally and provides a graceful legacy fallback when
 * `GET /v1/student/learning-home` is unavailable.
 */

import { isStorytimeBook } from "@tutor-advantage/shared-config/dist/storytimeCatalog";
import {
  LIVE_LESSON_GAMES,
  PLAYABLE_LIVE_LESSON_GAME_IDS,
  type LiveLessonGame,
  type LiveLessonGameCategory,
} from "../../../lib/liveLessonGames";

/* ─── Structural API contracts ───────────────────────────────────────────── */

export type StorytimePart = "book" | "decodable" | "song";
export type StorytimeAction = StorytimePart | "review";

export const STORYTIME_PARTS: readonly StorytimePart[] = ["book", "decodable", "song"] as const;

export const STORYTIME_PART_LABELS: Record<StorytimePart, string> = {
  book: "ฟังนิทาน",
  decodable: "ฝึกผสมเสียง",
  song: "ร้องเพลง",
};

export interface PracticeWeeklyActivityDay {
  day: string;
  minutes: number;
  active: boolean;
}

export interface PracticeVoiceSummary {
  enabled: boolean;
  cycleId: string | null;
  totalSeconds: number;
  unlockedSeconds: number;
  usedSeconds: number;
  remainingSeconds: number;
  completedArticles: number;
  completedSessionsCount: number;
  activeSession: {
    sessionId: string;
    expiresAt: string;
    articleId: string;
    classBookCycleId: string;
  } | null;
}

export interface PracticeAdventureNode {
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
}

export interface PracticeAdventurePath {
  classId: string | null;
  cycleId: string | null;
  bookTitle: string | null;
  bookCode: string | null;
  isStorytime: boolean;
  completedCount: number;
  totalCount: number;
  percent: number;
  nodes: PracticeAdventureNode[];
}

export interface PracticeClassSummary {
  classId: string;
  name: string;
  status: string;
  tutorName: string;
  nextSession: string;
  bookId: string;
  bookName: string | null;
  bookCode: string | null;
  seriesCefr: string;
  isStorytime: boolean;
  isLive: boolean;
  liveArticleId?: string | null;
  livePhase?: number | null;
  progressPercent: number;
  activeCycleId: string | null;
  cycles: Array<{
    id: string;
    title: string;
    bookCode: string | null;
    cefr: string;
    sequence: number;
    status: string;
    hasAccess: boolean;
    completedCount: number;
    totalCount: number;
    percent: number;
    isComplete: boolean;
    isStorytime: boolean;
  }>;
}

export interface PracticeLearningHome {
  generatedAt: string;
  activeEnrollments: number;
  selectedClassId: string | null;
  selectedCycleId: string | null;
  primaryClass: PracticeClassSummary | null;
  classes: PracticeClassSummary[];
  pendingPayments: Array<{
    classId: string;
    cycleId?: string | null;
    name: string;
    status: string;
  }>;
  adventurePath: PracticeAdventurePath;
  voice: PracticeVoiceSummary;
  rewards: {
    stars: number;
    weekStreak: number;
    weeklyActivity: PracticeWeeklyActivityDay[];
  };
  unreadMessages: number;
  todayHistory: Array<Record<string, unknown>>;
}

export interface LegacyDashboardInput {
  unreadMessages?: number;
  weekStreak?: number;
  activeEnrollments?: number;
  recentClasses?: Array<{
    id?: string;
    cycleId?: string;
    name: string;
    tutorName: string;
    status: string;
    nextSession: string;
    progress: number;
    bookName: string | null;
    bookCode?: string | null;
    seriesCefr: string | null;
    isLive?: boolean;
  }>;
  todayHistory?: Array<Record<string, unknown>>;
}

export interface LegacyProgressInput {
  selectedClassId?: string | null;
  selectedBookCycleId?: string | null;
  stats?: {
    weekStreak?: number;
    articlesRead?: number;
    totalArticles?: number;
    totalMinutes?: number;
  };
  weeklyActivity?: PracticeWeeklyActivityDay[];
  articles?: Array<{
    id: string;
    no: number;
    title: string;
    minutes: number;
    done: boolean;
  }>;
}

export interface StorytimeOutlineInput {
  classId: string;
  cycleId: string;
  role: "student" | "tutor";
  currentWeek?: number | null;
  weeks: Array<{
    week: number;
    title: string;
    kind: "teach" | "review";
    launchable: boolean;
    taughtDays: number[];
    completedParts: StorytimePart[];
    reviewWeeks: number[];
  }>;
}

/* ─── Derived view models ────────────────────────────────────────────────── */

export const WEEKLY_GOAL_DAYS = 3;

export const DEFAULT_WEEKLY_LABELS = ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."] as const;

export const ENCOURAGING_ZERO_WEEK_COPY = "สัปดาห์นี้เริ่มจาก 1 กิจกรรมสั้นๆ ได้เลย";

export interface WeeklyBarItem extends PracticeWeeklyActivityDay {
  /** Ratio [0..1] for GPU `transform: scaleY(barRatio)` (minimum stub when 0). */
  barRatio: number;
}

export interface WeeklyGoalModel {
  targetDays: number;
  activeDays: number;
  totalMinutes: number;
  todayHistoryCount: number;
  /** Ring progress ratio [0..1]. */
  ringRatio: number;
  isGoalMet: boolean;
  isEmpty: boolean;
  weekStreak: number;
  encouragement: string;
  bars: WeeklyBarItem[];
}

export type VoiceCoachStatus =
  | "active-session"
  | "ready"
  | "ready-no-article"
  | "quota-empty"
  | "locked";

export interface VoiceCoachModel {
  status: VoiceCoachStatus;
  enabled: boolean;
  cycleId: string | null;
  articleId: string | null;
  articleTitle: string | null;
  totalSeconds: number;
  unlockedSeconds: number;
  usedSeconds: number;
  remainingSeconds: number;
  completedArticles: number;
  completedSessionsCount: number;
  /** Friendly Thai duration string (e.g. "5 นาที 30 วินาที"). */
  remainingLabel: string;
  /** Compact tabular clock string (e.g. "5:30"). */
  remainingClock: string;
  /** Launch URL to `/voice-practice` when launchable, else null. */
  href: string | null;
  /** Calm Thai explanation when locked or quota-empty. */
  note: string;
}

export interface StorytimeClassRef {
  classId: string;
  cycleId: string;
  className: string;
  bookName: string | null;
}

export interface StorytimeWeekEntry {
  week: number;
  title: string;
  kind: "teach" | "review";
  launchable: boolean;
  taughtDays: number[];
  completedParts: StorytimePart[];
}

export interface StorytimePracticeModel {
  classId: string;
  cycleId: string;
  className: string;
  activeWeek: StorytimeWeekEntry | null;
  primaryAction: StorytimeAction;
  completedActivities: number;
  totalActivities: number;
  hasReviewWeek: boolean;
  reviewWeekNumber: number;
  allWeeksHref: string;
}

export interface ArcadeGameGroup {
  category: LiveLessonGameCategory;
  title: string;
  subtitle: string;
  games: LiveLessonGame[];
}

export interface ArcadeSectionModel {
  groups: ArcadeGameGroup[];
  totalPlayableCount: number;
  liveClassId: string | null;
  liveClassName: string | null;
  actionHref: string;
  actionLabel: string;
}

export interface PracticeModel {
  source: "home" | "legacy" | "empty";
  weeklyGoal: WeeklyGoalModel;
  voice: VoiceCoachModel;
  storytimeClass: StorytimeClassRef | null;
  storytimeFromPath: StorytimePracticeModel | null;
  arcade: ArcadeSectionModel;
}

/* ─── Formatting helpers ─────────────────────────────────────────────────── */

/** Friendly Thai minutes/seconds string for kids (no decimal clutter). */
export function formatVoiceTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0 && secs === 0) return "0 นาที";
  if (mins === 0) return `${secs} วินาที`;
  if (secs === 0) return `${mins} นาที`;
  return `${mins} นาที ${secs} วินาที`;
}

/** Compact tabular clock string (`m:ss`). */
export function formatVoiceShortClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** Build `/voice-practice` URL with encoded query params (`encodeURIComponent` matching `progressModel.ts`). */
export function buildVoicePracticeHref(cycleId?: string | null, articleId?: string | null): string {
  const parts: string[] = [];
  if (cycleId) parts.push(`cycleId=${encodeURIComponent(cycleId)}`);
  if (articleId) parts.push(`articleId=${encodeURIComponent(articleId)}`);
  return parts.length > 0 ? `/voice-practice?${parts.join("&")}` : "/voice-practice";
}

function isPendingStatus(status: string | null | undefined): boolean {
  const s = (status ?? "").toLowerCase();
  return (
    s.includes("pending") ||
    s === "awaiting_payment" ||
    s === "unpaid" ||
    s === "payment_required"
  );
}

/* ─── Weekly Goal derivation ─────────────────────────────────────────────── */

export function buildWeeklyGoalModel(
  weeklyActivity: PracticeWeeklyActivityDay[] | undefined,
  todayHistory: Array<Record<string, unknown>> | undefined,
  weekStreak: number = 0,
): WeeklyGoalModel {
  const days: PracticeWeeklyActivityDay[] =
    weeklyActivity && weeklyActivity.length > 0
      ? weeklyActivity.slice(0, 7).map((entry) => ({
          day: entry.day,
          minutes: Math.max(0, Math.round(Number.isFinite(entry.minutes) ? entry.minutes : 0)),
          active: Boolean(entry.active || entry.minutes > 0),
        }))
      : DEFAULT_WEEKLY_LABELS.map((day) => ({ day, minutes: 0, active: false }));

  const historyCount = Array.isArray(todayHistory) ? todayHistory.length : 0;
  const activeDaysFromBars = days.filter((d) => d.active).length;
  const activeDays = Math.min(7, activeDaysFromBars > 0 ? activeDaysFromBars : historyCount > 0 ? 1 : 0);
  const totalMinutes = days.reduce((sum, d) => sum + d.minutes, 0);
  const maxMinutes = Math.max(...days.map((d) => d.minutes), 1);
  const safeStreak = Math.max(0, Math.floor(weekStreak));
  const isGoalMet = activeDays >= WEEKLY_GOAL_DAYS;
  const isEmpty = activeDays === 0 && totalMinutes === 0;

  let encouragement: string;
  if (isEmpty) {
    encouragement = ENCOURAGING_ZERO_WEEK_COPY;
  } else if (isGoalMet) {
    encouragement = `ครบเป้าสัปดาห์นี้แล้ว (${activeDays} วัน) ฝึกเพิ่มตามสบายเลย`;
  } else {
    const remaining = WEEKLY_GOAL_DAYS - activeDays;
    encouragement = `ฝึกไปแล้ว ${activeDays} วัน เหลืออีก ${remaining} วันก็ครบเป้าสัปดาห์นี้`;
  }

  return {
    targetDays: WEEKLY_GOAL_DAYS,
    activeDays,
    totalMinutes,
    todayHistoryCount: historyCount,
    ringRatio: Math.min(1, activeDays / WEEKLY_GOAL_DAYS),
    isGoalMet,
    isEmpty,
    weekStreak: safeStreak,
    encouragement,
    bars: days.map((d) => ({
      ...d,
      barRatio: d.minutes > 0 ? Math.max(0.14, d.minutes / maxMinutes) : 0.08,
    })),
  };
}

/* ─── Voice Coach derivation ─────────────────────────────────────────────── */

function pickArticleFromNodes(
  nodes: PracticeAdventureNode[],
): { articleId: string; title: string } | null {
  const articleNodes = nodes.filter((n) => n.kind === "article" && Boolean(n.articleId));
  const preferred =
    articleNodes.find((n) => n.state === "current") ??
    articleNodes.find((n) => n.state === "done") ??
    articleNodes.find((n) => n.state === "available") ??
    articleNodes[0];

  if (!preferred?.articleId) return null;
  return { articleId: preferred.articleId, title: preferred.title };
}

export function buildVoiceCoachModel(
  voice: PracticeVoiceSummary | null | undefined,
  adventurePath: PracticeAdventurePath | null | undefined,
): VoiceCoachModel {
  const enabled = Boolean(voice?.enabled);
  const totalSeconds = Math.max(0, Math.floor(voice?.totalSeconds ?? 0));
  const unlockedSeconds = Math.max(0, Math.floor(voice?.unlockedSeconds ?? 0));
  const usedSeconds = Math.max(0, Math.floor(voice?.usedSeconds ?? 0));
  const remainingSeconds = Math.max(0, Math.floor(voice?.remainingSeconds ?? 0));
  const completedArticles = Math.max(0, Math.floor(voice?.completedArticles ?? 0));
  const completedSessionsCount = Math.max(0, Math.floor(voice?.completedSessionsCount ?? 0));

  const activeSession = voice?.activeSession ?? null;
  const fallbackCycleId =
    !adventurePath?.isStorytime && adventurePath?.cycleId ? adventurePath.cycleId : null;
  const cycleId = activeSession?.classBookCycleId ?? voice?.cycleId ?? fallbackCycleId;
  const pickedArticle = adventurePath ? pickArticleFromNodes(adventurePath.nodes) : null;
  const articleId = activeSession?.articleId ?? pickedArticle?.articleId ?? null;
  const articleTitle =
    pickedArticle && pickedArticle.articleId === articleId ? pickedArticle.title : null;

  let status: VoiceCoachStatus;
  let href: string | null = null;
  let note: string;

  if (activeSession) {
    status = "active-session";
    href = buildVoicePracticeHref(activeSession.classBookCycleId, activeSession.articleId);
    note = "มีบทสนทนาที่ค้างอยู่ กลับไปคุยกับรีดี้ต่อได้เลย";
  } else if (!enabled) {
    status = "locked";
    href = null;
    note = completedArticles === 0
      ? "เรียนบทแรกในคลาสให้จบก่อนนะ แล้วเวลาฝึกพูดกับรีดี้จะเปิดให้ใช้งาน"
      : "คลาสนี้ยังไม่เปิดใช้งานฝึกพูดกับรีดี้ ลองดูบทเรียนอื่นๆ ในหน้าเรียนได้เลย";
  } else if (remainingSeconds <= 0) {
    status = "quota-empty";
    href = null;
    note =
      unlockedSeconds === 0 && completedArticles === 0
        ? "เรียนบทแรกให้จบก่อนนะ แล้วเวลาฝึกพูดกับรีดี้จะค่อยๆ ปลดล็อกให้"
        : "เวลาฝึกพูดของเล่มนี้ใช้ครบแล้ว ไว้มาฝึกต่อกันในเล่มถัดไปนะ";
  } else if (cycleId && articleId) {
    status = "ready";
    href = buildVoicePracticeHref(cycleId, articleId);
    note = articleTitle
      ? `พร้อมชวนคุยทบทวนเรื่อง "${articleTitle}" ได้เลย`
      : "แตะปุ่มด้านล่างเพื่อเริ่มฝึกพูดภาษาอังกฤษกับรีดี้ได้เลย";
  } else {
    status = "ready-no-article";
    href = buildVoicePracticeHref(cycleId, null);
    note = "เลือกบทเรียนที่อยากทบทวน แล้วเริ่มฝึกพูดกับรีดี้ได้เลย";
  }

  return {
    status,
    enabled,
    cycleId,
    articleId,
    articleTitle,
    totalSeconds,
    unlockedSeconds,
    usedSeconds,
    remainingSeconds,
    completedArticles,
    completedSessionsCount,
    remainingLabel: formatVoiceTime(remainingSeconds),
    remainingClock: formatVoiceShortClock(remainingSeconds),
    href,
    note,
  };
}

/* ─── Storytime Practice derivation ──────────────────────────────────────── */

export function findStorytimeClassFromHome(home: PracticeLearningHome): StorytimeClassRef | null {
  const candidates: PracticeClassSummary[] = [];
  if (home.primaryClass) candidates.push(home.primaryClass);
  for (const item of home.classes) {
    if (!candidates.some((c) => c.classId === item.classId)) candidates.push(item);
  }

  for (const cls of candidates) {
    if (isPendingStatus(cls.status)) continue;
    const accessibleStorytimeCycle = cls.cycles.find(
      (cy) => cy.hasAccess && (cy.isStorytime || isStorytimeBook(cy.bookCode)),
    );
    if (accessibleStorytimeCycle) {
      return {
        classId: cls.classId,
        cycleId: accessibleStorytimeCycle.id,
        className: cls.name,
        bookName: accessibleStorytimeCycle.title || cls.bookName,
      };
    }
    if ((cls.isStorytime || isStorytimeBook(cls.bookCode)) && cls.activeCycleId) {
      return {
        classId: cls.classId,
        cycleId: cls.activeCycleId,
        className: cls.name,
        bookName: cls.bookName,
      };
    }
  }
  return null;
}

function chooseActiveStorytimeWeek(
  weeks: StorytimeWeekEntry[],
  preferredWeek?: number | null,
): StorytimeWeekEntry | null {
  const available = weeks.filter((w) => w.launchable);
  if (available.length === 0) return null;
  if (preferredWeek != null) {
    const match = available.find((w) => w.week === preferredWeek);
    if (match) return match;
  }
  return (
    available.find((w) => w.kind === "teach" && w.completedParts.length < STORYTIME_PARTS.length) ??
    available.find((w) => w.kind === "review") ??
    available[0]
  );
}

function resolvePrimaryStorytimeAction(week: StorytimeWeekEntry | null): StorytimeAction {
  if (!week) return "book";
  if (week.kind === "review") return "review";
  return STORYTIME_PARTS.find((part) => !week.completedParts.includes(part)) ?? "book";
}

function buildStorytimeAllWeeksHref(classId: string, cycleId: string): string {
  return `/classes/${encodeURIComponent(classId)}?cycleId=${encodeURIComponent(cycleId)}#storytime-activities`;
}

export function buildStorytimePracticeFromPath(
  path: PracticeAdventurePath,
  classId: string,
  cycleId: string,
  className: string,
): StorytimePracticeModel | null {
  if (!path.isStorytime) return null;
  const weeks: StorytimeWeekEntry[] = path.nodes
    .filter((n) => n.kind === "storytime_week" || n.kind === "storytime_review")
    .map((n, index) => ({
      week: n.week ?? index + 1,
      title: n.title,
      kind: n.kind === "storytime_review" ? "review" : "teach",
      launchable: Boolean(n.launchable ?? n.state !== "locked"),
      taughtDays: n.taughtDays ?? [],
      completedParts: (n.storytimeParts ?? [])
        .filter((p) => p.completed)
        .map((p) => p.part),
    }));

  const currentHint = path.nodes.find((n) => n.state === "current")?.week ?? null;
  const activeWeek = chooseActiveStorytimeWeek(weeks, currentHint);
  if (!activeWeek) return null;

  const teachWeeks = weeks.filter((w) => w.launchable && w.kind === "teach");
  const reviewWeek = weeks.find((w) => w.kind === "review" && w.launchable);

  return {
    classId,
    cycleId,
    className,
    activeWeek,
    primaryAction: resolvePrimaryStorytimeAction(activeWeek),
    completedActivities: teachWeeks.reduce((sum, w) => sum + w.completedParts.length, 0),
    totalActivities: teachWeeks.length * STORYTIME_PARTS.length,
    hasReviewWeek: Boolean(reviewWeek),
    reviewWeekNumber: reviewWeek?.week ?? 8,
    allWeeksHref: buildStorytimeAllWeeksHref(classId, cycleId),
  };
}

export function buildStorytimePracticeFromOutline(
  outline: StorytimeOutlineInput,
  className: string,
): StorytimePracticeModel | null {
  const weeks: StorytimeWeekEntry[] = outline.weeks.map((w) => ({
    week: w.week,
    title: w.title,
    kind: w.kind,
    launchable: w.launchable,
    taughtDays: w.taughtDays,
    completedParts: w.completedParts,
  }));

  const activeWeek = chooseActiveStorytimeWeek(weeks, outline.currentWeek);
  if (!activeWeek) return null;

  const teachWeeks = weeks.filter((w) => w.launchable && w.kind === "teach");
  const reviewWeek = weeks.find((w) => w.kind === "review" && w.launchable);

  return {
    classId: outline.classId,
    cycleId: outline.cycleId,
    className,
    activeWeek,
    primaryAction: resolvePrimaryStorytimeAction(activeWeek),
    completedActivities: teachWeeks.reduce((sum, w) => sum + w.completedParts.length, 0),
    totalActivities: teachWeeks.length * STORYTIME_PARTS.length,
    hasReviewWeek: Boolean(reviewWeek),
    reviewWeekNumber: reviewWeek?.week ?? 8,
    allWeeksHref: buildStorytimeAllWeeksHref(outline.classId, outline.cycleId),
  };
}

/* ─── Arcade & Review derivation (6 untouched playable games) ───────────── */

export function buildArcadeSectionModel(
  liveClass?: { classId: string; name: string } | null,
): ArcadeSectionModel {
  const playableGames = LIVE_LESSON_GAMES.filter((game) =>
    PLAYABLE_LIVE_LESSON_GAME_IDS.has(game.id),
  );
  const vocabulary = playableGames.filter((g) => g.category === "vocabulary");
  const sentence = playableGames.filter((g) => g.category === "sentence");

  const groups: ArcadeGameGroup[] = [
    {
      category: "vocabulary",
      title: "คำศัพท์",
      subtitle: "จับคู่และเลือกความหมายคำศัพท์",
      games: vocabulary,
    },
    {
      category: "sentence",
      title: "เรียงประโยค",
      subtitle: "จัดเรียงคำให้เป็นประโยคที่สมบูรณ์",
      games: sentence,
    },
  ];

  return {
    groups,
    totalPlayableCount: playableGames.length,
    liveClassId: liveClass?.classId ?? null,
    liveClassName: liveClass?.name ?? null,
    actionHref: liveClass ? `/lesson/${encodeURIComponent(liveClass.classId)}` : "/classes",
    actionLabel: liveClass ? "เข้าห้องเรียนสดเลย" : "ไปดูห้องเรียนสดในคลาสเรียน",
  };
}

/* ─── Top-level model builders ───────────────────────────────────────────── */

export function derivePracticeModelFromHome(home: PracticeLearningHome): PracticeModel {
  const storytimeClass = findStorytimeClassFromHome(home);
  const storytimeFromPath =
    storytimeClass &&
    home.adventurePath.isStorytime &&
    home.adventurePath.cycleId === storytimeClass.cycleId
      ? buildStorytimePracticeFromPath(
          home.adventurePath,
          storytimeClass.classId,
          storytimeClass.cycleId,
          storytimeClass.className,
        )
      : null;

  const liveClass =
    home.classes.find((c) => c.isLive && !isPendingStatus(c.status)) ??
    (home.primaryClass?.isLive && !isPendingStatus(home.primaryClass.status)
      ? home.primaryClass
      : null);

  return {
    source: "home",
    weeklyGoal: buildWeeklyGoalModel(
      home.rewards.weeklyActivity,
      home.todayHistory,
      home.rewards.weekStreak,
    ),
    voice: buildVoiceCoachModel(home.voice, home.adventurePath),
    storytimeClass,
    storytimeFromPath,
    arcade: buildArcadeSectionModel(
      liveClass ? { classId: liveClass.classId, name: liveClass.name } : null,
    ),
  };
}

export function derivePracticeModelFromLegacy(
  dashboard: LegacyDashboardInput | null | undefined,
  progress: LegacyProgressInput | null | undefined,
): PracticeModel {
  const weeklyActivity = progress?.weeklyActivity;
  const weekStreak = progress?.stats?.weekStreak ?? dashboard?.weekStreak ?? 0;
  const todayHistory = dashboard?.todayHistory;

  const fallbackClasses = dashboard?.recentClasses ?? [];
  const activeStorytime = fallbackClasses.find(
    (c) => !isPendingStatus(c.status) && Boolean(c.id) && Boolean(c.cycleId) && isStorytimeBook(c.bookCode),
  );
  const storytimeClass: StorytimeClassRef | null =
    activeStorytime && activeStorytime.id && activeStorytime.cycleId
      ? {
          classId: activeStorytime.id,
          cycleId: activeStorytime.cycleId,
          className: activeStorytime.name,
          bookName: activeStorytime.bookName,
        }
      : null;

  const fallbackLive = fallbackClasses.find(
    (c) => c.isLive && !isPendingStatus(c.status) && Boolean(c.id),
  );

  // Legacy endpoints don't return voice quota directly; offer calm launch when an RA cycle & article exist.
  const firstArticle =
    progress?.articles?.find((a) => !a.done) ?? progress?.articles?.[0] ?? null;
  const legacyCycleId = progress?.selectedBookCycleId ?? null;
  const articlesRead = progress?.stats?.articlesRead ?? 0;
  const voice: VoiceCoachModel =
    legacyCycleId && firstArticle
      ? {
          status: "ready-no-article",
          enabled: true,
          cycleId: legacyCycleId,
          articleId: firstArticle.id,
          articleTitle: firstArticle.title,
          totalSeconds: 0,
          unlockedSeconds: 0,
          usedSeconds: 0,
          remainingSeconds: 0,
          completedArticles: articlesRead,
          completedSessionsCount: 0,
          remainingLabel: "เช็กเวลาในหน้าฝึกพูด",
          remainingClock: "--:--",
          href: buildVoicePracticeHref(legacyCycleId, firstArticle.id),
          note: "แตะเพื่อเข้าไปเช็กเวลาคงเหลือและเริ่มฝึกพูดกับรีดี้",
        }
      : {
          status: "locked",
          enabled: false,
          cycleId: null,
          articleId: null,
          articleTitle: null,
          totalSeconds: 0,
          unlockedSeconds: 0,
          usedSeconds: 0,
          remainingSeconds: 0,
          completedArticles: articlesRead,
          completedSessionsCount: 0,
          remainingLabel: "0 นาที",
          remainingClock: "0:00",
          href: null,
          note: "เรียนบทแรกในคลาสให้จบก่อนนะ แล้วเวลาฝึกพูดกับรีดี้จะเปิดให้ใช้งาน",
        };

  return {
    source: "legacy",
    weeklyGoal: buildWeeklyGoalModel(weeklyActivity, todayHistory, weekStreak),
    voice,
    storytimeClass,
    storytimeFromPath: null,
    arcade: buildArcadeSectionModel(
      fallbackLive && fallbackLive.id
        ? { classId: fallbackLive.id, name: fallbackLive.name }
        : null,
    ),
  };
}

export function buildEmptyPracticeModel(): PracticeModel {
  return {
    source: "empty",
    weeklyGoal: buildWeeklyGoalModel(undefined, undefined, 0),
    voice: buildVoiceCoachModel(null, null),
    storytimeClass: null,
    storytimeFromPath: null,
    arcade: buildArcadeSectionModel(null),
  };
}
