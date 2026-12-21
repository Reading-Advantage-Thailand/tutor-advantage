import { prisma } from "@tutor-advantage/database";
import { isStorytimeBook, STORYTIME_UNIT, storytimeSaleClosed } from "@tutor-advantage/shared-config";
import { compareArticlesByCatalogOrder, formatNextSession, isCatalogArticleVisible } from "../controllers/classController";
import { assessmentArticleIds } from "./articleAssessmentBank";
import { listScheduledOccurrences } from "./attendance";
import { addDays } from "./bangkokTime";
import { lessonSessionService } from "./LessonSessionService";
import { getArticleDetails } from "./ReadingAdvantageDB";
import {
  bangkokMondayDateKey,
  buildRegularAdventurePathNodes,
  buildStorytimeAdventurePathNodes,
  computeSafeV1Rewards,
  isStorytimePart,
  measureSessionMinutes,
  STORYTIME_TOTAL_PARTS,
  type AdventurePathNode,
  type CycleProgressSummary,
  type StorytimePart,
} from "./safeGamification";
import { scheduledStorytimeWeek } from "./storytimeWeek";
import { calculateTotalSeconds, calculateUnlockedSeconds } from "./voiceEntitlement";

function sessionBelongsToBookCycle(
  session: { classBookCycleId?: string | null; bookId?: string | null },
  cycle: { classBookCycleId?: string | null; bookId: string; sequence: number },
) {
  if (session.classBookCycleId) return session.classBookCycleId === cycle.classBookCycleId;
  if (session.bookId) return session.bookId === cycle.bookId;
  return cycle.sequence === 1;
}

function hasCycleAccess(
  classBookId: string,
  cycle: { classBookCycleId: string | null; bookId: string; sequence: number },
  accessByCycleId: Map<string, { status: string }>,
): boolean {
  if (cycle.classBookCycleId !== null) {
    const explicitAccess = accessByCycleId.get(cycle.classBookCycleId);
    if (explicitAccess) return explicitAccess.status === "ACTIVE";
  }
  // Older first-book enrollments had no package row; an explicit row always governs access.
  return cycle.sequence === 1 && cycle.bookId === classBookId;
}

