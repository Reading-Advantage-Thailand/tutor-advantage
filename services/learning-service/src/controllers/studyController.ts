import { logger } from "@tutor-advantage/shared-config";
import { Response } from "express";
import { prisma } from "@tutor-advantage/database";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { DEMO_LESSONS } from "../services/demoLessons";
import { getArticleDetails } from "../services/ReadingAdvantageDB";
import { bangkokDateKey, bangkokWeekStartKey } from "../services/bangkokTime";
import { compareArticlesByCatalogOrder, isCatalogArticleVisible } from "./classController";
import { resolveArticleAccess, sessionBelongsToBookCycle } from "./dashboardController";

const PLAYABLE_ARCADE_GAMES: ReadonlyArray<{
  gameId: string;
  category: "vocabulary" | "sentence";
}> = [
  { gameId: "dragon-flight", category: "vocabulary" },
  { gameId: "rune-match", category: "vocabulary" },
  { gameId: "wizard-vs-zombie", category: "vocabulary" },
  { gameId: "enchanted-library", category: "vocabulary" },
  { gameId: "castle-defense", category: "sentence" },
  { gameId: "potion-rush", category: "sentence" },
  { gameId: "rune-forge-chamber", category: "sentence" },
];

const PLAYABLE_GAME_MAP = new Map(
  PLAYABLE_ARCADE_GAMES.map((g) => [g.gameId, g.category]),
);

function isMissingTableError(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  if (!err) return false;
  return (
    err.code === "P2021" ||
    Boolean(err.message && /does not exist|solo_game_progress|study_term_mastery/i.test(err.message))
  );
}

export function normalizeTermKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 160);
}

function extractWordFields(rawWord: unknown, idx: number): {
  termKey: string;
  term: string;
  meaning: string;
  example: string | null;
  audioUrl: string | null;
} | null {
  if (!rawWord || typeof rawWord !== "object") return null;
  const w = rawWord as Record<string, unknown>;
  const term = String(w.vocabulary ?? w.word ?? w.term ?? w.text ?? "").trim();
  if (!term) return null;
  const defObj = w.definition && typeof w.definition === "object" ? (w.definition as Record<string, unknown>) : null;
  const meaning = String(
    defObj?.th ?? w.definition_th ?? w.meaning_th ?? w.thaiMeaning ?? w.thai ?? w.translation ?? (typeof w.definition === "string" ? w.definition : "") ?? w.meaning ?? "",
  ).trim();
  const example = String(w.example ?? w.sentence ?? w.exampleSentence ?? "").trim() || null;
  const audioUrl = String(w.audioUrl ?? w.audio_url ?? w.audio ?? "").trim() || null;
  return {
    termKey: normalizeTermKey(term) || `vocab-${idx}`,
    term,
    meaning: meaning || "คำศัพท์จากบทเรียน",
    example,
    audioUrl,
  };
}

function extractSentenceText(rawSentence: unknown): string {
  if (typeof rawSentence === "string") return rawSentence.trim();
  if (!rawSentence || typeof rawSentence !== "object") return "";
  const s = rawSentence as Record<string, unknown>;
  return String(s.sentences ?? s.text ?? s.sentence ?? "").trim();
}

function computeWeekStreak(dates: Date[], now = new Date()): number {
  const getWeekId = (d: Date) => {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    const firstJan = new Date(copy.getFullYear(), 0, 1);
    return `${copy.getFullYear()}-W${Math.ceil(((copy.getTime() - firstJan.getTime()) / 86400000 + firstJan.getDay() + 1) / 7)}`;
  };
  const activeWeeks = new Set(dates.map((d) => getWeekId(d)));
  let streak = 0;
  const checkDate = new Date(now);
  while (activeWeeks.has(getWeekId(checkDate))) {
    streak++;
    checkDate.setDate(checkDate.getDate() - 7);
  }
  return streak;
}

/**
 * GET /v1/student/study/:articleId
 * Resolves the target article (or "current" / classId fallback), its vocabulary and
 * sentences, Smart Review mastery state, and Solo Arcade personal bests.
 */
