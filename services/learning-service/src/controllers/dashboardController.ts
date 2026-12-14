import { logger, isStorytimeBook, storytimeSaleClosed } from "@tutor-advantage/shared-config";
import { Response } from "express";
import { prisma } from "@tutor-advantage/database";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { lessonSessionService } from "../services/LessonSessionService";
import { getArticleDetails } from "../services/ReadingAdvantageDB";
import { getSessionAnswerKind } from "../services/sessionAnswerKind";
import { compareArticlesByCatalogOrder, formatNextSession, isCatalogArticleVisible } from "./classController";
import { v4 as uuidv4 } from "uuid";
import { assessmentArticleIds } from "../services/articleAssessmentBank";
import { buildWeeklyPracticeGrid } from "../services/bangkokTime";

const STUDENT_APP_PROD_URL = "https://student-liff-1090865515742.asia-southeast1.run.app";
const STUDENT_APP_DEV_URL = "https://resource-pushpin-tabby.ngrok-free.dev";

function getStudentAppBaseUrl() {
  return process.env.FRONTEND_APP_URL ||
    (process.env.NODE_ENV === "production" ? STUDENT_APP_PROD_URL : STUDENT_APP_DEV_URL);
}

function getValidDateQuery(value: unknown) {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

type ArticleAccess = {
  bookId: string;
  classIds: Set<string>;
};

export function sessionBelongsToBookCycle(
  session: { classBookCycleId?: string | null; bookId?: string | null },
  cycle: { classBookCycleId?: string | null; bookId: string; sequence: number },
) {
  if (session.classBookCycleId) return session.classBookCycleId === cycle.classBookCycleId;
  if (session.bookId) return session.bookId === cycle.bookId;
  return cycle.sequence === 1;
}

/**
 * Resolve the book(s) a user is currently allowed to study before reading
 * any article content.  Article IDs are not globally sufficient because the
 * same catalog ID can exist in more than one book.
 */
export async function resolveArticleAccess(
  userId: string,
  role: string | undefined,
  articleId: string,
): Promise<ArticleAccess[]> {
  const articles = await prisma.article.findMany({
    where: { articleId },
    select: { articleId: true, bookId: true },
  });

  if (role === "ADMIN") {
    return articles.map((article) => ({ bookId: article.bookId, classIds: new Set<string>() }));
  }

  if (role === "STUDENT") {
    const enrollments = await prisma.enrollment.findMany({
      where: { studentUserId: userId, status: "ACTIVE" },
      select: {
        classId: true,
        class: {
          select: {
            bookId: true,
            bookCycles: { select: { bookId: true, classBookCycleId: true } },
          },
        },
        packageAccess: {
          where: { status: "ACTIVE" },
          select: { classBookCycleId: true },
        },
      },
    });

    const allowedBooks = new Map<string, Set<string>>();
    for (const enrollment of enrollments) {
      const classIds = allowedBooks.get(enrollment.class.bookId) || new Set<string>();
      classIds.add(enrollment.classId);
      allowedBooks.set(enrollment.class.bookId, classIds);

      // Sequence 1 is the class's included/base book.  Paid package access
      // grants the corresponding cycle book below.
      for (const access of enrollment.packageAccess) {
        const cycle = enrollment.class.bookCycles.find(
          (item) => item.classBookCycleId === access.classBookCycleId,
        );
        if (!cycle) continue;
        const cycleClassIds = allowedBooks.get(cycle.bookId) || new Set<string>();
        cycleClassIds.add(enrollment.classId);
        allowedBooks.set(cycle.bookId, cycleClassIds);
      }
    }

    return articles
      .filter((article) => allowedBooks.has(article.bookId))
      .map((article) => ({ bookId: article.bookId, classIds: allowedBooks.get(article.bookId)! }));
  }

  if (role === "TUTOR") {
    const classes = await prisma.class.findMany({
      where: { tutorUserId: userId },
      select: {
        classId: true,
        bookId: true,
        bookCycles: { select: { bookId: true } },
      },
    });
    const allowedBooks = new Map<string, Set<string>>();
    for (const cls of classes) {
      const primaryClassIds = allowedBooks.get(cls.bookId) || new Set<string>();
      primaryClassIds.add(cls.classId);
      allowedBooks.set(cls.bookId, primaryClassIds);
      for (const cycle of cls.bookCycles) {
        const cycleClassIds = allowedBooks.get(cycle.bookId) || new Set<string>();
        cycleClassIds.add(cls.classId);
        allowedBooks.set(cycle.bookId, cycleClassIds);
      }
    }

    return articles
      .filter((article) => allowedBooks.has(article.bookId))
      .map((article) => ({ bookId: article.bookId, classIds: allowedBooks.get(article.bookId)! }));
  }

  return [];
}

/** Never expose answer keys while a student is in pre-class mode. */
export function redactArticleAnswers<T>(articleData: T): T {
  if (!articleData || typeof articleData !== "object") return articleData;
  const article = JSON.parse(JSON.stringify(articleData)) as Record<string, unknown>;
  for (const key of ["multipleChoiceQuestions", "shortAnswerQuestions"]) {
    const questions = article[key];
    if (!Array.isArray(questions)) continue;
    article[key] = questions.map((question) => {
      if (!question || typeof question !== "object") return question;
      const safeQuestion = { ...(question as Record<string, unknown>) };
      delete safeQuestion.answer;
      delete safeQuestion.correctAnswer;
      delete safeQuestion.correct_answer;
      return safeQuestion;
    });
  }
  return articleData && typeof articleData === "object" ? article as T : articleData;
}

async function getUnreadMessageCount(userId: string) {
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

/**
 * Admin-created classes still waiting for the tutor to set the name, schedule
 * and meeting link, oldest first, with how many students have already paid.
 */
async function getClassesNeedingSetup(
  classes: Array<{ classId: string; title: string; setupRequiredAt: Date | null; book?: { title: string } | null }>,
) {
  const pending = classes
    .filter((cls): cls is typeof cls & { setupRequiredAt: Date } => cls.setupRequiredAt !== null)
    .sort((a, b) => a.setupRequiredAt.getTime() - b.setupRequiredAt.getTime());
  if (pending.length === 0) return [];

  const activeCounts = await prisma.enrollment.groupBy({
    by: ["classId"],
    where: { classId: { in: pending.map((cls) => cls.classId) }, status: "ACTIVE" },
    _count: { _all: true },
  });
  const activeByClassId = new Map(activeCounts.map((row) => [row.classId, row._count._all]));

  return pending.map((cls) => ({
    classId: cls.classId,
    title: cls.title,
    bookTitle: cls.book?.title ?? null,
    activeStudents: activeByClassId.get(cls.classId) ?? 0,
    setupRequiredAt: cls.setupRequiredAt.toISOString(),
  }));
}

async function getDashboardHistory(userId: string, from: Date, to: Date) {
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

  return Promise.all(participations.map(async (participation) => {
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
      date: participation.joinedAt,
      status: session.status,
    };
  }));
}

function isMissingStudyTableError(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  if (!err) return false;
  return (
    err.code === "P2021" ||
    Boolean(err.message && /does not exist|solo_game_progress|study_term_mastery/i.test(err.message))
  );
}

async function getStudentStudySummary(userId: string, fallbackArticleId: string) {
  let masteryRows: Array<{ articleId: string; status: string; lastReviewedAt: Date }> = [];
  let soloRows: Array<{ articleId: string; playCount: number; lastPlayedAt: Date }> = [];

  if ((prisma as any).studyTermMastery?.findMany) {
    try {
      masteryRows = await (prisma as any).studyTermMastery.findMany({
        where: { studentUserId: userId },
        select: { articleId: true, status: true, lastReviewedAt: true },
      });
    } catch (err) {
      if (!isMissingStudyTableError(err)) throw err;
    }
  }

  if ((prisma as any).soloGameProgress?.findMany) {
    try {
      soloRows = await (prisma as any).soloGameProgress.findMany({
        where: { studentUserId: userId },
        select: { articleId: true, playCount: true, lastPlayedAt: true },
      });
    } catch (err) {
      if (!isMissingStudyTableError(err)) throw err;
    }
  }

  let needsReviewCount = 0;
  let masteredCount = 0;
  let totalSoloPlays = 0;
  const activityDates: Date[] = [];
  let latestArticleId: string | null = null;
  let latestActivityMs = 0;

  for (const row of masteryRows) {
    if (row.status === "MASTERED") {
      masteredCount++;
    } else {
      needsReviewCount++;
    }
    if (row.lastReviewedAt) {
      const d = new Date(row.lastReviewedAt);
      if (!Number.isNaN(d.getTime())) {
        activityDates.push(d);
        if (d.getTime() > latestActivityMs && row.articleId) {
          latestActivityMs = d.getTime();
          latestArticleId = row.articleId;
        }
      }
    }
  }

  for (const row of soloRows) {
    totalSoloPlays += Number(row.playCount || 0);
    if (row.lastPlayedAt) {
      const d = new Date(row.lastPlayedAt);
      if (!Number.isNaN(d.getTime())) {
        activityDates.push(d);
        if (d.getTime() > latestActivityMs && row.articleId) {
          latestActivityMs = d.getTime();
          latestArticleId = row.articleId;
        }
      }
    }
  }

  const grid = buildWeeklyPracticeGrid(activityDates);
  return {
    needsReviewCount,
    masteredCount,
    totalSoloPlays,
    activeDaysThisWeek: grid.activeDaysThisWeek,
    weeklyGoal: 3,
    weekDays: grid.weekDays,
    todayIndex: grid.todayIndex,
    practicedToday: grid.practicedToday,
    recommendedArticleId: latestArticleId || fallbackArticleId || "current",
  };
}

export async function getDashboardSummary(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "User not identified" },
      });
    }

    const role = req.user?.role;

    if (role === "STUDENT") {
      // 1. Fetch student enrollments
      const enrollments = await prisma.enrollment.findMany({
        where: { studentUserId: userId, status: "ACTIVE" },
        include: {
          class: {
            include: {
              book: {
                include: {
                  series: true
                }
              }
            }
          }
        },
        orderBy: { createdAt: "desc" }
      });

      const pendingPackages = await prisma.enrollmentPackage.findMany({
        where: { studentUserId: userId, status: "PENDING_PAYMENT" },
        include: {
          classBookCycle: {
            include: {
              book: { include: { series: true } },
              class: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      const tutorIds = Array.from(new Set([
        ...enrollments.map((e) => e.class.tutorUserId).filter(Boolean),
        ...pendingPackages.map((p) => p.classBookCycle.class.tutorUserId).filter(Boolean),
      ]));
      const tutors = await prisma.user.findMany({
        where: { userId: { in: tutorIds } },
        select: { userId: true, displayName: true }
      });
      const tutorMap = new Map(tutors.map((t) => [t.userId, t.displayName]));

      // 2. Calculate read articles
      const readParticipations = await prisma.sessionParticipant.findMany({
        where: {
          studentUserId: userId,
          session: { status: "FINISHED" }
        },
        select: {
          joinedAt: true,
          session: { select: { articleId: true, bookId: true, createdAt: true } }
        }
      });

      const distinctArticlesRead = new Set(
        readParticipations.map((p) => `${p.session.bookId || "legacy"}:${p.session.articleId}`),
      );
      
      // 3. Calculate consecutive week streak (counting backwards from current week)
      const today = new Date();
      const getWeekId = (d: Date) => {
        const copy = new Date(d);
        copy.setHours(0,0,0,0);
        const firstJan = new Date(copy.getFullYear(), 0, 1);
        return `${copy.getFullYear()}-W${Math.ceil((((copy.getTime() - firstJan.getTime()) / 86400000) + firstJan.getDay() + 1) / 7)}`;
      };

      const activeWeeks = new Set(readParticipations.map((p) => getWeekId(new Date(p.joinedAt || p.session.createdAt))));
      
      let streak = 0;
      let checkDate = new Date(today);
      while (true) {
        const weekId = getWeekId(checkDate);
        if (activeWeeks.has(weekId)) {
          streak++;
          checkDate.setDate(checkDate.getDate() - 7); // Move back 1 week
        } else {
          break;
        }
      }

      const bookIds = Array.from(new Set(enrollments.map((e) => e.class.bookId).filter(Boolean)));
      const articles = await prisma.article.findMany({
        where: { bookId: { in: bookIds } },
        select: { bookId: true, articleId: true },
      });
      const articleIdsByBookId = new Map<string, string[]>();
      for (const article of articles) {
        const bookArticles = articleIdsByBookId.get(article.bookId) ?? [];
        bookArticles.push(article.articleId);
        articleIdsByBookId.set(article.bookId, bookArticles);
      }

      const classSummaries = enrollments.map((e) => {
        const session = lessonSessionService.getSessionByClassId(e.class.classId);
        const tutorName = tutorMap.get(e.class.tutorUserId) || "Tutor";
        
        // Calculate actual class progress based on current book articles read
        const bookArticleIds = articleIdsByBookId.get(e.class.bookId) ?? [];
        const articlesCompletedInClass = bookArticleIds.filter(id =>
          distinctArticlesRead.has(`${e.class.bookId}:${id}`) ||
          distinctArticlesRead.has(`legacy:${id}`),
        ).length;
        const totalArticlesInBook = bookArticleIds.length || e.class.book?.articleCount || 10;
        const actualProgress = Math.round((articlesCompletedInClass / totalArticlesInBook) * 100);

        return {
          id: e.class.classId,
          name: e.class.title || e.class.book?.title || "Untitled Class",
          status: e.class.status.toLowerCase(),
          tutorName,
          nextSession: formatNextSession(e.class.scheduleDescription, (e.class as any).scheduleData),
          progress: actualProgress,
          isLive: !!session,
          bookName: e.class.book?.title,
          bookCode: e.class.book?.bookCode,
          seriesCefr: (isStorytimeBook(e.class.book?.bookCode) ? "" : e.class.book?.series?.cefrLevel || "A1"),
        };
      });
      const activeEnrollmentClassIds = new Set(enrollments.map((e) => e.class.classId));

      const pendingPackageSummaries = pendingPackages.filter((pkg) => !storytimeSaleClosed(pkg.classBookCycle.book?.bookCode)).map((pkg) => {
        const cycle = pkg.classBookCycle;
        const cls = cycle.class;
        const tutorName = tutorMap.get(cls.tutorUserId) || "Tutor";
        // Only include cycleId when enrollment is already ACTIVE (book cycle upgrade).
        // If enrollment is still PENDING_PAYMENT, omit cycleId so the payment page
        // uses the enrollment payment flow instead of prepareClassBookCycleAccess.
        const isUpgradeCycle = activeEnrollmentClassIds.has(cls.classId);

        return {
          id: cls.classId,
          cycleId: isUpgradeCycle ? cycle.classBookCycleId : undefined,
          name: `${cls.title || cycle.book?.title || "Untitled Class"} / ${cycle.book?.title || "New Book"}`,
          status: pkg.status,
          tutorName,
          nextSession: formatNextSession(cls.scheduleDescription, (cls as any).scheduleData),
          progress: 0,
          isLive: false,
          bookName: cycle.book?.title,
          bookCode: cycle.book?.bookCode,
          seriesCefr: (isStorytimeBook(cycle.book?.bookCode) ? "" : cycle.book?.series?.cefrLevel || "A1"),
          price: Number(cycle.packagePriceMinor) / 100,
        };
      });
      const sortedClassSummaries = classSummaries
        .sort((a, b) => Number(b.isLive) - Number(a.isLive));
      const recentClasses = [
        ...pendingPackageSummaries,
        ...sortedClassSummaries.slice(0, Math.max(0, 3 - pendingPackageSummaries.length)),
      ];

      const historyFrom = getValidDateQuery(req.query.historyFrom);
      const historyTo = getValidDateQuery(req.query.historyTo);
      const hasStudyEligibleClass = enrollments.some((e) => !isStorytimeBook(e.class.book?.bookCode));
      const latestReadArticleId = [...readParticipations]
        .sort((a, b) => new Date(b.joinedAt || b.session.createdAt).getTime() - new Date(a.joinedAt || a.session.createdAt).getTime())
        .find((p) => Boolean(p.session?.articleId))?.session.articleId;

      const [totalUnreadMessages, todayHistory, studySummary] = await Promise.all([
        getUnreadMessageCount(userId),
        historyFrom && historyTo ? getDashboardHistory(userId, historyFrom, historyTo) : Promise.resolve([]),
        hasStudyEligibleClass ? getStudentStudySummary(userId, latestReadArticleId ?? "current") : Promise.resolve(null),
      ]);

      return res.status(200).json({
        activeEnrollments: enrollments.length,
        totalArticlesRead: distinctArticlesRead.size,
        weekStreak: streak,
        recentClasses,
        shareableClasses: classSummaries,
        unreadMessages: totalUnreadMessages,
        todayHistory,
        studySummary,
      });
    }

    // 1. Fetch all classes owned by the tutor (Existing logic for TUTOR)
    const classes = await prisma.class.findMany({
      where: { tutorUserId: userId },
      include: {
        book: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const openClassesCount = classes.filter((c) => c.status === "OPEN").length;
    
    // Sum the enrolledCount across all classes
    const totalStudents = classes.reduce((sum, c) => sum + (c.enrolledCount || 0), 0);

    // Filter recent classes for display
    const recentClasses = classes.slice(0, 3).map((c) => ({
      id: c.classId,
      name: c.title || c.book?.title || "Untitled Class",
      status: c.status.toLowerCase(), // OPEN -> open
      students: c.enrolledCount,
      nextSession: formatNextSession(c.scheduleDescription, (c as any).scheduleData),
    }));

    const [unreadMessages, classesNeedingSetup] = await Promise.all([
      getUnreadMessageCount(userId),
      getClassesNeedingSetup(classes),
    ]);

    const classesThisWeek = classes.length > 0 ? Math.min(classes.length, 5) : 0;

    return res.status(200).json({
      openClasses: openClassesCount,
      totalStudents,
      classesThisWeek,
      recentClasses,
      unreadMessages,
      classesNeedingSetup,
    });
  } catch (error_err) {
    const error = error_err as Error & { code?: string; details?: string; };
    logger.error("Dashboard Summary Error:", error);
    return res.status(500).json({
      error: { code: "INTERNAL_SERVER_ERROR", message: error.message },
    });
  }
}
export async function getStudentProgress(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const requestedClassId = typeof req.query.classId === "string" ? req.query.classId : null;
    const requestedCycleId = typeof req.query.cycleId === "string" ? req.query.cycleId : null;

    // 1. Fetch ALL active enrollments so the frontend can show a class picker
    const allEnrollments = await prisma.enrollment.findMany({
      where: { studentUserId: userId, status: "ACTIVE" },
      include: {
        class: {
          include: {
            book: { include: { series: true } },
            bookCycles: {
              include: { book: { include: { series: true } } },
              orderBy: { sequence: "asc" },
            },
          }
        },
        packageAccess: true,
      },
      orderBy: { createdAt: "desc" }
    }) as any[];

    const enrolledClasses = allEnrollments.map((e: any) => ({
      classId: e.class.classId,
      name: e.class.title || e.class.book?.title || "Untitled Class",
      cefr: (isStorytimeBook(e.class.book?.bookCode) ? "" : e.class.book?.series?.cefrLevel || "A1"),
      bookTitle: e.class.book?.title || null,
      seriesColor: (() => {
        const c: Record<string, string> = { A1: "#06c755", A2: "#10b981", B1: "#3b82f6", B2: "#8b5cf6", C1: "#f59e0b", C2: "#ef4444" };
        return c[(isStorytimeBook(e.class.book?.bookCode) ? "" : e.class.book?.series?.cefrLevel || "A1")] ?? "#06c755";
      })(),
    }));

    if (allEnrollments.length === 0) {
      return res.status(200).json({
        enrolledClasses: [],
        selectedClassId: null,
        stats: { articlesRead: 0, totalArticles: 0, totalMinutes: 0, weekStreak: 0, level: "N/A", cefr: "N/A", seriesColor: "#06c755", nextMilestone: { at: 5, reward: "⭐ Milestone" } },
        weeklyActivity: [],
        articles: []
      });
    }

    // Pick the requested class, or fall back to the most recent enrollment
    const enrollment = requestedClassId
      ? allEnrollments.find((e: any) => e.class.classId === requestedClassId) || allEnrollments[0]
      : allEnrollments[0];

    const classCycles = enrollment.class.bookCycles?.length
      ? enrollment.class.bookCycles
      : [{
          classBookCycleId: null,
          bookId: enrollment.class.bookId,
          sequence: 1,
          status: "OPEN",
          book: enrollment.class.book,
        }];
    const activeAccessCycleIds = new Set(
      (enrollment.packageAccess || [])
        .filter((access: any) => access.status === "ACTIVE")
        .map((access: any) => access.classBookCycleId),
    );
    const canAccessCycle = (cycle: any) =>
      cycle.sequence === 1 && cycle.bookId === enrollment.class.bookId ||
      activeAccessCycleIds.has(cycle.classBookCycleId);
    const classParticipations = await prisma.sessionParticipant.findMany({
      where: {
        studentUserId: userId,
        session: { status: "FINISHED", classId: enrollment.class.classId },
      },
      include: { session: true },
      orderBy: { joinedAt: "desc" },
    }) as any[];
    const latestCompletedSession = classParticipations[0]?.session;
    const mostRecentlyStudiedCycle = latestCompletedSession
      ? classCycles.find((cycle: any) => canAccessCycle(cycle) && (
          sessionBelongsToBookCycle(latestCompletedSession, cycle)
        ))
      : null;
    const selectedCycle = requestedCycleId
      ? classCycles.find((cycle: any) => cycle.classBookCycleId === requestedCycleId && canAccessCycle(cycle))
      : mostRecentlyStudiedCycle || [...classCycles].reverse().find(canAccessCycle);
    const activeCycle = selectedCycle || classCycles[0];
    const book = activeCycle.book;

    // 2. Only include sessions from the selected class. Progress must never bleed
    // across another class that happens to use the same book.
    const participationBelongsToCycle = (participation: any, cycle: any) => {
      return sessionBelongsToBookCycle(participation.session, cycle);
    };
    const participations = classParticipations.filter((participation) =>
      participationBelongsToCycle(participation, activeCycle),
    );

    const distinctArticlesRead = new Set(
      participations.map(p => p.session.articleId),
    );

    // Calculate real session durations from timestamps (cap at 90 min each)
    const sessionDurations = new Map<string, number>();
    for (const p of participations) {
      const sid = p.session.sessionId;
      if (!sessionDurations.has(sid)) {
        const start = new Date(p.session.createdAt).getTime();
        const end   = new Date(p.session.updatedAt).getTime();
        const mins  = Math.min(Math.round((end - start) / 60000), 90);
        sessionDurations.set(sid, mins > 0 ? mins : 25);
      }
    }
    const totalMinutes = Array.from(sessionDurations.values()).reduce((s, m) => s + m, 0);

    // Per-article duration: use the session that covered it
    const articleMinutes = new Map<string, number>();
    for (const p of participations) {
      const aid = p.session.articleId;
      if (!articleMinutes.has(aid)) {
        articleMinutes.set(aid, sessionDurations.get(p.session.sessionId) ?? 25);
      }
    }

    // 3. Get Book Articles — natural sort on trailing number in articleId
    const [dbArticles, cycleArticles, assessmentAttempts] = await Promise.all([
      prisma.article.findMany({
        where: { bookId: book.bookId },
        orderBy: [
          { createdAt: "asc" },
          { articleId: "asc" }
        ],
      }),
      prisma.article.findMany({
        where: { bookId: { in: classCycles.map((cycle: any) => cycle.bookId) } },
        select: { bookId: true, articleId: true },
      }),
      activeCycle.classBookCycleId
        ? prisma.assessmentAttempt.findMany({
            where: {
              classBookCycleId: activeCycle.classBookCycleId,
              studentUserId: userId,
              submittedAt: { not: null },
            },
            select: { articleId: true },
          })
        : Promise.resolve([]),
    ]);

    const submittedAssessmentArticleIds = new Set(assessmentAttempts.map((attempt) => attempt.articleId));
    const supportedAssessmentArticleIds = assessmentArticleIds();

    const orderedArticles = dbArticles
      .filter(isCatalogArticleVisible)
      .sort(compareArticlesByCatalogOrder);
    const articles = orderedArticles.map((art, idx) => {
      const isRead = distinctArticlesRead.has(art.articleId);
      return {
        id: art.articleId,
        no: idx + 1,
        title: art.title || "Untitled",
        done: isRead,
        minutes: isRead ? (articleMinutes.get(art.articleId) ?? 25) : 0,
        assessmentSupported: supportedAssessmentArticleIds.has(art.articleId),
        assessmentDone: submittedAssessmentArticleIds.has(art.articleId),
      };
    });

    // 4. Weekly Activity & Streak
    const now = new Date();
    const currentDay = now.getDay(); 
    const diffToMon = (currentDay === 0 ? -6 : 1) - currentDay;
    const monday = new Date(now);
    monday.setDate(now.getDate() + diffToMon);
    monday.setHours(0,0,0,0);

    const days = ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา'];
    const weeklyActivity = days.map((label, i) => {
      const dayDateStart = new Date(monday);
      dayDateStart.setDate(monday.getDate() + i);
      const dayDateEnd = new Date(dayDateStart);
      dayDateEnd.setDate(dayDateStart.getDate() + 1);

      const minsForDay = participations
        .filter(p => {
          const joined = new Date(p.joinedAt);
          return joined >= dayDateStart && joined < dayDateEnd;
        })
        .reduce((sum, p) => sum + (sessionDurations.get(p.session.sessionId) ?? 25), 0);
      
      return {
        day: label,
        minutes: minsForDay,
        active: minsForDay > 0
      };
    });

    // True consecutive streak logic
    const getWeekId = (d: Date) => {
      const copy = new Date(d);
      copy.setHours(0,0,0,0);
      const firstJan = new Date(copy.getFullYear(), 0, 1);
      return `${copy.getFullYear()}-W${Math.ceil((((copy.getTime() - firstJan.getTime()) / 86400000) + firstJan.getDay() + 1) / 7)}`;
    };

    const activeWeeks = new Set(participations.map((p: any) => getWeekId(new Date(p.joinedAt || p.session?.createdAt))));
    
    let streak = 0;
    let checkDate = new Date(now);
    while (true) {
      const weekId = getWeekId(checkDate);
      if (activeWeeks.has(weekId)) {
        streak++;
        checkDate.setDate(checkDate.getDate() - 7); 
      } else {
        break;
      }
    }

    const articlesRead = articles.filter(a => a.done).length;
    const totalArticles = orderedArticles.length || book.articleCount || 10;
    const cycleArticleIds = new Map<string, Set<string>>();
    for (const article of cycleArticles) {
      if (!isCatalogArticleVisible(article)) continue;
      const ids = cycleArticleIds.get(article.bookId) ?? new Set<string>();
      ids.add(article.articleId);
      cycleArticleIds.set(article.bookId, ids);
    }
    const bookCycles = classCycles.map((cycle: any) => {
      const articleIds = cycleArticleIds.get(cycle.bookId) ?? new Set<string>();
      const completedArticles = [...articleIds].filter((articleId) =>
        classParticipations.some((p) =>
          participationBelongsToCycle(p, cycle) &&
          p.session.articleId === articleId,
        ),
      ).length;
      const cycleTotal = articleIds.size || cycle.book?.articleCount || 0;
      return {
        id: cycle.classBookCycleId || `base-${cycle.bookId}`,
        title: cycle.book?.title || "Untitled Book",
        bookCode: cycle.book?.bookCode,
        cefr: (isStorytimeBook(cycle.book?.bookCode) ? "" : cycle.book?.series?.cefrLevel || "A1"),
        sequence: cycle.sequence,
        status: String(cycle.status || "OPEN").toLowerCase(),
        hasAccess: canAccessCycle(cycle),
        completedArticles,
        totalArticles: cycleTotal,
        percent: cycleTotal ? Math.round((completedArticles / cycleTotal) * 100) : 0,
        isComplete: cycleTotal > 0 && completedArticles >= cycleTotal,
      };
    });
    const isBookComplete = totalArticles > 0 && articlesRead >= totalArticles;
    const nextAvailableBookCycleId = isBookComplete
      ? bookCycles.find((cycle: any) => cycle.sequence > activeCycle.sequence && cycle.hasAccess)?.id ?? null
      : null;

    // Color varies by CEFR level
    const cefrColors: Record<string, string> = {
      A1: "#06c755", A2: "#10b981",
      B1: "#3b82f6", B2: "#8b5cf6",
      C1: "#f59e0b", C2: "#ef4444",
    };
    const cefr = (isStorytimeBook(book.bookCode) ? "" : book.series?.cefrLevel || "A1");
    const seriesColor = cefrColors[cefr] ?? "#06c755";

    // Next milestone: every 5 articles, or the final article
    const nextMilestoneAt = Math.min(
      Math.ceil((articlesRead + 1) / 5) * 5,
      totalArticles,
    );
    const isFinalStretch = nextMilestoneAt === totalArticles;
    const nextMilestone = {
      at: nextMilestoneAt,
      reward: isFinalStretch ? "🎓 จบระดับ!" : `⭐ รางวัล Milestone บทที่ ${nextMilestoneAt}`,
    };

    return res.status(200).json({
      enrolledClasses,
      selectedClassId: enrollment.class.classId,
      selectedBookCycleId: activeCycle.classBookCycleId || `base-${activeCycle.bookId}`,
      bookCycles,
      nextAvailableBookCycleId,
      stats: {
        articlesRead,
        totalArticles,
        weekStreak: streak,
        totalMinutes,
        level: book.title || "Reading",
        cefr,
        seriesColor,
        nextMilestone,
        isBookComplete,
      },
      weeklyActivity,
      articles,
    });

  } catch (error_err) {
    const error = error_err as Error & { code?: string; details?: string; };
    logger.error("Get Student Progress Error:", error);
    return res.status(500).json({
      error: { code: "INTERNAL_SERVER_ERROR", message: "Could not fetch progress" },
    });
  }
}

/**
 * GET /v1/student/articles/:articleId
 * Returns article content + session history (pre-class or review mode).
 */
export async function getStudentArticle(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { articleId } = req.params;

    // Resolve the article to a book the caller is entitled to before reading
    // the external article store.  The old code fetched the complete article
    // first, which made the authorization check ineffective.
    const access = await resolveArticleAccess(userId, req.user?.role, articleId);
    if (access.length === 0) {
      const knownArticle = await prisma.article.findFirst({
        where: { articleId },
        select: { articleId: true },
      });
      if (!knownArticle) {
        return res.status(404).json({ error: "Article not found" });
      }
      return res.status(403).json({ error: "You do not have access to this article" });
    }

    const authorizedBookIds = new Set(access.map((item) => item.bookId));
    const authorizedClassIds = new Set(
      access.flatMap((item) => Array.from(item.classIds)),
    );
    const authorizedBookId = access[0].bookId;
    const articleData = await getArticleDetails(articleId, authorizedBookId).catch(() => null);
    if (!articleData) {
      return res.status(404).json({ error: "Article not found" });
    }

    // Check if the student has a FINISHED session for this article
    const participant = await (prisma.sessionParticipant as any).findFirst({
      where: {
        studentUserId: userId,
        session: {
          articleId,
          status: "FINISHED",
          OR: [
            { bookId: { in: Array.from(authorizedBookIds) } },
            { bookId: null },
          ],
          ...(authorizedClassIds.size > 0
            ? { classId: { in: Array.from(authorizedClassIds) } }
            : {}),
        },
      },
      include: { session: true },
      orderBy: { joinedAt: "desc" },
    });

    if (!participant) {
      return res.status(200).json({
        article: redactArticleAnswers(articleData),
        mode: "pre-class",
        session: null,
      });
    }

    // Fetch the student's answers for the session (phases with questions)
    const answers = await (prisma.sessionAnswer as any).findMany({
      where: { sessionId: participant.sessionId, studentUserId: userId },
      orderBy: { phase: "asc" },
    });

    return res.status(200).json({
      article: articleData,
      mode: "review",
      session: {
        sessionId: participant.sessionId,
        score: participant.score,
        finishedAt: participant.session.updatedAt,
        answers: answers.map((a: any) => ({
          phase: a.phase,
          questionText: a.questionText,
          answerText: a.answerText,
          correctAnswer: a.correctAnswer,
          isCorrect: a.isCorrect,
          score: a.score,
          aiFeedback: a.aiFeedback,
          kind: getSessionAnswerKind(a),
        })),
      },
    });
  } catch (error_err) {
    const error = error_err as Error & { code?: string; details?: string; };
    logger.error("Get Student Article Error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * POST /v1/student/share-link
 * Returns (or creates) a shareable referral URL for the student's active class.
 */
export async function generateStudentShareLink(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { classId } = req.body;

    // Find the enrollment to confirm the student is actually in this class
    const enrollment = await prisma.enrollment.findFirst({
      where: {
        studentUserId: userId,
        status: "ACTIVE",
        ...(classId ? { classId } : {}),
      },
      include: { class: true },
      orderBy: { createdAt: "desc" },
    }) as any;

    if (!enrollment) {
      return res.status(404).json({ error: "No active enrollment found" });
    }

    const targetClass = enrollment.class;

    // Reuse an existing ACTIVE referral for this class if one exists
    let referral = await (prisma.referral as any).findFirst({
      where: { classId: targetClass.classId, status: "ACTIVE" },
    });

    if (!referral) {
      referral = await (prisma.referral as any).create({
        data: {
          token: uuidv4(),
          classId: targetClass.classId,
          tutorUserId: targetClass.tutorUserId,
          status: "ACTIVE",
        },
      });
    }

    const baseUrl = getStudentAppBaseUrl();
    const params = new URLSearchParams({
      classId: targetClass.classId,
      referralToken: referral.token,
    });
    const url = `${baseUrl}/enroll?${params.toString()}`;

    return res.status(200).json({
      url,
      token: referral.token,
      className: targetClass.title,
    });
  } catch (error_err) {
    const error = error_err as Error & { code?: string; details?: string; };
    logger.error("Generate Student Share Link Error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}