async function getUnreadMessageCount(userId: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count
    FROM learning.messages m
    INNER JOIN learning.conversation_participants cp
      ON cp.conversation_id = m.conversation_id
    WHERE cp.user_id = CAST(${userId} AS uuid)
      AND m.sender_id <> CAST(${userId} AS uuid)
      AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at)
  `;
  return Number(rows[0]?.count ?? 0);
}

async function getHistoryEntries(userId: string, from: Date, to: Date) {
  const participations = await prisma.sessionParticipant.findMany({
    where: {
      studentUserId: userId,
      joinedAt: { gte: from, lt: to },
      session: { status: "FINISHED" },
    },
    include: {
      session: {
        include: {
          tutor: { select: { displayName: true } },
          participants: { select: { studentUserId: true, score: true } },
        },
      },
    },
    orderBy: { joinedAt: "desc" },
    take: 20,
  });

  return Promise.all(
    participations.map(async (participation) => {
      const session = participation.session;
      const articleInfo = await getArticleDetails(session.articleId).catch(() => null);
      const sortedPeers = [...session.participants].sort((a, b) => (b.score || 0) - (a.score || 0));
      const myRank = sortedPeers.findIndex((peer) => peer.studentUserId === userId) + 1;
      return {
        sessionId: session.sessionId,
        articleId: session.articleId,
        articleTitle: articleInfo?.title || "บทเรียนไร้ชื่อ",
        articleLevel: articleInfo?.cefr_level || "N/A",
        tutorName: session.tutor.displayName || "Tutor",
        score: participation.score,
        rank: myRank,
        totalParticipants: sortedPeers.length,
        date: participation.joinedAt.toISOString(),
        status: session.status,
      };
    }),
  );
}

function normalizeScheduleData(value: unknown): unknown[] | Record<string, unknown> | null {
  if (Array.isArray(value)) return value;
  if (value !== null && typeof value === "object") return value as Record<string, unknown>;
  return null;
}

export interface LearningHomeOptions {
  classId?: string | null;
  cycleId?: string | null;
  historyFrom?: Date | null;
  historyTo?: Date | null;
  now?: Date;
}

export async function getStudentLearningHomeData(studentUserId: string, options: LearningHomeOptions = {}) {
  const now = options.now ?? new Date();
  const storytimeIntegrationEnabled = process.env.STORYTIME_INTEGRATION_ENABLED === "true";
  const aiVoiceEnabled = process.env.AI_VOICE_ENABLED === "true";

  // Stage A: independent reads executed in parallel.
  const [
    enrollments,
    pendingPackages,
    participations,
    storytimeCompletions,
    assessments,
    voiceSessions,
    activeVoiceLock,
    unreadMessages,
    answeredSessions,
    todayHistory,
  ] = await Promise.all([
    prisma.enrollment.findMany({
      where: { studentUserId, status: "ACTIVE" },
      include: {
        class: {
          include: {
            book: { include: { series: true } },
            bookCycles: {
              include: { book: { include: { series: true } } },
              orderBy: { sequence: "asc" },
            },
          },
        },
        packageAccess: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.enrollmentPackage.findMany({
      where: { studentUserId, status: "PENDING_PAYMENT" },
      include: {
        enrollment: { select: { paymentExpiresAt: true } },
        classBookCycle: {
          include: {
            book: { include: { series: true } },
            class: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.sessionParticipant.findMany({
      where: { studentUserId, session: { status: "FINISHED" } },
      select: {
        joinedAt: true,
        score: true,
        session: {
          select: {
            sessionId: true,
            classId: true,
            classBookCycleId: true,
            bookId: true,
            articleId: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    }),
    prisma.storytimeCompletion.findMany({
      where: { userId: studentUserId },
      select: { cycleId: true, week: true, part: true, completedAt: true },
    }),
    prisma.assessmentAttempt.findMany({
      where: { studentUserId, submittedAt: { not: null } },
      select: { classBookCycleId: true, articleId: true, submittedAt: true },
    }),
    prisma.aiVoiceSession.findMany({
      where: { studentUserId },
      select: {
        enrollmentPackageId: true,
        classBookCycleId: true,
        status: true,
        consumedSeconds: true,
        startedAt: true,
        createdAt: true,
      },
    }),
    prisma.activeAiVoiceSession.findUnique({
      where: { studentUserId },
      select: {
        voiceSessionId: true,
        expiresAt: true,
        session: {
          select: {
            articleId: true,
            classBookCycleId: true,
            enrollmentPackageId: true,
            reservedSeconds: true,
          },
        },
      },
    }),
    getUnreadMessageCount(studentUserId),
    prisma.sessionAnswer.findMany({
      where: { studentUserId },
      distinct: ["sessionId"],
      select: { sessionId: true },
    }),
    options.historyFrom && options.historyTo
      ? getHistoryEntries(studentUserId, options.historyFrom, options.historyTo)
      : Promise.resolve([]),
  ]);

  const tutorIds = Array.from(
    new Set([
      ...enrollments.map((e) => e.class.tutorUserId).filter(Boolean),
      ...pendingPackages.map((p) => p.classBookCycle.class.tutorUserId).filter(Boolean),
    ]),
  );

  const cycleBookIdMap = new Map<string, string>();
  const bookIdsSet = new Set<string>();
  const storytimeCycleIdsSet = new Set<string>();

  for (const e of enrollments) {
    const accessByCycleId = new Map(
      e.packageAccess.map((access) => [access.classBookCycleId, access]),
    );
    if (e.class.bookId) bookIdsSet.add(e.class.bookId);
    for (const cycle of e.class.bookCycles ?? []) {
      bookIdsSet.add(cycle.bookId);
      cycleBookIdMap.set(cycle.classBookCycleId, cycle.bookId);
      if (isStorytimeBook(cycle.book?.bookCode) && hasCycleAccess(e.class.bookId, cycle, accessByCycleId)) {
        storytimeCycleIdsSet.add(cycle.classBookCycleId);
      }
    }
  }

  const bookIds = Array.from(bookIdsSet);
  const storytimeCycleIds = Array.from(storytimeCycleIdsSet);

  // Stage B: dependent lookups executed in parallel.
  const [tutors, allArticles, teachingDays] = await Promise.all([
    tutorIds.length > 0
      ? prisma.user.findMany({
          where: { userId: { in: tutorIds } },
          select: { userId: true, displayName: true },
        })
      : Promise.resolve([]),
    bookIds.length > 0
      ? prisma.article.findMany({
          where: { bookId: { in: bookIds } },
          select: { bookId: true, articleId: true, title: true, createdAt: true },
          orderBy: [{ createdAt: "asc" }, { articleId: "asc" }],
        })
      : Promise.resolve([]),
    storytimeCycleIds.length > 0
      ? prisma.storytimeTeachingDay.findMany({
          where: { cycleId: { in: storytimeCycleIds } },
          select: { cycleId: true, week: true, day: true },
        })
      : Promise.resolve([]),
  ]);

  const tutorMap = new Map(tutors.map((t) => [t.userId, t.displayName || "Tutor"]));

  // Group visible articles per book in catalog order.
  const rawArticlesByBook = new Map<string, Array<{ articleId: string; title: string; createdAt: Date }>>();
  for (const art of allArticles) {
    if (!isCatalogArticleVisible(art)) continue;
    const list = rawArticlesByBook.get(art.bookId) ?? [];
    list.push({ articleId: art.articleId, title: art.title, createdAt: art.createdAt });
    rawArticlesByBook.set(art.bookId, list);
  }
  const orderedArticlesByBook = new Map<string, Array<{ articleId: string; title: string }>>();
  for (const [bookId, list] of rawArticlesByBook.entries()) {
    orderedArticlesByBook.set(
      bookId,
      [...list].sort(compareArticlesByCatalogOrder).map((a) => ({ articleId: a.articleId, title: a.title })),
    );
  }

  // Group Storytime completions & teaching days by cycleId -> week.
  const storytimePartsByCycle = new Map<string, Map<number, Set<StorytimePart>>>();
  const storytimeLatestByCycle = new Map<string, number>();
  for (const row of storytimeCompletions) {
    if (row.week < 1 || row.week > 7 || !isStorytimePart(row.part)) continue;
    const byWeek = storytimePartsByCycle.get(row.cycleId) ?? new Map<number, Set<StorytimePart>>();
    const set = byWeek.get(row.week) ?? new Set<StorytimePart>();
    set.add(row.part);
    byWeek.set(row.week, set);
    storytimePartsByCycle.set(row.cycleId, byWeek);

    const ms = row.completedAt.getTime();
    const prev = storytimeLatestByCycle.get(row.cycleId) ?? 0;
    if (ms > prev) storytimeLatestByCycle.set(row.cycleId, ms);
  }

  const taughtDaysByCycle = new Map<string, Map<number, Set<number>>>();
  for (const row of teachingDays) {
    const byWeek = taughtDaysByCycle.get(row.cycleId) ?? new Map<number, Set<number>>();
    const set = byWeek.get(row.week) ?? new Set<number>();
    set.add(row.day);
    byWeek.set(row.week, set);
    taughtDaysByCycle.set(row.cycleId, byWeek);
  }

  // Index assessment submissions per cycle.
  const submittedAssessmentsByCycle = new Map<string, Set<string>>();
  const assessmentLatestByCycle = new Map<string, number>();
  for (const attempt of assessments) {
    if (!attempt.submittedAt) continue;
    const set = submittedAssessmentsByCycle.get(attempt.classBookCycleId) ?? new Set<string>();
    set.add(attempt.articleId);
    submittedAssessmentsByCycle.set(attempt.classBookCycleId, set);

    const ms = attempt.submittedAt.getTime();
    const prev = assessmentLatestByCycle.get(attempt.classBookCycleId) ?? 0;
    if (ms > prev) assessmentLatestByCycle.set(attempt.classBookCycleId, ms);
  }

  // Helper to resolve cycle-level completed articles strictly scoped to enrollment class.
  const buildCompletedForCycle = (
    classId: string,
    cycle: { classBookCycleId: string | null; bookId: string; sequence: number },
  ) => {
    const classParts = participations.filter((p) => p.session.classId === classId && sessionBelongsToBookCycle(p.session, cycle));
    const completedIds = new Set<string>();
    const articleMinutes = new Map<string, number>();
    let latestMs = 0;

    for (const p of classParts) {
      completedIds.add(p.session.articleId);
      if (!articleMinutes.has(p.session.articleId)) {
        articleMinutes.set(p.session.articleId, measureSessionMinutes(p.session.createdAt, p.session.updatedAt));
      }
      const ms = (p.joinedAt || p.session.createdAt).getTime();
      if (ms > latestMs) latestMs = ms;
    }

    if (cycle.classBookCycleId) {
      const submitted = submittedAssessmentsByCycle.get(cycle.classBookCycleId);
      if (submitted) {
        for (const aid of submitted) completedIds.add(aid);
      }
      latestMs = Math.max(latestMs, assessmentLatestByCycle.get(cycle.classBookCycleId) ?? 0);
    }

    return { completedIds, articleMinutes, latestMs };
  };

  type ResolvedCycle = {
    classBookCycleId: string | null;
    bookId: string;
    sequence: number;
    status: string;
    book: { title: string; bookCode: string; articleCount: number; series?: { cefrLevel: string } | null };
    hasAccess: boolean;
    isStorytime: boolean;
    completedCount: number;
    totalCount: number;
    percent: number;
    isComplete: boolean;
    latestMs: number;
    summaryItem: {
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
    };
  };

  const resolvedClasses = enrollments.map((enrollment) => {
    const cls = enrollment.class;
    const rawCycles = cls.bookCycles?.length
      ? cls.bookCycles
      : [
          {
            classBookCycleId: null as string | null,
            bookId: cls.bookId,
            sequence: 1,
            status: "OPEN",
            book: cls.book,
          },
        ];

    const accessByCycleId = new Map(
      enrollment.packageAccess.map((access) => [access.classBookCycleId, access]),
    );
    const canAccessCycle = (cycle: (typeof rawCycles)[number]) =>
      hasCycleAccess(cls.bookId, cycle, accessByCycleId);

    const cycles: ResolvedCycle[] = rawCycles.map((cycle) => {
      const bookCode = cycle.book?.bookCode ?? null;
      const isStorytime = isStorytimeBook(bookCode);
      const cefr = isStorytime ? "" : cycle.book?.series?.cefrLevel || "A1";
      const hasAccess = canAccessCycle(cycle);

      if (isStorytime) {
        const byWeek = cycle.classBookCycleId ? storytimePartsByCycle.get(cycle.classBookCycleId) : undefined;
        let completedCount = 0;
        if (byWeek) {
          for (const parts of byWeek.values()) completedCount += parts.size;
        }
        const totalCount = STORYTIME_TOTAL_PARTS;
        const percent = Math.min(100, Math.round((completedCount / totalCount) * 100));
        const isComplete = completedCount >= totalCount;
        const latestMs = cycle.classBookCycleId ? (storytimeLatestByCycle.get(cycle.classBookCycleId) ?? 0) : 0;
        const id = cycle.classBookCycleId ?? `base-${cycle.bookId}`;
        return {
          classBookCycleId: cycle.classBookCycleId,
          bookId: cycle.bookId,
          sequence: cycle.sequence,
          status: String(cycle.status || "OPEN").toLowerCase(),
          book: cycle.book,
          hasAccess,
          isStorytime,
          completedCount,
          totalCount,
          percent,
          isComplete,
          latestMs,
          summaryItem: {
            id,
            title: cycle.book?.title || "Storytime",
            bookCode,
            cefr,
            sequence: cycle.sequence,
            status: String(cycle.status || "OPEN").toLowerCase(),
            hasAccess,
            completedCount,
            totalCount,
            percent,
            isComplete,
            isStorytime,
          },
        };
      }

      const bookArticles = orderedArticlesByBook.get(cycle.bookId) ?? [];
      const { completedIds, latestMs } = buildCompletedForCycle(cls.classId, cycle);
      const totalCount = bookArticles.length || cycle.book?.articleCount || 0;
      const completedCount = bookArticles.filter((a) => completedIds.has(a.articleId)).length;
      const percent = totalCount > 0 ? Math.min(100, Math.round((completedCount / totalCount) * 100)) : 0;
      const isComplete = totalCount > 0 && completedCount >= totalCount;
      const id = cycle.classBookCycleId ?? `base-${cycle.bookId}`;
      return {
        classBookCycleId: cycle.classBookCycleId,
        bookId: cycle.bookId,
        sequence: cycle.sequence,
        status: String(cycle.status || "OPEN").toLowerCase(),
        book: cycle.book,
        hasAccess,
        isStorytime: false,
        completedCount,
        totalCount,
        percent,
        isComplete,
        latestMs,
        summaryItem: {
          id,
          title: cycle.book?.title || "Untitled Book",
          bookCode,
          cefr,
          sequence: cycle.sequence,
          status: String(cycle.status || "OPEN").toLowerCase(),
          hasAccess,
          completedCount,
          totalCount,
          percent,
          isComplete,
          isStorytime: false,
        },
      };
    });

    const accessibleCycles = cycles.filter((c) => c.hasAccess);
    const defaultCycle: ResolvedCycle | null =
      accessibleCycles
        .filter((c) => c.latestMs > 0)
        .sort((a, b) => b.latestMs - a.latestMs || b.sequence - a.sequence)[0] ??
      [...accessibleCycles].sort((a, b) => b.sequence - a.sequence)[0] ??
      null;

    const liveSession = lessonSessionService.getSessionByClassId(cls.classId);
    const activeBookCode = defaultCycle?.book?.bookCode ?? cls.book?.bookCode ?? null;
    const isStorytime = defaultCycle?.isStorytime ?? isStorytimeBook(activeBookCode);

    return {
      enrollment,
      cycles,
      defaultCycle,
      summary: {
        classId: cls.classId,
        name: cls.title || cls.book?.title || "Untitled Class",
        status: cls.status.toLowerCase(),
        tutorName: tutorMap.get(cls.tutorUserId) || "Tutor",
        nextSession: formatNextSession(cls.scheduleDescription, normalizeScheduleData(cls.scheduleData)),
        bookId: defaultCycle?.bookId ?? cls.bookId,
        bookName: defaultCycle?.book?.title ?? cls.book?.title ?? null,
        bookCode: activeBookCode,
        seriesCefr: isStorytime ? "" : defaultCycle?.book?.series?.cefrLevel || cls.book?.series?.cefrLevel || "A1",
        isStorytime,
        isLive: Boolean(liveSession),
        liveArticleId: liveSession?.articleId ?? null,
        livePhase: liveSession ? liveSession.currentPhase : null,
        progressPercent: defaultCycle?.percent ?? 0,
        activeCycleId: defaultCycle?.classBookCycleId ?? null,
        cycles: cycles.map((c) => c.summaryItem),
      },
    };
  });

  // Sort live classes first (matching getDashboardSummary ordering).
  resolvedClasses.sort((a, b) => Number(b.summary.isLive) - Number(a.summary.isLive));

  const selectedEntry = options.classId
    ? resolvedClasses.find((entry) => entry.summary.classId === options.classId) ?? resolvedClasses[0] ?? null
    : resolvedClasses[0] ?? null;

  const selectedCycle = selectedEntry
    ? (options.cycleId
        ? selectedEntry.cycles.find((c) => c.classBookCycleId === options.cycleId && c.hasAccess) ?? selectedEntry.defaultCycle
        : selectedEntry.defaultCycle)
    : null;

  // Build Adventure Path for selected class & cycle.
  let adventurePath: {
    classId: string | null;
    cycleId: string | null;
    bookTitle: string | null;
    bookCode: string | null;
    isStorytime: boolean;
    completedCount: number;
    totalCount: number;
    percent: number;
    nodes: AdventurePathNode[];
  } = {
    classId: null,
    cycleId: null,
    bookTitle: null,
    bookCode: null,
    isStorytime: false,
    completedCount: 0,
    totalCount: 0,
    percent: 0,
    nodes: [],
  };

  if (selectedEntry && selectedCycle) {
    const classId = selectedEntry.summary.classId;
    if (selectedCycle.isStorytime) {
      const completedPartsByWeek = selectedCycle.classBookCycleId
        ? (storytimePartsByCycle.get(selectedCycle.classBookCycleId) ?? new Map<number, Set<StorytimePart>>())
        : new Map<number, Set<StorytimePart>>();
      const taughtDaysByWeek = selectedCycle.classBookCycleId
        ? (taughtDaysByCycle.get(selectedCycle.classBookCycleId) ?? new Map<number, Set<number>>())
        : new Map<number, Set<number>>();
      const built = buildStorytimeAdventurePathNodes({
        classId,
        cycleId: selectedCycle.classBookCycleId,
        completedPartsByWeek,
        taughtDaysByWeek,
        launchable: storytimeIntegrationEnabled && selectedCycle.hasAccess,
      });
      adventurePath = {
        classId,
        cycleId: selectedCycle.classBookCycleId,
        bookTitle: selectedCycle.book?.title ?? null,
        bookCode: selectedCycle.book?.bookCode ?? null,
        isStorytime: true,
        completedCount: built.completedCount,
        totalCount: built.totalCount,
        percent: built.percent,
        nodes: built.nodes,
      };
    } else {
      const orderedArticles = orderedArticlesByBook.get(selectedCycle.bookId) ?? [];
      const { completedIds, articleMinutes } = buildCompletedForCycle(classId, selectedCycle);
      const supportedAssessmentArticleIds = assessmentArticleIds();
      const submittedAssessmentArticleIds = selectedCycle.classBookCycleId
        ? (submittedAssessmentsByCycle.get(selectedCycle.classBookCycleId) ?? new Set<string>())
        : new Set<string>();
      const nodes = buildRegularAdventurePathNodes({
        orderedArticles,
        completedArticleIds: completedIds,
        articleMinutes,
        supportedAssessmentArticleIds,
        submittedAssessmentArticleIds,
      });
      adventurePath = {
        classId,
        cycleId: selectedCycle.classBookCycleId,
        bookTitle: selectedCycle.book?.title ?? null,
        bookCode: selectedCycle.book?.bookCode ?? null,
        isStorytime: false,
        completedCount: selectedCycle.completedCount,
        totalCount: selectedCycle.totalCount,
        percent: selectedCycle.percent,
        nodes,
      };
    }
  }

  // Pending payments (preserving storytimeSaleClosed and upgrade cycleId rules).
  const activeEnrollmentClassIds = new Set(enrollments.map((e) => e.class.classId));
  const pendingPayments = pendingPackages
    .filter((pkg) => !storytimeSaleClosed(pkg.classBookCycle.book?.bookCode))
    .map((pkg) => {
      const cycle = pkg.classBookCycle;
      const cls = cycle.class;
      const isUpgradeCycle = activeEnrollmentClassIds.has(cls.classId);
      const isStorytime = isStorytimeBook(cycle.book?.bookCode);
      return {
        classId: cls.classId,
        cycleId: isUpgradeCycle ? cycle.classBookCycleId : null,
        name: `${cls.title || cycle.book?.title || "Untitled Class"} / ${cycle.book?.title || "New Book"}`,
        status: pkg.status,
        tutorName: tutorMap.get(cls.tutorUserId) || "Tutor",
        nextSession: formatNextSession(cls.scheduleDescription, normalizeScheduleData(cls.scheduleData)),
        bookName: cycle.book?.title ?? null,
        bookCode: cycle.book?.bookCode ?? null,
        seriesCefr: isStorytime ? "" : cycle.book?.series?.cefrLevel || "A1",
        priceThb: Number(cycle.packagePriceMinor) / 100,
        paymentExpiresAt: pkg.enrollment?.paymentExpiresAt
          ? pkg.enrollment.paymentExpiresAt.toISOString()
          : null,
      };
    });

  // Voice entitlement summary for selected regular-book cycle (or first accessible regular cycle with packageAccess).
  const completedSessionsCount = voiceSessions.filter((s) => s.consumedSeconds >= 30).length;
  const activeLockValid =
    activeVoiceLock && activeVoiceLock.expiresAt.getTime() > now.getTime() ? activeVoiceLock : null;

  let voicePkg: {
    enrollmentPackageId: string;
    classBookCycleId: string;
    classId: string;
    bookId: string;
    sequence: number;
    articleCount: number;
  } | null = null;

  const findVoiceCandidate = (entry: (typeof resolvedClasses)[number], cycle: ResolvedCycle | null) => {
    if (!cycle || cycle.isStorytime || !cycle.classBookCycleId) return null;
    const access = entry.enrollment.packageAccess.find(
      (p) => p.classBookCycleId === cycle.classBookCycleId && p.status === "ACTIVE",
    );
    if (!access) return null;
    return {
      enrollmentPackageId: access.enrollmentPackageId,
      classBookCycleId: cycle.classBookCycleId,
      classId: entry.summary.classId,
      bookId: cycle.bookId,
      sequence: cycle.sequence,
      articleCount: cycle.book?.articleCount || (orderedArticlesByBook.get(cycle.bookId)?.length ?? 0),
    };
  };

  if (selectedEntry && selectedCycle) {
    voicePkg = findVoiceCandidate(selectedEntry, selectedCycle);
  }
  if (!voicePkg) {
    for (const entry of resolvedClasses) {
      const candidate = findVoiceCandidate(entry, entry.defaultCycle);
      if (candidate) {
        voicePkg = candidate;
        break;
      }
      for (const cycle of entry.cycles) {
        if (!cycle.hasAccess) continue;
        const alt = findVoiceCandidate(entry, cycle);
        if (alt) {
          voicePkg = alt;
          break;
        }
      }
      if (voicePkg) break;
    }
  }

  let voice = {
    enabled: aiVoiceEnabled,
    cycleId: null as string | null,
    totalSeconds: 0,
    unlockedSeconds: 0,
    usedSeconds: 0,
    remainingSeconds: 0,
    completedArticles: 0,
    completedSessionsCount,
    activeSession: activeLockValid
      ? {
          sessionId: activeLockValid.voiceSessionId,
          expiresAt: activeLockValid.expiresAt.toISOString(),
          articleId: activeLockValid.session.articleId,
          classBookCycleId: activeLockValid.session.classBookCycleId,
        }
      : null,
  };

  if (voicePkg) {
    const bookArticles = orderedArticlesByBook.get(voicePkg.bookId) ?? [];
    const totalArticles = voicePkg.articleCount || bookArticles.length;
    const completedForVoice = participations.filter(
      (p) =>
        p.session.classId === voicePkg!.classId &&
        sessionBelongsToBookCycle(p.session, {
          classBookCycleId: voicePkg!.classBookCycleId,
          bookId: voicePkg!.bookId,
          sequence: voicePkg!.sequence,
        }),
    );
    const completedArticleSet = new Set(completedForVoice.map((p) => p.session.articleId));
    const bookArticleSet = new Set(bookArticles.map((a) => a.articleId));
    const completedArticles = [...completedArticleSet].filter((aid) => bookArticleSet.has(aid)).length;
    const totalSeconds = calculateTotalSeconds(totalArticles);
    const unlockedSeconds = calculateUnlockedSeconds(completedArticles, totalArticles);
    const usedSeconds = voiceSessions
      .filter((s) => s.enrollmentPackageId === voicePkg!.enrollmentPackageId)
      .reduce((sum, s) => sum + (s.consumedSeconds || 0), 0);
    const activeReserved =
      activeLockValid && activeLockValid.session.enrollmentPackageId === voicePkg.enrollmentPackageId
        ? activeLockValid.session.reservedSeconds
        : 0;
    voice = {
      enabled: aiVoiceEnabled,
      cycleId: voicePkg.classBookCycleId,
      totalSeconds,
      unlockedSeconds,
      usedSeconds,
      remainingSeconds: aiVoiceEnabled ? Math.max(0, unlockedSeconds - usedSeconds - activeReserved) : 0,
      completedArticles,
      completedSessionsCount,
      activeSession: voice.activeSession,
    };
  }

  // Safe-V1 rewards across all of the student's real DB activity.
  const cycleSummaries: CycleProgressSummary[] = resolvedClasses.flatMap((entry) =>
    entry.cycles
      .filter((c) => c.hasAccess)
      .map((c) => ({
        id: c.summaryItem.id,
        isStorytime: c.isStorytime,
        completedCount: c.completedCount,
        totalCount: c.totalCount,
        percent: c.percent,
        isComplete: c.isComplete,
      })),
  );

  const rewards = computeSafeV1Rewards({
    now,
    participations,
    answeredSessionIds: new Set(answeredSessions.map((r) => r.sessionId)),
    assessments,
    cycleBookIdMap,
    storytimeCompletions,
    voiceSessions,
    cycleSummaries,
  });

  return {
    generatedAt: now.toISOString(),
    activeEnrollments: enrollments.length,
    selectedClassId: selectedEntry?.summary.classId ?? null,
    selectedCycleId: selectedCycle?.classBookCycleId ?? null,
    primaryClass: selectedEntry?.summary ?? null,
    classes: resolvedClasses.map((entry) => entry.summary),
    pendingPayments,
    adventurePath,
    voice,
    rewards,
    unreadMessages,
    todayHistory,
  };
}

export async function getTutorCockpitData(tutorUserId: string, now: Date = new Date()) {
  // Stage A: independent reads executed in parallel.
  const [classes, unreadMessages, teachingGroups] = await Promise.all([
    prisma.class.findMany({
      where: { tutorUserId },
      include: {
        book: { include: { series: true } },
        bookCycles: {
          where: { status: "OPEN" },
          select: {
            classBookCycleId: true,
            bookId: true,
            sequence: true,
            openedAt: true,
            closedAt: true,
            book: { select: { bookCode: true, title: true } },
          },
          orderBy: { sequence: "desc" },
        },
        referrals: { select: { token: true }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
    }),
    getUnreadMessageCount(tutorUserId),
    prisma.storytimeTeachingDay.groupBy({
      by: ["cycleId"],
      where: { tutorId: tutorUserId },
      _count: { _all: true },
      _max: { week: true, taughtAt: true },
    }),
  ]);

  // Stage B: active paid count only when at least one class requires setup.
  const pendingSetup = classes
    .filter((cls): cls is typeof cls & { setupRequiredAt: Date } => cls.setupRequiredAt !== null)
    .sort((a, b) => a.setupRequiredAt.getTime() - b.setupRequiredAt.getTime());

  const activeCounts =
    pendingSetup.length > 0
      ? await prisma.enrollment.groupBy({
          by: ["classId"],
          where: { classId: { in: pendingSetup.map((cls) => cls.classId) }, status: "ACTIVE" },
          _count: { _all: true },
        })
      : [];
  const activeByClassId = new Map(activeCounts.map((row) => [row.classId, row._count._all]));

  const teachingByCycleId = new Map(teachingGroups.map((group) => [group.cycleId, group]));
  const monday = bangkokMondayDateKey(now);
  const sunday = addDays(monday, 6);

  let openClasses = 0;
  let totalStudents = 0;
  let openSeats = 0;
  let classesThisWeek = 0;
  let storytimeActiveClasses = 0;
  let storytimeTotalTaughtDays = 0;

  const mappedClasses = classes.map((cls) => {
    const enrolledCount = cls.enrolledCount || 0;
    totalStudents += enrolledCount;
    if (cls.status === "OPEN") {
      openClasses += 1;
      openSeats += Math.max(0, cls.capacity - enrolledCount);
    }

    const scheduleData = normalizeScheduleData(cls.scheduleData);
    if (cls.status !== "CLOSED") {
      classesThisWeek += listScheduledOccurrences(scheduleData, cls.startsAt, cls.endsAt, {
        from: monday,
        to: sunday,
      }).length;
    }

    const openStorytimeCycle = cls.bookCycles.find((cycle) => isStorytimeBook(cycle.book?.bookCode));
    const isStorytime = Boolean(openStorytimeCycle || isStorytimeBook(cls.book?.bookCode));
    let storytime: {
      cycleId: string;
      currentWeek: number | null;
      taughtDaysCount: number;
      totalDailyPlans: 40;
      lastTaughtAt: string | null;
    } | null = null;

    if (openStorytimeCycle) {
      const group = teachingByCycleId.get(openStorytimeCycle.classBookCycleId);
      const taughtDaysCount = Math.min(STORYTIME_UNIT.dailyPlans, Math.max(0, group?._count._all ?? 0));
      const fallbackWeek = group?._max.week;
      const validFallbackWeek =
        typeof fallbackWeek === "number" && fallbackWeek >= STORYTIME_UNIT.firstWeek && fallbackWeek <= STORYTIME_UNIT.lastWeek
          ? fallbackWeek
          : null;
      const currentWeek =
        scheduledStorytimeWeek(
          {
            base: openStorytimeCycle.sequence === 1 && openStorytimeCycle.bookId === cls.bookId,
            openedAt: openStorytimeCycle.openedAt,
            closedAt: openStorytimeCycle.closedAt,
            startsAt: cls.startsAt,
            endsAt: cls.endsAt,
            scheduleData,
          },
          now,
        ) ?? validFallbackWeek;

      storytime = {
        cycleId: openStorytimeCycle.classBookCycleId,
        currentWeek,
        taughtDaysCount,
        totalDailyPlans: STORYTIME_UNIT.dailyPlans,
        lastTaughtAt: group?._max.taughtAt ? group._max.taughtAt.toISOString() : null,
      };

      if (cls.status !== "CLOSED") {
        storytimeActiveClasses += 1;
        storytimeTotalTaughtDays += taughtDaysCount;
      }
    }

    const liveSession = lessonSessionService.getSessionByClassId(cls.classId);

    return {
      id: cls.classId,
      classId: cls.classId,
      name: cls.title || cls.book?.title || "Untitled Class",
      book: cls.book?.title || "Unknown Book",
      bookTitle: cls.book?.title || "Unknown Book",
      bookId: cls.bookId,
      bookCode: cls.book?.bookCode ?? null,
      cefrLevel: isStorytime ? null : cls.book?.series?.cefrLevel ?? null,
      status: cls.status.toLowerCase(),
      students: enrolledCount,
      enrolledCount,
      capacity: cls.capacity,
      maxStudents: cls.capacity,
      packagePriceSatang: Number(cls.packagePriceMinor),
      nextSession: formatNextSession(cls.scheduleDescription, scheduleData),
      scheduleData,
      startsAt: cls.startsAt ? cls.startsAt.toISOString() : null,
      endsAt: cls.endsAt ? cls.endsAt.toISOString() : null,
      isDemo: cls.isDemo,
      expiresAt: cls.expiresAt ? cls.expiresAt.toISOString() : null,
      referralToken: cls.referrals[0]?.token ?? null,
      setupRequired: Boolean(cls.setupRequiredAt),
      isLive: Boolean(liveSession),
      isStorytime,
      storytime,
    };
  });

  const classesNeedingSetup = pendingSetup.map((cls) => ({
    classId: cls.classId,
    title: cls.title,
    bookTitle: cls.book?.title ?? null,
    activeStudents: activeByClassId.get(cls.classId) ?? 0,
    setupRequiredAt: cls.setupRequiredAt.toISOString(),
  }));

  return {
    generatedAt: now.toISOString(),
    summary: {
      openClasses,
      totalStudents,
      openSeats,
      classesThisWeek,
      unreadMessages,
    },
    classes: mappedClasses,
    classesNeedingSetup,
    storytimeTotals: {
      activeClasses: storytimeActiveClasses,
      totalTaughtDays: storytimeTotalTaughtDays,
      totalPossibleDays: storytimeActiveClasses * STORYTIME_UNIT.dailyPlans,
    },
  };
}