export async function getStudentStudyHub(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Unauthorized" } });
    }

    const rawParamId = String(req.params.articleId || "current").trim();
    const requestedClassId = typeof req.query.classId === "string" ? req.query.classId : null;
    const requestedCycleId = typeof req.query.cycleId === "string" ? req.query.cycleId : null;

    // 1. Load active enrollments to determine available lessons and week streak
    const enrollments = (await prisma.enrollment.findMany({
      where: { studentUserId: userId, status: "ACTIVE" },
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
    })) as any[];

    if (enrollments.length === 0 && req.user?.role !== "ADMIN") {
      return res.status(404).json({
        error: { code: "NO_ACTIVE_ENROLLMENT", message: "ยังไม่มีคลาสที่กำลังเรียนอยู่" },
      });
    }

    const matchedEnrollmentByParam = enrollments.find((e) => e.class?.classId === rawParamId);
    const enrollment = requestedClassId
      ? enrollments.find((e) => e.class?.classId === requestedClassId) || matchedEnrollmentByParam || enrollments[0]
      : matchedEnrollmentByParam || enrollments[0];

    let resolvedArticleId = rawParamId;
    let selectedClassId: string | null = enrollment?.class?.classId ?? null;
    let selectedBookCycleId: string | null = null;
    let bookTitle = enrollment?.class?.book?.title || "Reading Advantage";
    let cefr = enrollment?.class?.book?.series?.cefrLevel || "A1";
    let weekStreak = 0;
    let availableArticles: Array<{
      id: string;
      no: number;
      title: string;
      done: boolean;
      current: boolean;
      unlocked: boolean;
    }> = [];

    if (enrollment) {
      const classCycles = enrollment.class.bookCycles?.length
        ? enrollment.class.bookCycles
        : [
            {
              classBookCycleId: null,
              bookId: enrollment.class.bookId,
              sequence: 1,
              status: "OPEN",
              book: enrollment.class.book,
            },
          ];
      const activeAccessCycleIds = new Set(
        (enrollment.packageAccess || [])
          .filter((a: any) => a.status === "ACTIVE")
          .map((a: any) => a.classBookCycleId),
      );
      const canAccessCycle = (cycle: any) =>
        (cycle.sequence === 1 && cycle.bookId === enrollment.class.bookId) ||
        activeAccessCycleIds.has(cycle.classBookCycleId);

      const classParticipations = (await prisma.sessionParticipant.findMany({
        where: {
          studentUserId: userId,
          session: { status: "FINISHED", classId: enrollment.class.classId },
        },
        include: { session: true },
        orderBy: { joinedAt: "desc" },
      })) as any[];

      const latestSession = classParticipations[0]?.session;
      const mostRecentCycle = latestSession
        ? classCycles.find((c: any) => canAccessCycle(c) && sessionBelongsToBookCycle(latestSession, c))
        : null;
      const selectedCycle = requestedCycleId
        ? classCycles.find((c: any) => c.classBookCycleId === requestedCycleId && canAccessCycle(c))
        : mostRecentCycle || [...classCycles].reverse().find(canAccessCycle);
      const activeCycle = selectedCycle || classCycles[0];

      selectedBookCycleId = activeCycle.classBookCycleId || `base-${activeCycle.bookId}`;
      bookTitle = activeCycle.book?.title || bookTitle;
      cefr = activeCycle.book?.series?.cefrLevel || cefr;

      const cycleParticipations = classParticipations.filter((p) =>
        sessionBelongsToBookCycle(p.session, activeCycle),
      );
      weekStreak = computeWeekStreak(
        cycleParticipations.map((p) => new Date(p.joinedAt || p.session?.createdAt || Date.now())),
      );

      const completedIds = new Set(cycleParticipations.map((p) => p.session.articleId));
      const dbArticles = await prisma.article.findMany({
        where: { bookId: activeCycle.book.bookId },
        orderBy: [{ createdAt: "asc" }, { articleId: "asc" }],
      });
      const ordered = dbArticles.filter(isCatalogArticleVisible).sort(compareArticlesByCatalogOrder);

      let foundCurrent = false;
      availableArticles = ordered.map((art, idx) => {
        const done = completedIds.has(art.articleId);
        const current = !done && !foundCurrent;
        if (current) foundCurrent = true;
        return {
          id: art.articleId,
          no: idx + 1,
          title: art.title || `Lesson ${idx + 1}`,
          done,
          current,
          unlocked: done || current || idx === 0,
        };
      });

      const asksForDefault =
        rawParamId === "current" ||
        rawParamId === "default" ||
        Boolean(matchedEnrollmentByParam) ||
        !ordered.some((a) => a.articleId === rawParamId);

      if (asksForDefault && availableArticles.length > 0) {
        // Check if rawParamId exists in any other accessible book before overriding
        const directAccess =
          rawParamId !== "current" && rawParamId !== "default" && !matchedEnrollmentByParam
            ? await resolveArticleAccess(userId, req.user?.role, rawParamId)
            : [];
        if (directAccess.length === 0) {
          const lastDone = [...availableArticles].reverse().find((a) => a.done);
          const currentArt = availableArticles.find((a) => a.current);
          resolvedArticleId = (lastDone || currentArt || availableArticles[0]).id;
        }
      }
    }

    // 2. Verify access to resolvedArticleId
    const access = await resolveArticleAccess(userId, req.user?.role, resolvedArticleId);
    if (access.length === 0) {
      const known = await prisma.article.findFirst({
        where: { articleId: resolvedArticleId },
        select: { articleId: true },
      });
      if (!known) {
        return res.status(404).json({ error: { code: "ARTICLE_NOT_FOUND", message: "ไม่พบบทเรียนนี้" } });
      }
      return res.status(403).json({ error: { code: "FORBIDDEN", message: "คุณยังไม่มีสิทธิ์เข้าถึงบทเรียนนี้" } });
    }

    const authorizedBookId = access[0].bookId;
    let articleData = (await getArticleDetails(resolvedArticleId, authorizedBookId).catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!articleData && process.env.NODE_ENV !== "production") {
      const dbArt = await prisma.article
        .findFirst({
          where: { articleId: resolvedArticleId },
          select: { articleId: true, title: true },
        })
        .catch(() => null);
      if (dbArt) {
        const matchedDemo =
          DEMO_LESSONS.find((d) => d.cefr.toUpperCase() === String(cefr || "A1").toUpperCase()) ||
          DEMO_LESSONS[0];
        if (matchedDemo) {
          articleData = {
            ...matchedDemo.article,
            id: resolvedArticleId,
            title: dbArt.title || matchedDemo.article.title,
          };
        }
      }
    }
    if (!articleData) {
      return res.status(404).json({ error: { code: "ARTICLE_NOT_FOUND", message: "ไม่พบเนื้อหาบทเรียนนี้" } });
    }

    // 3. Load student's past class answers, term mastery, and solo arcade progress
    const [latestParticipant, savedMastery, savedArcade] = await Promise.all([
      (prisma.sessionParticipant as any)
        .findFirst({
          where: {
            studentUserId: userId,
            session: { articleId: resolvedArticleId, status: "FINISHED" },
          },
          include: { session: true },
          orderBy: { joinedAt: "desc" },
        })
        .catch(() => null),
      (prisma as any).studyTermMastery
        ? (prisma as any).studyTermMastery
            .findMany({
              where: { studentUserId: userId, articleId: resolvedArticleId },
            })
            .catch((err: unknown) => {
              if (isMissingTableError(err)) return [];
              throw err;
            })
        : Promise.resolve([]),
      (prisma as any).soloGameProgress
        ? (prisma as any).soloGameProgress
            .findMany({
              where: { studentUserId: userId, articleId: resolvedArticleId },
            })
            .catch((err: unknown) => {
              if (isMissingTableError(err)) return [];
              throw err;
            })
        : Promise.resolve([]),
    ]);

    const classWrongAnswers: Array<{ questionText?: string | null; correctAnswer?: string | null }> =
      latestParticipant
        ? await (prisma.sessionAnswer as any)
            .findMany({
              where: {
                sessionId: latestParticipant.sessionId,
                studentUserId: userId,
                isCorrect: false,
              },
              select: { questionText: true, correctAnswer: true },
            })
            .catch(() => [])
        : [];

    // 4. Build normalized vocabulary & sentence mastery items
    const contentObj =
      articleData.content && typeof articleData.content === "object"
        ? (articleData.content as Record<string, unknown>)
        : {};
    const rawWords = Array.isArray(articleData.words)
      ? articleData.words
      : Array.isArray(contentObj.words)
        ? contentObj.words
        : [];
    const rawSentences = Array.isArray(articleData.sentences)
      ? articleData.sentences
      : Array.isArray(contentObj.sentences)
        ? contentObj.sentences
        : [];

    const masteryByKey = new Map<string, any>(
      (savedMastery as any[]).map((row) => [normalizeTermKey(row.termKey), row]),
    );

    const missedGameTerms = new Map<string, string>();
    for (const row of savedArcade as any[]) {
      if (Array.isArray(row.missedTerms)) {
        for (const item of row.missedTerms) {
          if (item && typeof item.term === "string" && item.term.trim()) {
            missedGameTerms.set(normalizeTermKey(item.term), String(item.meaning || "").trim());
          }
        }
      }
    }

    const wrongClassTerms = new Set<string>();
    for (const ans of classWrongAnswers) {
      if (ans.correctAnswer) wrongClassTerms.add(normalizeTermKey(String(ans.correctAnswer)));
    }

    type MasteryItem = {
      termKey: string;
      kind: "VOCAB" | "SENTENCE";
      term: string;
      meaning: string;
      example: string | null;
      audioUrl: string | null;
      status: "NEEDS_REVIEW" | "LEARNING" | "MASTERED";
      source: "MISSED_IN_GAME" | "MISSED_IN_CLASS" | "LESSON_VOCAB" | "LESSON_SENTENCE";
      correctStreak: number;
      reviewCount: number;
    };

    const items: MasteryItem[] = [];
    const seenKeys = new Set<string>();

    rawWords.forEach((rawWord, idx) => {
      const parsed = extractWordFields(rawWord, idx);
      if (!parsed || seenKeys.has(parsed.termKey)) return;
      seenKeys.add(parsed.termKey);

      const saved = masteryByKey.get(parsed.termKey);
      const inGameMissed = missedGameTerms.has(parsed.termKey);
      const inClassMissed = wrongClassTerms.has(parsed.termKey);

      const source: MasteryItem["source"] = inGameMissed
        ? "MISSED_IN_GAME"
        : inClassMissed
          ? "MISSED_IN_CLASS"
          : "LESSON_VOCAB";

      let status: MasteryItem["status"] = "LEARNING";
      if (saved?.status === "MASTERED" || saved?.status === "NEEDS_REVIEW" || saved?.status === "LEARNING") {
        status = saved.status;
      } else if (inGameMissed || inClassMissed) {
        status = "NEEDS_REVIEW";
      }

      items.push({
        termKey: parsed.termKey,
        kind: "VOCAB",
        term: parsed.term,
        meaning: parsed.meaning,
        example: parsed.example,
        audioUrl: parsed.audioUrl,
        status,
        source,
        correctStreak: Number(saved?.correctStreak ?? 0),
        reviewCount: Number(saved?.reviewCount ?? 0),
      });
    });

    // Include any missed game terms that weren't in the primary words array
    for (const [termKey, meaning] of missedGameTerms.entries()) {
      if (seenKeys.has(termKey)) continue;
      seenKeys.add(termKey);
      const saved = masteryByKey.get(termKey);
      items.push({
        termKey,
        kind: "VOCAB",
        term: termKey,
        meaning: meaning || "คำที่ตอบพลาดในเกม",
        example: null,
        audioUrl: null,
        status: saved?.status === "MASTERED" ? "MASTERED" : "NEEDS_REVIEW",
        source: "MISSED_IN_GAME",
        correctStreak: Number(saved?.correctStreak ?? 0),
        reviewCount: Number(saved?.reviewCount ?? 0),
      });
    }

    // Add up to 4 key sentences from the article for sentence structure review
    rawSentences.slice(0, 4).forEach((rawSent, idx) => {
      const text = extractSentenceText(rawSent);
      if (!text || text.split(/\s+/).length < 4) return;
      const termKey = `sentence-${idx + 1}`;
      if (seenKeys.has(termKey)) return;
      seenKeys.add(termKey);
      const saved = masteryByKey.get(termKey);
      items.push({
        termKey,
        kind: "SENTENCE",
        term: text,
        meaning: `ประโยคสำคัญจากเนื้อเรื่อง (#${idx + 1})`,
        example: null,
        audioUrl: null,
        status:
          saved?.status === "MASTERED"
            ? "MASTERED"
            : saved?.status === "NEEDS_REVIEW"
              ? "NEEDS_REVIEW"
              : "LEARNING",
        source: "LESSON_SENTENCE",
        correctStreak: Number(saved?.correctStreak ?? 0),
        reviewCount: Number(saved?.reviewCount ?? 0),
      });
    });

    // Sort priority: NEEDS_REVIEW first, then LEARNING, then MASTERED
    const statusOrder: Record<MasteryItem["status"], number> = {
      NEEDS_REVIEW: 0,
      LEARNING: 1,
      MASTERED: 2,
    };
    items.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);

    const masteredCount = items.filter((i) => i.status === "MASTERED").length;
    const needsReviewCount = items.filter((i) => i.status === "NEEDS_REVIEW").length;
    const learningCount = items.filter((i) => i.status === "LEARNING").length;

    // 5. Build Solo Arcade game progress list for all 7 playable games
    const arcadeByGameId = new Map<string, any>(
      (savedArcade as any[]).map((row) => [String(row.gameId), row]),
    );
    const games = PLAYABLE_ARCADE_GAMES.map(({ gameId, category }) => {
      const saved = arcadeByGameId.get(gameId);
      return {
        gameId,
        category,
        bestScore: Number(saved?.bestScore ?? 0),
        bestCorrect: Number(saved?.bestCorrect ?? 0),
        bestTotal: Number(saved?.bestTotal ?? 0),
        bestDurationMs: Number(saved?.bestDurationMs ?? 0),
        lastScore: Number(saved?.lastScore ?? 0),
        playCount: Number(saved?.playCount ?? 0),
        lastPlayedAt: saved?.lastPlayedAt ? new Date(saved.lastPlayedAt).toISOString() : null,
      };
    });

    const matchedNavArticle = availableArticles.find((a) => a.id === resolvedArticleId);

    return res.status(200).json({
      article: {
        id: resolvedArticleId,
        no: matchedNavArticle?.no ?? 1,
        title: String(articleData.title || matchedNavArticle?.title || "Untitled Lesson"),
        bookTitle,
        cefr: String(articleData.cefr_level || cefr || "A1"),
        passage: typeof articleData.passage === "string" ? articleData.passage : null,
        words: rawWords,
        sentences: rawSentences,
      },
      classId: selectedClassId,
      bookCycleId: selectedBookCycleId,
      weekStreak,
      availableArticles,
      mastery: {
        masteredCount,
        learningCount,
        needsReviewCount,
        totalTerms: items.length,
        items,
      },
      arcade: {
        games,
      },
    });
  } catch (error) {
    logger.error("Get Student Study Hub Error:", error);
    return res.status(500).json({
      error: { code: "INTERNAL_SERVER_ERROR", message: "ไม่สามารถโหลดข้อมูลการฝึกฝนได้" },
    });
  }
}

/**
 * POST /v1/student/study/:articleId/review
 * Saves Smart Review flashcard/quiz outcomes for an article.
 */
export async function saveStudentStudyReview(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Unauthorized" } });
    }

    const articleId = String(req.params.articleId || "").trim();
    const updates = Array.isArray(req.body?.updates) ? req.body.updates : null;
    if (!articleId || !updates || updates.length === 0 || updates.length > 100) {
      return res.status(400).json({
        error: { code: "VALIDATION_FAILED", message: "รายการคำศัพท์ที่ส่งมาไม่ถูกต้อง" },
      });
    }

    const access = await resolveArticleAccess(userId, req.user?.role, articleId);
    if (access.length === 0) {
      return res.status(403).json({
        error: { code: "FORBIDDEN", message: "คุณไม่มีสิทธิ์บันทึกผลของบทเรียนนี้" },
      });
    }

    const now = new Date();
    let updatedCount = 0;

    if ((prisma as any).studyTermMastery) {
      for (const item of updates) {
        const termKey = normalizeTermKey(String(item?.termKey || ""));
        if (!termKey) continue;
        const kind = item?.kind === "SENTENCE" ? "SENTENCE" : "VOCAB";
        const remembered = Boolean(item?.remembered);

        try {
          const existing = await (prisma as any).studyTermMastery.findUnique({
            where: {
              studentUserId_articleId_termKey: {
                studentUserId: userId,
                articleId,
                termKey,
              },
            },
          });

          const nextStreak = remembered ? Number(existing?.correctStreak ?? 0) + 1 : 0;
          const nextStatus = remembered ? "MASTERED" : "NEEDS_REVIEW";

          await (prisma as any).studyTermMastery.upsert({
            where: {
              studentUserId_articleId_termKey: {
                studentUserId: userId,
                articleId,
                termKey,
              },
            },
            create: {
              studentUserId: userId,
              articleId,
              termKey,
              kind,
              status: nextStatus,
              correctStreak: nextStreak,
              reviewCount: 1,
              lastReviewedAt: now,
            },
            update: {
              kind,
              status: nextStatus,
              correctStreak: nextStreak,
              reviewCount: Number(existing?.reviewCount ?? 0) + 1,
              lastReviewedAt: now,
            },
          });
          updatedCount++;
        } catch (err) {
          if (isMissingTableError(err)) break;
          throw err;
        }
      }
    }

    return res.status(200).json({
      updated: updatedCount,
    });
  } catch (error) {
    logger.error("Save Student Study Review Error:", error);
    return res.status(500).json({
      error: { code: "INTERNAL_SERVER_ERROR", message: "ไม่สามารถบันทึกผลการทบทวนได้" },
    });
  }
}

/**
 * POST /v1/student/study/:articleId/arcade
 * Saves a Solo Arcade game result, calculates Personal Best, and feeds any
 * missed terms into Smart Review (StudyTermMastery = NEEDS_REVIEW).
 */
export async function saveStudentSoloArcadeResult(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Unauthorized" } });
    }

    const articleId = String(req.params.articleId || "").trim();
    const gameId = String(req.body?.gameId || "").trim();
    const expectedCategory = PLAYABLE_GAME_MAP.get(gameId);

    if (!articleId || !expectedCategory) {
      return res.status(400).json({
        error: { code: "VALIDATION_FAILED", message: "ไม่พบเกมที่ระบุในระบบ" },
      });
    }

    const rawScore = Number(req.body?.score ?? 0);
    const rawCorrect = Number(req.body?.correct ?? 0);
    const rawTotal = Number(req.body?.total ?? 1);
    const rawDurationMs = Number(req.body?.durationMs ?? 0);

    if (
      !Number.isFinite(rawScore) ||
      !Number.isFinite(rawCorrect) ||
      !Number.isFinite(rawTotal) ||
      !Number.isFinite(rawDurationMs)
    ) {
      return res.status(400).json({
        error: { code: "VALIDATION_FAILED", message: "ข้อมูลคะแนนไม่ถูกต้อง" },
      });
    }

    const score = Math.min(Math.max(Math.round(rawScore), 0), 10);
    const total = Math.min(Math.max(Math.round(rawTotal), 1), 100);
    const correct = Math.min(Math.max(Math.round(rawCorrect), 0), total);
    const durationMs = Math.min(Math.max(Math.round(rawDurationMs), 0), 600_000);

    const missed = Array.isArray(req.body?.missed)
      ? req.body.missed
          .filter((m: any) => m && typeof m.term === "string" && m.term.trim())
          .slice(0, 30)
          .map((m: any) => ({
            term: String(m.term).trim().slice(0, 160),
            meaning: String(m.meaning || "").trim().slice(0, 240),
          }))
      : [];

    const access = await resolveArticleAccess(userId, req.user?.role, articleId);
    if (access.length === 0) {
      return res.status(403).json({
        error: { code: "FORBIDDEN", message: "คุณไม่มีสิทธิ์บันทึกคะแนนของบทเรียนนี้" },
      });
    }

    const now = new Date();
    let previousBestScore = 0;
    let isNewPersonalBest = score > 0;
    let savedRow: {
      gameId: string;
      category: "vocabulary" | "sentence";
      bestScore: number;
      bestCorrect: number;
      bestTotal: number;
      bestDurationMs: number;
      lastScore: number;
      playCount: number;
      lastPlayedAt: string;
    } = {
      gameId,
      category: expectedCategory,
      bestScore: score,
      bestCorrect: correct,
      bestTotal: total,
      bestDurationMs: durationMs,
      lastScore: score,
      playCount: 1,
      lastPlayedAt: now.toISOString(),
    };

    if ((prisma as any).soloGameProgress) {
      try {
        const existing = await (prisma as any).soloGameProgress.findUnique({
          where: {
            studentUserId_articleId_gameId: {
              studentUserId: userId,
              articleId,
              gameId,
            },
          },
        });

        previousBestScore = Number(existing?.bestScore ?? 0);
        const beatsBest =
          !existing ||
          score > existing.bestScore ||
          (score === existing.bestScore && correct > Number(existing.bestCorrect ?? 0));
        isNewPersonalBest = !existing ? score > 0 : score > existing.bestScore;

        const nextBestScore = beatsBest ? score : Number(existing.bestScore);
        const nextBestCorrect = beatsBest ? correct : Number(existing.bestCorrect);
        const nextBestTotal = beatsBest ? total : Number(existing.bestTotal);
        const nextBestDurationMs = beatsBest ? durationMs : Number(existing.bestDurationMs);
        const nextPlayCount = Number(existing?.playCount ?? 0) + 1;

        const upserted = await (prisma as any).soloGameProgress.upsert({
          where: {
            studentUserId_articleId_gameId: {
              studentUserId: userId,
              articleId,
              gameId,
            },
          },
          create: {
            studentUserId: userId,
            articleId,
            gameId,
            category: expectedCategory,
            bestScore: nextBestScore,
            bestCorrect: nextBestCorrect,
            bestTotal: nextBestTotal,
            bestDurationMs: nextBestDurationMs,
            lastScore: score,
            playCount: 1,
            missedTerms: missed,
            lastPlayedAt: now,
          },
          update: {
            category: expectedCategory,
            bestScore: nextBestScore,
            bestCorrect: nextBestCorrect,
            bestTotal: nextBestTotal,
            bestDurationMs: nextBestDurationMs,
            lastScore: score,
            playCount: nextPlayCount,
            missedTerms: missed,
            lastPlayedAt: now,
          },
        });

        savedRow = {
          gameId,
          category: expectedCategory,
          bestScore: Number(upserted.bestScore),
          bestCorrect: Number(upserted.bestCorrect),
          bestTotal: Number(upserted.bestTotal),
          bestDurationMs: Number(upserted.bestDurationMs),
          lastScore: Number(upserted.lastScore),
          playCount: Number(upserted.playCount),
          lastPlayedAt: new Date(upserted.lastPlayedAt).toISOString(),
        };
      } catch (err) {
        if (!isMissingTableError(err)) throw err;
      }
    }

    // Feed any missed words from this game round directly into Smart Review
    if (missed.length > 0 && (prisma as any).studyTermMastery) {
      for (const m of missed) {
        const termKey = normalizeTermKey(m.term);
        if (!termKey) continue;
        try {
          await (prisma as any).studyTermMastery.upsert({
            where: {
              studentUserId_articleId_termKey: {
                studentUserId: userId,
                articleId,
                termKey,
              },
            },
            create: {
              studentUserId: userId,
              articleId,
              termKey,
              kind: expectedCategory === "sentence" ? "SENTENCE" : "VOCAB",
              status: "NEEDS_REVIEW",
              correctStreak: 0,
              reviewCount: 0,
              lastReviewedAt: now,
            },
            update: {
              status: "NEEDS_REVIEW",
              correctStreak: 0,
              lastReviewedAt: now,
            },
          });
        } catch (err) {
          if (isMissingTableError(err)) break;
        }
      }
    }

    return res.status(200).json({
      progress: savedRow,
      isNewPersonalBest,
      previousBestScore,
    });
  } catch (error) {
    logger.error("Save Student Solo Arcade Result Error:", error);
    return res.status(500).json({
      error: { code: "INTERNAL_SERVER_ERROR", message: "ไม่สามารถบันทึกคะแนนเกมได้" },
    });
  }
}

function parseMissedTerms(raw: unknown): Array<{ term: string; kind: "VOCAB" | "SENTENCE" }> {
  if (!Array.isArray(raw)) return [];
  const results: Array<{ term: string; kind: "VOCAB" | "SENTENCE" }> = [];
  for (const entry of raw) {
    if (typeof entry === "string" && entry.trim()) {
      results.push({ term: entry.trim(), kind: "VOCAB" });
    } else if (entry && typeof entry === "object") {
      const obj = entry as Record<string, unknown>;
      const term = String(obj.term ?? obj.word ?? obj.text ?? "").trim();
      if (!term) continue;
      results.push({ term, kind: obj.kind === "SENTENCE" ? "SENTENCE" : "VOCAB" });
    }
  }
  return results;
}

/**
 * GET /v1/classes/:classId/study-summary
 * Gives the owning tutor (or admin) visibility into students' between-class
 * Smart Review & Solo Arcade practice plus the most frequently missed words.
 */
export async function getClassStudySummary(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.userId;
    const role = req.user?.role;
    if (!userId) {
      return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Unauthorized" } });
    }

    const classId = String(req.params.classId || "").trim();
    if (!classId) {
      return res.status(400).json({ error: { code: "BAD_REQUEST", message: "classId is required" } });
    }

    const cls = (await prisma.class.findUnique({
      where: { classId },
      include: {
        bookCycles: { select: { bookId: true } },
        enrollments: {
          where: { status: "ACTIVE" },
          select: { studentUserId: true },
          orderBy: { createdAt: "asc" },
        },
      },
    })) as any;

    if (!cls) {
      return res.status(404).json({ error: { code: "NOT_FOUND", message: "Class not found" } });
    }
    if (cls.tutorUserId !== userId && role !== "ADMIN") {
      return res.status(403).json({ error: { code: "FORBIDDEN", message: "Access denied" } });
    }

    const activeEnrollments: Array<{ studentUserId: string }> = cls.enrollments ?? [];
    const studentIds = activeEnrollments.map((e) => e.studentUserId);

    if (studentIds.length === 0) {
      return res.status(200).json({
        classId,
        totals: {
          activeStudents: 0,
          practicedThisWeekCount: 0,
          totalReviews: 0,
          totalSoloPlays: 0,
          masteredTerms: 0,
        },
        trickyTerms: [],
        students: [],
      });
    }

    const studentUsers = await prisma.user.findMany({
      where: { userId: { in: studentIds } },
      select: { userId: true, displayName: true },
    });
    const studentNameMap = new Map(studentUsers.map((u) => [u.userId, u.displayName ?? null]));

    const bookIds = Array.from(
      new Set<string>([
        ...(cls.bookId ? [cls.bookId] : []),
        ...((cls.bookCycles ?? []).map((c: any) => c.bookId).filter(Boolean)),
      ]),
    );

    const [classSessions, bookArticles] = await Promise.all([
      prisma.interactiveSession.findMany({
        where: { classId },
        select: { articleId: true },
      }),
      bookIds.length > 0
        ? prisma.article.findMany({
            where: { bookId: { in: bookIds } },
            select: { articleId: true },
          })
        : Promise.resolve([]),
    ]);

    const classArticleIds = Array.from(
      new Set<string>([
        ...classSessions.map((s: any) => s.articleId).filter(Boolean),
        ...bookArticles.map((a: any) => a.articleId).filter(Boolean),
      ]),
    );

    let masteryRows: any[] = [];
    let soloRows: any[] = [];
    const articleFilter = classArticleIds.length > 0 ? { articleId: { in: classArticleIds } } : {};

    if ((prisma as any).studyTermMastery?.findMany) {
      try {
        masteryRows = await (prisma as any).studyTermMastery.findMany({
          where: { studentUserId: { in: studentIds }, ...articleFilter },
          select: {
            studentUserId: true,
            articleId: true,
            termKey: true,
            kind: true,
            status: true,
            reviewCount: true,
            lastReviewedAt: true,
          },
        });
      } catch (err) {
        if (!isMissingTableError(err)) throw err;
      }
    }

    if ((prisma as any).soloGameProgress?.findMany) {
      try {
        soloRows = await (prisma as any).soloGameProgress.findMany({
          where: { studentUserId: { in: studentIds }, ...articleFilter },
          select: {
            studentUserId: true,
            articleId: true,
            category: true,
            playCount: true,
            missedTerms: true,
            lastPlayedAt: true,
          },
        });
      } catch (err) {
        if (!isMissingTableError(err)) throw err;
      }
    }

    const weekStartKey = bangkokWeekStartKey(new Date());
    const masteryByStudent = new Map<string, any[]>();
    const soloByStudent = new Map<string, any[]>();

    for (const row of masteryRows) {
      const list = masteryByStudent.get(row.studentUserId) ?? [];
      list.push(row);
      masteryByStudent.set(row.studentUserId, list);
    }
    for (const row of soloRows) {
      const list = soloByStudent.get(row.studentUserId) ?? [];
      list.push(row);
      soloByStudent.set(row.studentUserId, list);
    }

    const trickyMap = new Map<
      string,
      { termKey: string; label: string; kind: "VOCAB" | "SENTENCE"; students: Set<string>; missCount: number }
    >();

    const recordTricky = (rawTerm: string, kind: "VOCAB" | "SENTENCE", studentUserId: string, weight = 1) => {
      const key = normalizeTermKey(rawTerm);
      if (!key) return;
      const existing = trickyMap.get(key);
      if (existing) {
        existing.students.add(studentUserId);
        existing.missCount += weight;
      } else {
        trickyMap.set(key, {
          termKey: key,
          label: rawTerm.trim(),
          kind,
          students: new Set([studentUserId]),
          missCount: weight,
        });
      }
    };

    let totalReviews = 0;
    let totalSoloPlays = 0;
    let masteredTerms = 0;
    let practicedThisWeekCount = 0;

    const students = activeEnrollments.map((enrollment) => {
      const sid = enrollment.studentUserId;
      const sMastery = masteryByStudent.get(sid) ?? [];
      const sSolo = soloByStudent.get(sid) ?? [];

      let masteredCount = 0;
      let needsReviewCount = 0;
      let reviewCount = 0;
      let soloPlayCount = 0;
      let latestMs = 0;
      let practicedThisWeek = false;
      const studentMissed = new Set<string>();

      const touchDate = (value: unknown) => {
        if (!value) return;
        const d = new Date(value as string | Date);
        if (Number.isNaN(d.getTime())) return;
        if (d.getTime() > latestMs) latestMs = d.getTime();
        if (bangkokDateKey(d) >= weekStartKey) practicedThisWeek = true;
      };

      for (const m of sMastery) {
        const count = Number(m.reviewCount || 0);
        reviewCount += count;
        if (m.status === "MASTERED") {
          masteredCount++;
        } else {
          needsReviewCount++;
          if (m.status === "NEEDS_REVIEW") {
            const kind: "VOCAB" | "SENTENCE" = m.kind === "SENTENCE" ? "SENTENCE" : "VOCAB";
            studentMissed.add(m.termKey);
            recordTricky(m.termKey, kind, sid, 1);
          }
        }
        touchDate(m.lastReviewedAt);
      }

      for (const g of sSolo) {
        soloPlayCount += Number(g.playCount || 0);
        touchDate(g.lastPlayedAt);
        const fallbackKind: "VOCAB" | "SENTENCE" = g.category === "sentence" ? "SENTENCE" : "VOCAB";
        for (const item of parseMissedTerms(g.missedTerms)) {
          const termKind = item.kind === "SENTENCE" ? "SENTENCE" : fallbackKind;
          studentMissed.add(item.term);
          recordTricky(item.term, termKind, sid, 1);
        }
      }

      totalReviews += reviewCount;
      totalSoloPlays += soloPlayCount;
      masteredTerms += masteredCount;
      if (practicedThisWeek) practicedThisWeekCount++;

      return {
        userId: sid,
        displayName: studentNameMap.get(sid) ?? null,
        practicedThisWeek,
        masteredCount,
        needsReviewCount,
        reviewCount,
        soloPlayCount,
        lastActivityAt: latestMs > 0 ? new Date(latestMs).toISOString() : null,
        topMissedTerms: Array.from(studentMissed).slice(0, 4),
      };
    });

    students.sort((a, b) => {
      if (a.practicedThisWeek !== b.practicedThisWeek) return a.practicedThisWeek ? -1 : 1;
      const aTime = a.lastActivityAt ? Date.parse(a.lastActivityAt) : 0;
      const bTime = b.lastActivityAt ? Date.parse(b.lastActivityAt) : 0;
      if (aTime !== bTime) return bTime - aTime;
      return (a.displayName || "").localeCompare(b.displayName || "", "th");
    });

    const trickyTerms = Array.from(trickyMap.values())
      .map((entry) => ({
        termKey: entry.termKey,
        label: entry.label,
        kind: entry.kind,
        studentCount: entry.students.size,
        missCount: entry.missCount,
      }))
      .sort((a, b) => {
        if (b.studentCount !== a.studentCount) return b.studentCount - a.studentCount;
        if (b.missCount !== a.missCount) return b.missCount - a.missCount;
        return a.termKey.localeCompare(b.termKey);
      })
      .slice(0, 8);

    return res.status(200).json({
      classId,
      totals: {
        activeStudents: studentIds.length,
        practicedThisWeekCount,
        totalReviews,
        totalSoloPlays,
        masteredTerms,
      },
      trickyTerms,
      students,
    });
  } catch (error) {
    logger.error("Get Class Study Summary Error:", error);
    return res.status(500).json({
      error: { code: "INTERNAL_SERVER_ERROR", message: "ไม่สามารถโหลดสรุปการฝึกเองของห้องเรียนได้" },
    });
  }
}
