import { getJwtSecret, logger } from "@tutor-advantage/shared-config";
import { Server, Socket } from "socket.io";
import { v4 as uuidv4 } from "uuid";
import {
  COMPREHENSION_PHASE,
  FLASHCARD_PHASE,
  FINAL_LEADERBOARD_PHASE,
  GUIDED_RESPONSE_PHASE,
  GUIDED_WRITING_PHASE,
  LANGUAGE_QUESTIONS_PHASE,
  PAIR_CONVERSATION_PHASE,
  REFLECTION_PHASE,
  SENTENCE_ORDER_PHASE,
  SENTENCE_PRACTICE_PHASE,
  VOCABULARY_PRACTICE_PHASE,
  getTutorGraceMs,
  lessonSessionService,
  TUTOR_RECONNECT_GRACE_MS,
} from "../services/LessonSessionService";
import { evaluateShortAnswer, evaluateWriting, answerLanguageQuestion, buildArticleContext, buildWritingArticleContext } from "../services/AIEvaluator";
import { getArticleDetails } from "../services/ReadingAdvantageDB";
import { getDemoArticle } from "../services/demoLessons";
import * as dbWriter from "../services/SessionDBWriter";
import { LineNotificationService } from "../services/LineNotificationService";
import { checkAndUnlockBadges } from "../services/BadgeService";
import { prisma } from "@tutor-advantage/database";
import { checkTutorApproved } from "../services/tutorApproval";
import { setupAssessmentSocket } from "./assessmentHandler";
import { publishLessonEvent, startLessonSocketBus } from "./LessonSocketBus";
import {
  isStudentSessionParticipant,
  isTutorSessionOwner,
  SocketActor,
  verifySocketActor,
} from "./lessonAuthorization";
import { restoreChoiceAnswerLabel } from "./lessonAnswerFormat";

export {
  isStudentSessionParticipant,
  isTutorSessionOwner,
  verifySocketActor,
} from "./lessonAuthorization";

// A reload or short drop should not flash "waiting for the teacher" at students.
const TUTOR_AWAY_NOTICE_MS = 8_000;
// A phone on bad Wi-Fi often drops and returns within seconds; do not flash it
// as offline on the tutor's roster.
const STUDENT_OFFLINE_NOTICE_MS = 12_000;
// Rooms rebuilt from the database for a student have no tutor socket here.
const SHARED_TUTOR_SOCKET_PREFIX = "shared-tutor:";
const REMOTE_GAME_STATE_EVENTS = new Set(["game_state_changed", "game_votes_updated", "game_results_updated"]);
const REMOTE_ROSTER_EVENTS = new Set(["participants_updated", "participant_joined", "participant_left"]);
const TUTORLESS_ROOM_CHECK_MS = 30_000;
// lastHeartbeatAt is written every 15 s while the tutor is connected.
const TUTOR_HEARTBEAT_FRESH_MS = 45_000;
const TUTOR_LOST_MESSAGE = "การเชื่อมต่อของคุณครูขาดหาย บทเรียนจึงหยุดลง";
const LESSON_FINISHED_MESSAGE = "บทเรียนจบแล้ว ขอบคุณที่เข้าร่วมเรียนครับ";

function seededShuffle<T>(array: T[], seedInput: string): T[] {
  const result = [...array];
  if (!seedInput) return result;
  
  let seed = 0;
  for (let i = 0; i < seedInput.length; i++) {
    seed += seedInput.charCodeAt(i);
  }

  for (let i = result.length - 1; i > 0; i--) {
    const x = Math.sin(seed + i) * 10000;
    const rand = x - Math.floor(x);
    const j = Math.floor(rand * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export const setupLessonSocket = (io: Server) => {
  const instanceId = uuidv4();
  const isLocalSocket = (socketId: string) => io.sockets.sockets.has(socketId);
  void startLessonSocketBus(io, instanceId, (event) => {
    lessonSessionService.applyRemoteEvent(event.sessionId, event.event, event.payload, {
      isLocalSocket,
      scoreClock: event.scoreClock === true,
    });
    // The tutor now owns the room through a socket on another instance, so the
    // heartbeat is that instance's job. One left running here would keep the
    // room looking attended after the tutor leaves for good, because this
    // instance no longer knows the old socket and its disconnect stops nothing.
    if (event.event === "tutor_owner_changed") {
      const owner = lessonSessionService.getSession(event.sessionId)?.tutorSocketId;
      if (owner && !isLocalSocket(owner)) stopSessionHeartbeat(event.sessionId);
    }
    // Game state and rosters from another instance are merged into ours, so
    // screens here get the merged view: a lagging instance must not show a
    // closed game as open, and a placeholder must not show an offline student
    // as online.
    const session = lessonSessionService.getSession(event.sessionId);
    if (!session || !event.payload || typeof event.payload !== "object") return undefined;
    const payload = event.payload as Record<string, unknown>;
    if (REMOTE_GAME_STATE_EVENTS.has(event.event)) {
      const incomingPhase = (payload.gameState as { phase?: unknown } | null | undefined)?.phase;
      // A game from a phase this room has left: drop it rather than show it.
      if (typeof incomingPhase === "number" && incomingPhase !== session.currentPhase) return null;
      const gameState = lessonSessionService.getGameStatePayload(session);
      if (gameState) return { ...payload, gameState };
    }
    if (REMOTE_ROSTER_EVENTS.has(event.event) && Array.isArray(payload.participants)) {
      return { ...payload, participants: Array.from(session.participants.values()) };
    }
    return undefined;
  });
  const broadcastSession = (sessionId: string, event: string, payload: unknown) => {
    io.to(sessionId).emit(event, payload);
    // A roster says which phase it describes, so an instance that has moved on
    // does not read its answer flags as answers to the new phase.
    const phaseVersion = lessonSessionService.getSession(sessionId)?.phaseVersion;
    const stamped = REMOTE_ROSTER_EVENTS.has(event) && payload && typeof payload === "object" && phaseVersion !== undefined
      ? { ...(payload as Record<string, unknown>), phaseVersion }
      : payload;
    publishLessonEvent(sessionId, event, stamped);
  };
  const broadcastToTutor = (
    session: { sessionId: string; tutorSocketId: string; tutorId: string },
    event: string,
    payload: unknown,
  ) => {
    io.to(session.tutorSocketId).emit(event, payload);
    publishLessonEvent(session.sessionId, event, payload, session.tutorId);
  };
  const persistLiveState = async (session: {
    sessionId: string;
    currentDbSessionId?: string;
    currentPhase: number;
    phaseVersion: number;
    expectedPhaseVersion?: number;
    expectedMirrorPhaseVersion?: number;
    activeSentenceIndex?: number;
    phaseSelectedIndices?: Record<number, number>;
  }): Promise<boolean> => {
    return dbWriter.persistLiveSessionState(session.sessionId, session, session.currentDbSessionId);
  };

  const getPhaseChangedPayload = (session: ReturnType<typeof lessonSessionService.createSession>) => ({
    phase: session.currentPhase,
    phaseVersion: session.phaseVersion,
    phaseChangeId: session.phaseChangeId,
    phaseSelectedIndices: session.phaseSelectedIndices,
    pairs: session.currentPhase === PAIR_CONVERSATION_PHASE
      ? lessonSessionService.getPairsPayload(session)
      : null,
    gameState: lessonSessionService.getGameStatePayload(session),
    phaseRestored: session.phaseRestored ?? false,
    resumePhase: session.resumePhase,
    activeSentenceIndex: session.activeSentenceIndex,
    flagCounts: lessonSessionService.getFlagCounts(session),
    currentDbSessionId: session.currentDbSessionId,
  });

  const announceTutorOwner = (session: { sessionId: string; tutorSocketId: string; tutorId: string; tutorOwnerVersion: number }) => {
    publishLessonEvent(
      session.sessionId,
      "tutor_owner_changed",
      {
        tutorSocketId: session.tutorSocketId,
        tutorOwnerVersion: session.tutorOwnerVersion,
      },
      session.tutorId,
    );
  };

  const restorePersistedAnswerState = async (
    session: ReturnType<typeof lessonSessionService.createSession>,
  ) => {
    if (session.currentPhase <= 0) return;
    try {
      const answers = await prisma.sessionAnswer.findMany({
        where: {
          sessionId: session.currentDbSessionId || session.sessionId,
          phase: session.currentPhase,
        },
        select: {
          studentUserId: true,
          answerText: true,
        },
      });
      for (const answer of answers) {
        const latestAnswer = [
          COMPREHENSION_PHASE,
          VOCABULARY_PRACTICE_PHASE,
          SENTENCE_PRACTICE_PHASE,
          SENTENCE_ORDER_PHASE,
        ].includes(session.currentPhase)
          ? restoreChoiceAnswerLabel(answer.answerText)
          : answer.answerText ?? undefined;
        const participant = session.participants.get(answer.studentUserId);
        if (!participant) {
          // Removed by the tutor after answering: joining again must not reopen the question.
          lessonSessionService.markRemovedParticipantAnswered(session.sessionId, answer.studentUserId, latestAnswer);
          continue;
        }
        participant.hasAnsweredCurrentPhase = true;
        participant.latestAnswer = latestAnswer;
      }
    } catch (error) {
      logger.warn("[Socket] Could not restore answers for session " + session.sessionId + ":", error);
    }
  };

  const AI_RATE_WINDOW_MS = 60_000;
  const AI_MAX_REQUESTS_PER_WINDOW = 20;
  const AI_MAX_CONCURRENT_PER_USER = 2;
  const aiRateByUser = new Map<string, { windowStartedAt: number; count: number }>();
  const aiInFlightByUser = new Map<string, number>();
  const aiReservations = new Set<string>();
  const sessionHeartbeats = new Map<string, NodeJS.Timeout>();
  const phaseChangesInFlight = new Set<string>();

  const startSessionHeartbeat = (classId: string | undefined, sessionId: string) => {
    if (!classId || sessionHeartbeats.has(sessionId)) return;
    // The heartbeat means "a tutor socket is alive", so only the tutor's own
    // connection may start it; a student reconnecting must not count. Mark a newly
    // recovered owner immediately, because the grace-period check reads this to
    // tell a real reconnect on another service instance from a stale socket.
    void dbWriter.heartbeatActiveSession(classId, sessionId);
    const timer = setInterval(() => {
      // Only a tutor connected here keeps the room attended. The owner may have
      // moved to another instance, or this socket may never have become the
      // owner (it dropped while the room was being set up).
      const owner = lessonSessionService.getSession(sessionId)?.tutorSocketId;
      if (!owner || !isLocalSocket(owner)) {
        stopSessionHeartbeat(sessionId);
        return;
      }
      void dbWriter.heartbeatActiveSession(classId, sessionId);
    }, 15_000);
    if (typeof timer.unref === "function") timer.unref();
    sessionHeartbeats.set(sessionId, timer);
  };

  const stopSessionHeartbeat = (sessionId: string) => {
    const timer = sessionHeartbeats.get(sessionId);
    if (!timer) return;
    clearInterval(timer);
    sessionHeartbeats.delete(sessionId);
  };

  const isAssessmentRunning = async (sessionId: string) => {
    try {
      const row = await prisma.interactiveSession.findUnique({
        where: { sessionId },
        select: { assessmentStatus: true },
      });
      return row?.assessmentStatus === "RUNNING";
    } catch (error) {
      logger.warn(`[Socket] Could not read assessment state for ${sessionId}:`, error);
      return false;
    }
  };

  const tutorAbsences = new Map<string, NodeJS.Timeout[]>();
  const tutorlessRoomWatches = new Map<string, NodeJS.Timeout>();

  const cancelTutorAbsence = (sessionId: string) => {
    tutorAbsences.get(sessionId)?.forEach((timer) => clearTimeout(timer));
    tutorAbsences.delete(sessionId);
  };

  const stopTutorlessRoomWatch = (sessionId: string) => {
    const timer = tutorlessRoomWatches.get(sessionId);
    if (timer) clearInterval(timer);
    tutorlessRoomWatches.delete(sessionId);
  };

  /**
   * The status a round keeps when its room closes. A round already closed as
   * FINISHED (final phase, or returning to the lobby) stays that way: a tutor who
   * reached the end and just closed the tab has still taught the lesson.
   */
  const getRoundEndStatus = (
    session: { currentPhase: number; currentDbSessionId?: string },
    unfinishedStatus: string,
  ): string | null => {
    if (session.currentPhase >= FINAL_LEADERBOARD_PHASE) return "FINISHED";
    if (session.currentPhase > 0) return unfinishedStatus;
    return session.currentDbSessionId ? null : "CANCELLED";
  };

  /** The room is over without the tutor having ended it, so say so plainly. */
  const closeRoomAfterTutorLoss = async (
    session: { sessionId: string; classId?: string; isDemo?: boolean; currentDbSessionId?: string; currentPhase: number },
  ) => {
    const { sessionId } = session;
    broadcastSession(
      sessionId,
      "session_deleted",
      session.currentPhase >= FINAL_LEADERBOARD_PHASE
        ? { message: LESSON_FINISHED_MESSAGE, reason: "finished" }
        : { message: TUTOR_LOST_MESSAGE, reason: "tutor_lost" },
    );
    stopSessionHeartbeat(sessionId);
    cancelTutorAbsence(sessionId);
    stopTutorlessRoomWatch(sessionId);
    await dbWriter.releaseActiveSession(session.classId, sessionId);
    const status = session.isDemo ? null : getRoundEndStatus(session, "INTERRUPTED");
    if (status) await dbWriter.updateSessionStatus(session.currentDbSessionId || sessionId, status);
    lessonSessionService.deleteSession(sessionId);
  };

  /**
   * The tutor's socket is gone. The room stays open: students keep working, and
   * the tutor can take it back at the same phase until the grace period ends.
   */
  const beginTutorAbsence = (session: { sessionId: string; isDemo?: boolean; currentPhase: number }, goneSocketId: string) => {
    const { sessionId } = session;
    const startedAt = Date.now();
    cancelTutorAbsence(sessionId);

    const tutorIsStillGone = async () => {
      const latest = lessonSessionService.getSession(sessionId);
      if (latest?.tutorSocketId !== goneSocketId) return false;
      // A tutor may reconnect to a different Cloud Run instance. The in-memory
      // socket id on this instance is then still stale, while the new owner has
      // already written the heartbeat. The margin skips a heartbeat that was
      // already on its way when the socket dropped.
      const lock = await dbWriter.getActiveSessionLock(latest.classId || "");
      const recovered = lock?.sessionId === sessionId && lock.lastHeartbeatAt.getTime() > startedAt + 2_000;
      if (recovered) logger.info(`[Socket] Session ${sessionId} was recovered after tutor disconnect; keeping it active.`);
      return !recovered;
    };

    const timers = [
      setTimeout(async () => {
        // Nobody is waiting for the tutor in a lobby or once the lesson has ended.
        if (session.isDemo || session.currentPhase <= 0 || session.currentPhase >= FINAL_LEADERBOARD_PHASE) return;
        if (!(await tutorIsStillGone())) return;
        if (lessonSessionService.markTutorAway(sessionId, startedAt)) {
          broadcastSession(sessionId, "tutor_away", { since: startedAt });
        }
      }, TUTOR_AWAY_NOTICE_MS),
    ];
    const closeIfStillGone = async () => {
      if (!(await tutorIsStillGone())) return;
      const latest = lessonSessionService.getSession(sessionId);
      if (!latest) return;
      // An assessment runs in the lobby phase and has work to lose. It already
      // pauses for the tutor, so give it the same time as a lesson.
      const remainingMs = startedAt + TUTOR_RECONNECT_GRACE_MS - Date.now();
      if (latest.currentPhase <= 0 && remainingMs > 0 && (await isAssessmentRunning(sessionId))) {
        const timer = setTimeout(closeIfStillGone, remainingMs);
        if (typeof timer.unref === "function") timer.unref();
        tutorAbsences.get(sessionId)?.push(timer);
        return;
      }
      await closeRoomAfterTutorLoss(latest);
      logger.info(`[Socket] Session ${sessionId} closed after the tutor grace period`);
    };
    timers.push(setTimeout(closeIfStillGone, getTutorGraceMs(session)));
    for (const timer of timers) if (typeof timer.unref === "function") timer.unref();
    tutorAbsences.set(sessionId, timers);
  };

  /**
   * A room rebuilt from the database for a student has no tutor socket on this
   * instance, so no disconnect will ever fire for it. Read the tutor's presence
   * from the shared lock instead, so it still tells students and still ends.
   */
  const watchTutorlessRoom = (session: { sessionId: string; classId?: string; isDemo?: boolean; tutorSocketId: string }) => {
    const { sessionId, classId } = session;
    if (session.isDemo || !classId || tutorlessRoomWatches.has(sessionId)) return;
    if (!session.tutorSocketId.startsWith(SHARED_TUTOR_SOCKET_PREFIX)) return;
    const timer = setInterval(async () => {
      const latest = lessonSessionService.getSession(sessionId);
      if (!latest || !latest.tutorSocketId.startsWith(SHARED_TUTOR_SOCKET_PREFIX)) {
        stopTutorlessRoomWatch(sessionId);
        return;
      }
      const lock = await dbWriter.getActiveSessionLock(classId);
      if (lock?.sessionId !== sessionId) return;
      const silentFor = Date.now() - lock.lastHeartbeatAt.getTime();
      if (silentFor > TUTOR_RECONNECT_GRACE_MS) {
        await closeRoomAfterTutorLoss(latest);
      } else if (silentFor > TUTOR_HEARTBEAT_FRESH_MS) {
        if (lessonSessionService.markTutorAway(sessionId, lock.lastHeartbeatAt.getTime())) {
          broadcastSession(sessionId, "tutor_away", { since: lock.lastHeartbeatAt.getTime() });
        }
      } else if (lessonSessionService.clearTutorAway(sessionId)) {
        broadcastSession(sessionId, "tutor_back", {});
      }
    }, TUTORLESS_ROOM_CHECK_MS);
    if (typeof timer.unref === "function") timer.unref();
    tutorlessRoomWatches.set(sessionId, timer);
  };

  /** A real tutor socket owns the room again. */
  const markTutorBack = (session: { sessionId: string; isDemo?: boolean; currentPhase: number }) => {
    cancelTutorAbsence(session.sessionId);
    stopTutorlessRoomWatch(session.sessionId);
    lessonSessionService.clearTutorAway(session.sessionId);
    // Students on another instance may have seen the notice, so always say it.
    if (!session.isDemo && session.currentPhase > 0) broadcastSession(session.sessionId, "tutor_back", {});
  };

  const acquireAiSlot = (userId: string, requestKey: string) => {
    if (aiReservations.has(requestKey)) {
      return { ok: false, code: "AI_REQUEST_ALREADY_IN_PROGRESS" } as const;
    }

    const now = Date.now();
    const current = aiRateByUser.get(userId);
    const rate = !current || now - current.windowStartedAt >= AI_RATE_WINDOW_MS
      ? { windowStartedAt: now, count: 0 }
      : current;
    if (rate.count >= AI_MAX_REQUESTS_PER_WINDOW) {
      aiRateByUser.set(userId, rate);
      return { ok: false, code: "AI_QUOTA_EXCEEDED" } as const;
    }

    const inFlight = aiInFlightByUser.get(userId) || 0;
    if (inFlight >= AI_MAX_CONCURRENT_PER_USER) {
      return { ok: false, code: "AI_CONCURRENCY_LIMIT" } as const;
    }

    rate.count += 1;
    aiRateByUser.set(userId, rate);
    aiInFlightByUser.set(userId, inFlight + 1);
    aiReservations.add(requestKey);
    return { ok: true } as const;
  };

  const releaseAiSlot = (userId: string, requestKey: string) => {
    aiReservations.delete(requestKey);
    const inFlight = aiInFlightByUser.get(userId) || 0;
    if (inFlight <= 1) aiInFlightByUser.delete(userId);
    else aiInFlightByUser.set(userId, inFlight - 1);
  };

  const getSharedSessionForClass = async (classId: string, expectedTutorId?: string) => {
    const lock = await dbWriter.getActiveSessionLock(classId);
    if (!lock) return undefined;

    // A lock nobody has touched past the grace period is left over from a crash.
    if (Date.now() - lock.lastHeartbeatAt.getTime() > dbWriter.ACTIVE_SESSION_LOCK_STALE_MS) return undefined;

    const sharedSession = await prisma.interactiveSession.findUnique({
      where: { sessionId: lock.sessionId },
    });
    if (
      !sharedSession ||
      sharedSession.classId !== classId ||
      (expectedTutorId && sharedSession.tutorUserId !== expectedTutorId) ||
      (sharedSession.status !== "ACTIVE" && sharedSession.status !== "FINISHED")
    ) {
      return undefined;
    }

    return sharedSession;
  };

  const getRestoredState = (sharedSession: {
    currentPhase: number;
    phaseVersion: number;
    activeSentenceIndex: number | null;
    phaseSelectedIndices: unknown;
    currentDbSessionId: string | null;
  }) => ({
    currentPhase: sharedSession.currentPhase,
    phaseVersion: sharedSession.phaseVersion,
    activeSentenceIndex: sharedSession.activeSentenceIndex,
    phaseSelectedIndices: (sharedSession.phaseSelectedIndices as Record<number, number> | null) || null,
    currentDbSessionId: sharedSession.currentDbSessionId,
    status: sharedSession.currentPhase > 0 ? "ACTIVE" as const : "LOBBY" as const,
  });

  const mergePersistedParticipants = async (
    session: ReturnType<typeof lessonSessionService.createSession>,
    sessionIds: string | string[],
    options: { keepLiveScores?: boolean } = {},
  ) => {
    const orderedSessionIds = Array.from(new Set(
      (Array.isArray(sessionIds) ? sessionIds : [sessionIds]).filter(Boolean),
    ));
    const restoredStudentIds = new Set<string>();
    for (const persistedSessionId of orderedSessionIds) {
      const participants = await prisma.sessionParticipant.findMany({
        where: { sessionId: persistedSessionId },
        include: { student: { select: { displayName: true, profilePictureUrl: true } } },
      });
      for (const participant of participants) {
        // Prefer the active cycle's score. The room/session row is only a
        // fallback for students whose enrollment write was missed.
        if (restoredStudentIds.has(participant.studentUserId)) continue;
        restoredStudentIds.add(participant.studentUserId);
        if (participant.removedAt) {
          // Removed by the tutor: keep them out until they join again, with their
          // points ready for that. An older cycle's row holds an older cycle's points.
          lessonSessionService.restoreRemovedParticipant(
            session.sessionId,
            participant.studentUserId,
            participant.student.displayName || "Student",
            participant.student.profilePictureUrl || undefined,
            persistedSessionId === orderedSessionIds[0] ? participant.score : 0,
            participant.removedAt.getTime(),
          );
          continue;
        }
        lessonSessionService.mergePersistedParticipant(
          session.sessionId,
          participant.studentUserId,
          participant.student.displayName || "Student",
          participant.student.profilePictureUrl || undefined,
          participant.score,
          { keepLiveScore: options.keepLiveScores },
        );
      }
    }
  };

  const restoreSharedSession = async (
    classId: string,
    tutorSocketId: string,
    expectedTutorId?: string,
  ) => {
    const sharedSession = await getSharedSessionForClass(classId, expectedTutorId);
    if (!sharedSession) return undefined;

    let restoredSession = lessonSessionService.getSessionByClassId(classId);
    const previousLocalPhase = restoredSession?.currentPhase;
    const previousLocalPhaseVersion = restoredSession?.phaseVersion;
    if (!restoredSession) {
      const articleData = await getArticleDetails(sharedSession.articleId, sharedSession.bookId || undefined);
      if (!articleData) return undefined;

      // The tutor may have opened the room on this instance while the article
      // loaded. A student's restore keeps that room and its owner; recreating it
      // would hand the room to the placeholder socket and stop the tutor's
      // heartbeat. The tutor's own restore still takes the room over.
      const appeared = expectedTutorId ? undefined : lessonSessionService.getSessionByClassId(classId);
      const openedMeanwhile = appeared?.sessionId === sharedSession.sessionId ? appeared : undefined;
      restoredSession = openedMeanwhile ?? lessonSessionService.createSession(
        sharedSession.tutorUserId,
        tutorSocketId,
        sharedSession.articleId,
        articleData,
        classId,
        sharedSession.classBookCycleId || undefined,
        sharedSession.bookId || undefined,
        false,
        sharedSession.sessionId,
        getRestoredState(sharedSession),
      );
    }

    // Reconcile even when the object already exists. This closes the stale
    // in-memory projection gap after a missed cross-instance notification.
    lessonSessionService.reconcileRestoredState(
      restoredSession.sessionId,
      getRestoredState(sharedSession),
    );
    const phaseWasReconciled =
      previousLocalPhase === undefined ||
      previousLocalPhaseVersion === undefined ||
      previousLocalPhase !== restoredSession.currentPhase ||
      previousLocalPhaseVersion !== restoredSession.phaseVersion;
    const persistedStateIsCurrent =
      sharedSession.phaseVersion >= restoredSession.phaseVersion &&
      sharedSession.currentPhase === restoredSession.currentPhase;
    if (persistedStateIsCurrent) {
      // Memory that has not missed a phase is ahead of the database: answers are
      // written after they count, and a replayed phase still has its old row.
      await mergePersistedParticipants(
        restoredSession,
        [sharedSession.currentDbSessionId || "", sharedSession.sessionId],
        { keepLiveScores: !phaseWasReconciled },
      );
      if (phaseWasReconciled) await restorePersistedAnswerState(restoredSession);
    }
    if (phaseWasReconciled) {
      // Heal already-connected clients on other service instances that missed
      // the transient bus event; reconnecting students still receive the same
      // authoritative state through join_success below.
      broadcastSession(restoredSession.sessionId, "phase_changed", getPhaseChangedPayload(restoredSession));
    }
    // Only the tutor path passes expectedTutorId.
    if (expectedTutorId) startSessionHeartbeat(classId, restoredSession.sessionId);
    return restoredSession;
  };

  // Authentication Middleware
  io.use((socket, next) => {
    // Never accept credentials in the Socket.IO URL query string: URLs are
    // routinely logged by proxies and browser tooling.  Clients must use the
    // short-lived audience-bound auth token in the handshake body.
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error("Authentication error: No token provided"));
    }
    
    void (async () => {
      try {
        const tokenActor = verifySocketActor(String(token), getJwtSecret());
        const currentUser = await prisma.user.findUnique({
          where: { userId: tokenActor.userId },
          select: { userId: true, role: true, isActive: true },
        });

        if (!currentUser || !currentUser.isActive) {
          return next(new Error("Authentication error: Invalid or suspended account"));
        }

        // Use current database state so role changes and suspensions take
        // effect even while the original session token remains unexpired.
        socket.data.actor = {
          userId: currentUser.userId,
          role: currentUser.role,
        } satisfies SocketActor;
        return next();
      } catch {
        return next(new Error("Authentication error: Invalid or expired token"));
      }
    })();
  });

  io.on("connection", (socket: Socket) => {
    const actor = socket.data.actor as SocketActor;
    setupAssessmentSocket(socket, actor, broadcastSession);
    const rejectForbidden = (action: string) => {
      logger.warn(
        `[Socket] Forbidden ${action} by ${actor.role} ${actor.userId} (${socket.id})`,
      );
      socket.emit("error", { message: "You are not allowed to perform this action." });
    };

    logger.info(`Socket connected: ${socket.id}`);

    // Tutor creates a new session
    socket.on("create_session", async ({ articleId, classId, classBookCycleId, bookId, demo }) => {
      if (actor.role !== "TUTOR") {
        rejectForbidden("create_session");
        return;
      }

      // A reconnect can finish its async create_session handler after the
      // browser has already disconnected. Never let that stale socket claim
      // the room back from the newly connected tutor socket.
      if (!socket.connected) return;

      const tutorId = actor.userId;
      if (!(await checkTutorApproved(tutorId))) {
        socket.emit("error", {
          code: "TUTOR_APPROVAL_REQUIRED",
          message: "บัญชีผู้สอนต้องได้รับการอนุมัติจากทีมงานก่อนเริ่มห้องเรียน",
        });
        return;
      }
      const isDemo = demo === true;
      logger.info(`[Socket] Tutor ${tutorId} creating ${isDemo ? "DEMO " : ""}session for class: ${classId}`);
      let claimedLock: { classId: string; sessionId: string } | undefined;
      try {
        const ownedClass = classId
          ? await prisma.class.findFirst({
              where: { classId, tutorUserId: tutorId },
              select: {
                classId: true,
                tutorUserId: true,
                isDemo: true,
                expiresAt: true,
                bookId: true,
              },
            })
          : null;

        if (classId && !ownedClass) {
          rejectForbidden("create_session for unowned class");
          return;
        }

        // Demo mode: zero-cost preview. Fixed bundled content, no class/cycle,
        // no DB persistence, no AI scoring (solo tutor, no student answers).
        if (isDemo) {
          const demoArticle = getDemoArticle(articleId);
          if (!demoArticle) {
            socket.emit("error", { message: "Demo lesson not found." });
            return;
          }
          if (!socket.connected) return;
          const demoSession = lessonSessionService.createSession(
            tutorId,
            socket.id,
            articleId,
            demoArticle,
            undefined,
            undefined,
            undefined,
            true,
          );
          socket.join(demoSession.sessionId);
          socket.emit("session_created", {
          sessionId: demoSession.sessionId,
          currentPhase: demoSession.currentPhase,
          phaseVersion: demoSession.phaseVersion,
          phaseChangeId: demoSession.phaseChangeId,
          participants: Array.from(demoSession.participants.values()),
          phaseRestored: demoSession.phaseRestored ?? false,
          resumePhase: demoSession.resumePhase,
          articleData: demoSession.articleData,
          activeSentenceIndex: demoSession.activeSentenceIndex,
          flagCounts: lessonSessionService.getFlagCounts(demoSession),
            gameState: lessonSessionService.getGameStatePayload(demoSession),
          });
          logger.info(`[Socket] DEMO session created: ${demoSession.sessionId}`);
          return;
        }

        let resolvedCycleId = classBookCycleId;
        let resolvedBookId = bookId;
        let resolvedArticleId = articleId;

        // Demo classes are locked to one fixed lesson: the first article of the
        // class book. They also stop accepting sessions once expired.
        if (ownedClass) {
          const cls = ownedClass;
          if (cls?.isDemo) {
            if (cls.expiresAt && cls.expiresAt.getTime() < Date.now()) {
              socket.emit("error", { message: "ห้องเรียน Demo นี้หมดอายุแล้ว ไม่สามารถเริ่มสอนได้" });
              return;
            }
            const firstArticle = await prisma.article.findFirst({
              where: { bookId: cls.bookId },
              orderBy: [
                { createdAt: "asc" },
                { articleId: "asc" }
              ],
            });
            if (!firstArticle) {
              socket.emit("error", { message: "หนังสือของห้อง Demo นี้ยังไม่มีบทเรียน" });
              return;
            }
            resolvedArticleId = firstArticle.articleId;
          }
        }

        if (classId) {
          // A caller may send all three IDs, so validate them all.  Previously
          // supplying both cycleId and bookId skipped this block entirely and
          // allowed an article from an unrelated book to enter the session.
          const cycle = resolvedCycleId
            ? await prisma.classBookCycle.findFirst({
                where: { classBookCycleId: resolvedCycleId, classId },
              })
            : await prisma.classBookCycle.findFirst({
                where: { classId, status: "OPEN" },
                orderBy: { sequence: "desc" },
              });

          if (resolvedCycleId && !cycle) {
            socket.emit("error", { message: "วงรอบหนังสือไม่ตรงกับห้องเรียนนี้" });
            return;
          }

          const classBookId = ownedClass?.bookId;
          const derivedBookId = cycle?.bookId || classBookId;
          if (resolvedBookId && derivedBookId && resolvedBookId !== derivedBookId) {
            socket.emit("error", { message: "หนังสือไม่ตรงกับวงรอบหรือห้องเรียนนี้" });
            return;
          }

          resolvedCycleId = cycle?.classBookCycleId;
          resolvedBookId = derivedBookId;

          // The class lobby can open before the tutor chooses an activity.
          if (!resolvedArticleId && resolvedBookId) {
            const firstArticle = await prisma.article.findFirst({
              where: { bookId: resolvedBookId },
              orderBy: [{ createdAt: "asc" }, { articleId: "asc" }],
              select: { articleId: true },
            });
            resolvedArticleId = firstArticle?.articleId;
          }

          if (resolvedBookId) {
            const articleBinding = await prisma.article.findFirst({
              where: { articleId: resolvedArticleId, bookId: resolvedBookId },
              select: { articleId: true },
            });
            if (!articleBinding) {
              socket.emit("error", { message: "บทเรียนไม่อยู่ในหนังสือของห้องเรียนนี้" });
              return;
            }
          }
        } else if (resolvedBookId) {
          const articleBinding = await prisma.article.findFirst({
            where: { articleId: resolvedArticleId, bookId: resolvedBookId },
            select: { articleId: true },
          });
          if (!articleBinding) {
            socket.emit("error", { message: "บทเรียนไม่อยู่ในหนังสือที่เลือก" });
            return;
          }
        }

        if (!resolvedArticleId) {
          socket.emit("error", { message: "หนังสือนี้ยังไม่มีบทเรียนสำหรับเปิด Lobby" });
          return;
        }
        const articleData = await getArticleDetails(resolvedArticleId, resolvedBookId);
        if (!articleData) {
          socket.emit("error", { message: "ไม่พบบทเรียนที่เลือก" });
          return;
        }

        if (!socket.connected) return;

        let localSession = classId ? lessonSessionService.getSessionByClassId(classId) : undefined;
        if (classId && localSession) {
          try {
            const refreshedSession = await restoreSharedSession(classId, socket.id, tutorId);
            if (refreshedSession) localSession = refreshedSession;
          } catch (error) {
            logger.warn(`[Socket] Could not reconcile existing session for class ${classId}:`, error);
          }
        }
        const proposedSessionId = localSession?.sessionId || uuidv4();
        if (classId && ownedClass && !localSession) {
          let lock = await dbWriter.claimActiveSession(classId, proposedSessionId, ownedClass.tutorUserId);
          if (!lock.acquired) {
            // Another instance may own the socket room.  Rehydrate the
            // persisted session header/state locally instead of creating a
            // second room or dropping a reconnecting tutor on the floor.
            const restoredSession = await restoreSharedSession(classId, socket.id, tutorId);
            if (restoredSession) {
              if (!socket.connected) return;
              socket.join(restoredSession.sessionId);
              announceTutorOwner(restoredSession);
              markTutorBack(restoredSession);
              socket.emit("session_created", {
                sessionId: restoredSession.sessionId,
                currentPhase: restoredSession.currentPhase,
                phaseVersion: restoredSession.phaseVersion,
                phaseChangeId: restoredSession.phaseChangeId,
                participants: Array.from(restoredSession.participants.values()),
                phaseRestored: restoredSession.phaseRestored ?? false,
                resumePhase: restoredSession.resumePhase,
                articleData: restoredSession.articleData,
                phaseSelectedIndices: restoredSession.phaseSelectedIndices,
                activeSentenceIndex: restoredSession.activeSentenceIndex,
                flagCounts: lessonSessionService.getFlagCounts(restoredSession),
                pairs: restoredSession.currentPhase === PAIR_CONVERSATION_PHASE
                  ? lessonSessionService.getPairsPayload(restoredSession)
                  : null,
                gameState: lessonSessionService.getGameStatePayload(restoredSession),
              });
              logger.info(`[Socket] Rehydrated shared session ${restoredSession.sessionId} for class ${classId}`);
              return;
            }
            lock = await dbWriter.claimActiveSession(
              classId,
              proposedSessionId,
              ownedClass.tutorUserId,
              dbWriter.UNRESTORABLE_LOCK_STALE_MS,
            );
            if (!lock.acquired) {
              socket.emit("error", {
                message: "ห้องเรียนนี้มีเซสชันกำลังสอนอยู่แล้ว กรุณาเชื่อมต่อเซสชันเดิม",
                code: "ACTIVE_SESSION_EXISTS",
                sessionId: lock.existingSessionId,
              });
              return;
            }
          }
          claimedLock = { classId, sessionId: proposedSessionId };
          if (!socket.connected) {
            await dbWriter.releaseActiveSession(claimedLock.classId, claimedLock.sessionId);
            claimedLock = undefined;
            return;
          }
        }

        logger.info(`================= QUESTIONS LIST =================`);
        logger.info(`Available MCQ questions:`, articleData?.multipleChoiceQuestions?.map((q: any) => q.question));
        logger.info(`Available SAQ questions:`, articleData?.shortAnswerQuestions?.map((q: any) => q.question));
        logger.info(`==================================================`);
        if (!socket.connected) {
          if (claimedLock) {
            await dbWriter.releaseActiveSession(claimedLock.classId, claimedLock.sessionId);
            claimedLock = undefined;
          }
          return;
        }
        const session = lessonSessionService.createSession(
          tutorId,
          socket.id,
          resolvedArticleId,
          articleData,
          classId,
          resolvedCycleId,
          resolvedBookId,
          false,
          proposedSessionId,
        );
        const sessionWasReused = localSession === session;
        if (claimedLock && session.sessionId !== claimedLock.sessionId) {
          await dbWriter.releaseActiveSession(claimedLock.classId, claimedLock.sessionId);
          claimedLock = undefined;
        }
        startSessionHeartbeat(classId, session.sessionId);
        // Keep currentDbSessionId undefined initially, so the first cycle defaults to the standard sessionId!
        socket.join(session.sessionId);

        // PERSIST START OF SESSION TO DB (This creates initial Cycle 1 record).
        // A reconnecting tutor already has a row, and writing it again would
        // reopen a round that has finished.
        const sessionStartPersisted = sessionWasReused || await dbWriter.persistSessionStart(
          session.sessionId,
          tutorId,
          resolvedArticleId,
          classId,
          resolvedCycleId,
          resolvedBookId,
        );
        const liveStatePersisted = sessionStartPersisted && await persistLiveState({
          ...session,
          // A reconnect reuses the current in-memory session/version. A
          // brand-new room also starts at version zero, so the same CAS rule
          // covers both paths.
          expectedPhaseVersion: session.phaseVersion,
        });
        if (!liveStatePersisted) {
          if (!sessionWasReused) {
            lessonSessionService.deleteSession(session.sessionId);
            stopSessionHeartbeat(session.sessionId);
          }
          throw new Error("Could not persist the new live lesson session.");
        }
        announceTutorOwner(session);
        markTutorBack(session);

        socket.emit("session_created", {
          sessionId: session.sessionId,
          currentPhase: session.currentPhase,
          phaseVersion: session.phaseVersion,
          phaseChangeId: session.phaseChangeId,
          participants: Array.from(session.participants.values()),
          phaseRestored: session.phaseRestored ?? false,
          resumePhase: session.resumePhase,
          articleData: session.articleData,
          phaseSelectedIndices: session.phaseSelectedIndices,
          activeSentenceIndex: session.activeSentenceIndex,
          flagCounts: lessonSessionService.getFlagCounts(session),
          pairs: session.currentPhase === PAIR_CONVERSATION_PHASE ? lessonSessionService.getPairsPayload(session) : null,
          gameState: lessonSessionService.getGameStatePayload(session),
        });
        if (sessionWasReused && session.currentPhase > 0) {
          // A tutor reconnect is also a chance to repair students that stayed
          // connected to another instance while the original bus event was
          // unavailable.
          broadcastSession(session.sessionId, "phase_changed", getPhaseChangedPayload(session));
        }
        logger.info(`[Socket] Session created: ${session.sessionId} for class ${classId}`);
      } catch (error_err) {
        if (claimedLock) {
          await dbWriter.releaseActiveSession(claimedLock.classId, claimedLock.sessionId);
        }
        const error = error_err as Error & { code?: string; details?: string; };
        logger.error("[Socket] Error creating session:", error);
        socket.emit("error", { message: "Failed to create session. Please check database connection." });
      }
    });

    // Student joins a session using classId.
    socket.on("join_class", async ({ classId, name, pictureUrl }) => {
      if (actor.role !== "STUDENT") {
        rejectForbidden("join_class");
        return;
      }

      const studentId = actor.userId;
      logger.info(`[Socket] Student ${name} (${studentId}) attempting to join class: ${classId}`);
      const resolvedStudentId = studentId;

      if (!resolvedStudentId) {
        logger.warn(`[Socket] Join denied: could not resolve student ${studentId}`);
        socket.emit("error", { message: "Please sign in before joining class." });
        return;
      }

      const activeEnrollment = await prisma.enrollment.findFirst({
        where: { classId, studentUserId: resolvedStudentId, status: "ACTIVE" },
      });

      if (!activeEnrollment) {
        logger.warn(`[Socket] Join denied: student ${studentId} has no ACTIVE enrollment for class ${classId}`);
        socket.emit("error", { message: "Please complete payment before joining class." });
        return;
      }

      let activeSession = lessonSessionService.getSessionByClassId(classId);
      try {
        const reconciledSession = await restoreSharedSession(classId, `${SHARED_TUTOR_SOCKET_PREFIX}${classId}`);
        if (reconciledSession) activeSession = reconciledSession;
      } catch (error) {
        logger.warn(`[Socket] Could not reconcile shared session for class ${classId}:`, error);
      }
      if (activeSession?.classBookCycleId) {
        let activeAccess = await prisma.enrollmentPackage.findFirst({
          where: {
            enrollmentId: activeEnrollment.enrollmentId,
            classBookCycleId: activeSession.classBookCycleId,
            status: "ACTIVE",
          },
        });
        let cycle: {
          sequence: number;
          bookId: string;
          packagePriceMinor: bigint | number | null;
          book?: { title: string; bookCode: string } | null;
          class: { bookId: string };
        } | null = null;

        if (!activeAccess) {
          cycle = await prisma.classBookCycle.findUnique({
            where: { classBookCycleId: activeSession.classBookCycleId },
            include: { book: true, class: true },
          });

          if (cycle?.sequence === 1 && cycle.bookId === cycle.class.bookId) {
            activeAccess = await prisma.enrollmentPackage.upsert({
              where: {
                enrollmentId_classBookCycleId: {
                  enrollmentId: activeEnrollment.enrollmentId,
                  classBookCycleId: activeSession.classBookCycleId,
                },
              },
              create: {
                enrollmentId: activeEnrollment.enrollmentId,
                classBookCycleId: activeSession.classBookCycleId,
                studentUserId: resolvedStudentId,
                status: "ACTIVE",
              },
              update: {
                status: "ACTIVE",
              },
            });
          }
        }

        if (!activeAccess) {
          logger.warn(`[Socket] Join denied: student ${studentId} has no ACTIVE access for cycle ${activeSession.classBookCycleId}`);
          const paymentUrl = `/payment?classId=${classId}&cycleId=${activeSession.classBookCycleId}`;
          socket.emit("payment_required", {
            classId,
            cycleId: activeSession.classBookCycleId,
            bookId: activeSession.bookId,
            bookTitle: cycle?.book?.title || "this book",
            bookCode: cycle?.book?.bookCode || null,
            packagePriceSatang:
              cycle?.packagePriceMinor === undefined || cycle?.packagePriceMinor === null
                ? null
                : Number(cycle.packagePriceMinor),
            paymentUrl,
            message: "Please complete payment before joining this book.",
          });
          return;
        }
      }

      const session = lessonSessionService.joinSessionByClassId(classId, studentId, name, socket.id, pictureUrl, resolvedStudentId);
      if (session) {
        socket.join(session.sessionId);
        watchTutorlessRoom(session);
        socket.emit("join_success", {
          sessionId: session.sessionId,
          classBookCycleId: session.classBookCycleId,
          currentStudentId: studentId,
          currentPhase: session.currentPhase,
          phaseVersion: session.phaseVersion,
          phaseChangeId: session.phaseChangeId,
          hasAnswered: Boolean(session.participants.get(studentId)?.hasAnsweredCurrentPhase),
          articleData: session.articleData,
          phaseSelectedIndices: session.phaseSelectedIndices,
          phaseRestored: session.phaseRestored ?? false,
          resumePhase: session.resumePhase,
          activeSentenceIndex: session.activeSentenceIndex,
          flagCounts: lessonSessionService.getFlagCounts(session),
          tutorAway: Boolean(session.tutorAwaySince),
          // Reconnecting mid Pair Conversation still shows the student's pair
          pairs: session.currentPhase === PAIR_CONVERSATION_PHASE ? lessonSessionService.getPairsPayload(session) : null,
          gameState: lessonSessionService.getGameStatePayload(session),
        });
        
        broadcastSession(session.sessionId, "participants_updated", {
          participants: Array.from(session.participants.values())
        });
        logger.info(`[Socket] Student ${name} joined class ${classId} successfully (Pic: ${!!pictureUrl})`);
        
        // PERSIST PARTICIPANT JOIN
        dbWriter.persistSessionParticipant(session.currentDbSessionId || session.sessionId, studentId);
      } else {
        logger.warn(`[Socket] Join failed: No active session for class ${classId}`);
        socket.emit("error", { message: "ยังไม่มีคลาสที่เปิดสอนในขณะนี้ หรือคุณครูยังไม่ได้เริ่มเซสชัน" });
      }
    });

    // Toggle Ready status
    socket.on("toggle_ready", ({ sessionId }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isStudentSessionParticipant(actor, activeSession)) {
        rejectForbidden("toggle_ready");
        return;
      }

      const studentId = actor.userId;
      logger.info(`[Socket] Student ${studentId} toggled ready for session ${sessionId}`);
      const session = lessonSessionService.toggleReady(sessionId, studentId);
      if (session) {
        broadcastSession(session.sessionId, "participants_updated", {
          participants: Array.from(session.participants.values())
        });
      }
    });

    // Tutor changes phase
    socket.on(
      "change_phase",
      async (
        { sessionId, phase },
        acknowledge?: (result: { ok: boolean; phase?: number; code?: string; message?: string }) => void,
      ) => {
      if (!socket.connected) {
        acknowledge?.({ ok: false, code: "SOCKET_DISCONNECTED", message: "The lesson connection is no longer active." });
        return;
      }

      const authorizedSession = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, authorizedSession)) {
        rejectForbidden("change_phase");
        acknowledge?.({ ok: false, code: "FORBIDDEN", message: "You are not allowed to change this lesson phase." });
        return;
      }

      const targetPhase = Number(phase);
      if (!Number.isInteger(targetPhase) || targetPhase < 0 || targetPhase > FINAL_LEADERBOARD_PHASE) {
        const message = "Invalid lesson phase.";
        socket.emit("error", { message });
        acknowledge?.({ ok: false, code: "INVALID_PHASE", message });
        return;
      }

      if (phaseChangesInFlight.has(sessionId)) {
        const message = "A phase change is already being processed.";
        acknowledge?.({ ok: false, code: "PHASE_CHANGE_IN_PROGRESS", message });
        return;
      }

      const previousPhase = authorizedSession?.currentPhase ?? 0;
      const transitionSnapshot = lessonSessionService.captureTransitionState(sessionId);
      let createdCycleId: string | undefined;
      let phaseBroadcasted = false;

      phaseChangesInFlight.add(sessionId);
      try {
      const shouldRewind = targetPhase > 0 && targetPhase < previousPhase;
      const session = shouldRewind
        ? lessonSessionService.rewindPhase(sessionId, targetPhase)
        : lessonSessionService.setPhase(sessionId, targetPhase);
      if (session) {
        // --- CRITICAL: DYNAMIC RESTART RECORDING ---
        // If starting a new instructional cycle (Phase 0 -> Phase 1), determine if we need a FRESH DB identity.
        // Demo sessions skip all persistence — they only loop the in-memory phase state.
        if (targetPhase === 1 && !session.isDemo && !session.phaseRestored) {
          if (!session.currentDbSessionId) {
            // --- FIRST CYCLE ---
            // Set explicit key to lock current cycle, but reuse original initialized DB record to avoid double logging!
            session.currentDbSessionId = sessionId; 
            logger.info(`[Socket] CYCLE 1: Initializing first loop using original session ${sessionId}`);
          } else {
            // --- RESTART CYCLES (2, 3+) ---
            // This generates a TOTALLY distinct row in student dashboard history while keeping same socket room!
            const newDbId = uuidv4();
            createdCycleId = newDbId;
            session.currentDbSessionId = newDbId; // Set explicit new key for this cycle
            logger.info(`[Socket] RECYCLE: Starting fresh learning loop for room ${sessionId}. New DB Session: ${newDbId}`);
            
            // 1. Create NEW DB header record
            const cycleStarted = await dbWriter.persistSessionStart(
              newDbId,
              session.tutorId,
              session.articleId,
              session.classId,
              session.classBookCycleId,
              session.bookId,
            );
            if (!cycleStarted) {
              throw new Error("Could not create the new live lesson cycle.");
            }
            
            // 2. Automatically enroll all existing students in the NEW round immediately
            const activePeers = Array.from(session.participants.keys());
            for (const pId of activePeers) {
               await dbWriter.persistSessionParticipant(newDbId, pId);
            }
            // A student removed while this ran got a fresh, unmarked row above.
            for (const pId of activePeers) {
              if (!session.participants.has(pId) && session.kickedParticipants?.has(pId)) {
                await dbWriter.markParticipantRemoved([newDbId], pId);
              }
            }
          }
        }

        // Persist before broadcasting so a tutor reconnecting to another
        // Cloud Run instance cannot rehydrate an older phase from the DB.
        if (!session.isDemo) {
          const persisted = await persistLiveState({
            ...session,
            expectedPhaseVersion: transitionSnapshot?.phaseVersion,
            expectedMirrorPhaseVersion: createdCycleId ? 0 : transitionSnapshot?.phaseVersion,
          });
          if (!persisted) {
            throw new Error("Could not persist the lesson phase; the phase change was not broadcast.");
          }
        }

        // Broadcast new phase to everyone in the room.
        // Pair Conversation carries the freshly generated pairs.
        broadcastSession(sessionId, "phase_changed", getPhaseChangedPayload(session));
        broadcastSession(sessionId, "participants_updated", {
          participants: Array.from(session.participants.values())
        });
        phaseBroadcasted = true;
        logger.info(`Session ${sessionId} changed to phase ${targetPhase}`);

        // Returning to the lobby closes the current DB round while keeping the
        // in-memory room available for a fresh cycle. Phase 1 will create a
        // new DB identity when the tutor starts again.
        if (targetPhase === 0 && previousPhase > 0 && !session.isDemo) {
          await dbWriter.updateSessionStatus(session.currentDbSessionId || sessionId, "FINISHED");
        }

        // If changing to final leaderboard, mark ACTIVE DB ROUND as FINISHED
        // Demo sessions have no DB round, no badges to unlock, and no students to notify.
        if (targetPhase === FINAL_LEADERBOARD_PHASE && !session.isDemo && !session.phaseRestored) {
          dbWriter.updateSessionStatus(session.currentDbSessionId || sessionId, "FINISHED");

          if (!session.finalNotificationSent) {
            session.finalNotificationSent = true;

            // Non-blocking badge unlock check for the tutor
            if (session.tutorId) {
              checkAndUnlockBadges(session.tutorId).catch((e) =>
                logger.error("[Socket] Badge check failed:", e),
              );
            }

            // Trigger LINE Notifications for final score
            (async () => {
              try {
                const articleTitle = session.articleData?.title || "บทเรียน";
                const studentList = Array.from(session.participants.values());

                for (const p of studentList) {
                   // Get final score in current context
                   const finalScore = p.score || 0;
                   const historyDeepLink = LineNotificationService.buildLiffDeepLink("/lesson/history");
                   const deepLinkSuffix = historyDeepLink ? `\n\n${historyDeepLink}` : "\n\nเข้าเช็คประวัติการเรียนและเฉลยคำตอบได้ที่ Student LIFF ครับ";
                   const pushMsg = `🎉 จบคาบเรียนแล้ว!\n\nคุณได้คะแนนรวม ${finalScore} คะแนน จากบทเรียน "${articleTitle}"${deepLinkSuffix}`;

                   if (p.resolvedUserId) {
                     await LineNotificationService.sendToUser(p.resolvedUserId, pushMsg, { type: "notifyScoreUpdates" });
                   }
                }
              } catch (e) {
                logger.error("[Socket] Failed to trigger score notification:", e);
              }
            })();
          }
        }

        if (shouldRewind && !session.isDemo) {
          // A rewind re-opens the current DB round so the Tutor can continue
          // the lesson after reviewing the restored phase.
          dbWriter.updateSessionStatus(session.currentDbSessionId || sessionId, "ACTIVE");
        }
        acknowledge?.({ ok: true, phase: targetPhase });
      } else if (shouldRewind) {
        const message = "This phase cannot be rewound because its saved state is no longer available.";
        socket.emit("error", { message });
        acknowledge?.({ ok: false, code: "PHASE_RESTORE_UNAVAILABLE", message });
      } else {
        acknowledge?.({ ok: false, code: "SESSION_NOT_FOUND", message: "Lesson session was not found." });
      }
      } catch (error) {
        // A phase is only valid after its DB commit. If persistence failed,
        // restore the complete in-memory transition (including rewind
        // checkpoints and cycle identity) so the next retry starts cleanly.
        if (!phaseBroadcasted && transitionSnapshot) {
          const restored = lessonSessionService.restoreTransitionState(sessionId, transitionSnapshot);
          if (createdCycleId && createdCycleId !== transitionSnapshot.currentDbSessionId) {
            await dbWriter.updateSessionStatus(createdCycleId, "CANCELLED");
          }
          if (restored) {
            // A roster may have gone out mid-transition; the restored one is stamped newer.
            broadcastSession(sessionId, "participants_updated", {
              participants: Array.from(restored.participants.values()),
            });
            // A removal during the wait was recorded on the round that was cancelled.
            const removedBefore = new Set(transitionSnapshot.kickedParticipants.map(([studentId]) => studentId));
            for (const studentId of restored.kickedParticipants?.keys() || []) {
              if (removedBefore.has(studentId)) continue;
              void dbWriter.markParticipantRemoved([restored.currentDbSessionId, sessionId], studentId);
            }
            // Back during the wait: their join cleared the cancelled round's row, not this one.
            for (const studentId of removedBefore) {
              if (!restored.participants.has(studentId)) continue;
              void dbWriter.persistSessionParticipant(restored.currentDbSessionId || sessionId, studentId);
            }
          }
        }
        logger.error(`[Socket] Failed to change session ${sessionId} to phase ${targetPhase}:`, error);
        const message = "Could not change the lesson phase. Please try again.";
        socket.emit("error", { message });
        acknowledge?.({ ok: false, code: "PHASE_CHANGE_FAILED", message });
      } finally {
        phaseChangesInFlight.delete(sessionId);
      }
      },
    );

    socket.on("start_game_vote", ({ sessionId, phase }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, activeSession)) {
        rejectForbidden("start_game_vote");
        return;
      }
      const gameState = lessonSessionService.startGameVote(
        sessionId,
        Number(phase || activeSession?.currentPhase),
      );
      if (gameState) {
        broadcastSession(sessionId, "game_state_changed", { gameState });
      }
    });

    socket.on("submit_game_vote", ({ sessionId, gameId }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isStudentSessionParticipant(actor, activeSession)) {
        rejectForbidden("submit_game_vote");
        return;
      }
      const gameState = lessonSessionService.submitGameVote(
        sessionId,
        actor.userId,
        String(gameId || ""),
      );
      if (gameState) {
        broadcastSession(sessionId, "game_votes_updated", { gameState });
      }
    });

    socket.on("lock_game_vote", ({ sessionId }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, activeSession)) {
        rejectForbidden("lock_game_vote");
        return;
      }
      const gameState = lessonSessionService.lockGameVote(sessionId);
      if (gameState) {
        broadcastSession(sessionId, "game_state_changed", { gameState });
      }
    });

    const scheduleGameStart = (sessionId: string, countdownEndsAt?: number) => {
      const expectedCountdownEndsAt = countdownEndsAt || Date.now();
      const delay = Math.max(0, expectedCountdownEndsAt - Date.now());
      setTimeout(() => {
        const playingState = lessonSessionService.markGamePlaying(
          sessionId,
          expectedCountdownEndsAt,
        );
        if (playingState) {
          broadcastSession(sessionId, "game_state_changed", { gameState: playingState });
        }
      }, delay);
    };

    socket.on("start_game_intro", ({ sessionId, tutorialEnabled, teacherDemoEnabled }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, activeSession)) {
        rejectForbidden("start_game_intro");
        return;
      }
      const gameState = lessonSessionService.startGameIntro(sessionId, {
        tutorialEnabled: tutorialEnabled !== false,
        teacherDemoEnabled: teacherDemoEnabled === true,
      });
      if (gameState) {
        broadcastSession(sessionId, "game_state_changed", { gameState });
        if (gameState.status === "countdown") {
          scheduleGameStart(sessionId, gameState.countdownEndsAt);
        }
      }
    });

    socket.on("advance_game_intro", ({ sessionId, durationMs }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, activeSession)) {
        rejectForbidden("advance_game_intro");
        return;
      }
      const gameState = lessonSessionService.advanceGameIntro(
        sessionId,
        Number(durationMs || 5000),
      );
      if (gameState) {
        broadcastSession(sessionId, "game_state_changed", { gameState });
        if (gameState.status === "countdown") {
          scheduleGameStart(sessionId, gameState.countdownEndsAt);
        }
      }
    });

    socket.on("start_game_countdown", ({ sessionId, durationMs }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, activeSession)) {
        rejectForbidden("start_game_countdown");
        return;
      }
      const gameState = lessonSessionService.startGameCountdown(
        sessionId,
        Number(durationMs || 5000),
      );
      if (gameState) {
        broadcastSession(sessionId, "game_state_changed", { gameState });
        scheduleGameStart(sessionId, gameState.countdownEndsAt);
      }
    });

    socket.on("submit_game_result", ({ sessionId, result }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isStudentSessionParticipant(actor, activeSession)) {
        rejectForbidden("submit_game_result");
        return;
      }
      const submitted = lessonSessionService.submitGameResult(
        sessionId,
        actor.userId,
        result || {},
      );
      if (!submitted) return;

      if (submitted.accepted && !submitted.session.isDemo) {
        const acceptedResult = submitted.gameState.results[actor.userId];
        // Store validated Potion Rush stats. The live rank changes as other
        // submissions arrive, so it is not part of the persisted answer.
        const answer = acceptedResult?.gameId === "potion-rush" ? {
          gameId: acceptedResult.gameId,
          score: acceptedResult.score,
          correct: acceptedResult.correct,
          total: acceptedResult.total,
          durationMs: acceptedResult.durationMs,
          potionRush: acceptedResult.potionRush,
        } : result || {};
        dbWriter.persistAnswer({
          sessionId: submitted.session.currentDbSessionId || sessionId,
          studentId: actor.userId,
          phase: submitted.session.currentPhase,
          answerText: JSON.stringify(answer),
          // The score has already been bounded by LessonSessionService. Keep
          // the answer unverified, but persist the lesson points so the
          // student's history and final score match the live leaderboard.
          isCorrect: null,
          score: acceptedResult?.score || 0,
          questionText: submitted.gameState.selectedGameId || "Lesson game",
          correctAnswer: "",
        });
      }

      broadcastSession(sessionId, "game_results_updated", { gameState: submitted.gameState });
      broadcastSession(sessionId, "participants_updated", {
        participants: Array.from(submitted.session.participants.values()),
      });
      broadcastToTutor(submitted.session, "participant_answered", {
        studentId: actor.userId,
        totalAnswered: Object.keys(submitted.gameState.results).length,
        totalParticipants: submitted.session.participants.size,
      });
      if (submitted.allSubmitted) {
        broadcastSession(sessionId, "all_answered_broadcast", {
          totalParticipants: submitted.session.participants.size,
        });
      }
    });

    // The tutor closes a running game, for example when a phone has gone silent.
    socket.on("end_game", ({ sessionId }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, activeSession)) {
        rejectForbidden("end_game");
        return;
      }

      const ended = lessonSessionService.endGame(sessionId);
      if (!ended) {
        // Already over here, for example closed through another instance: make
        // sure the tutor's screen says so instead of leaving End game dead.
        if (activeSession?.gameState?.status === "results") {
          socket.emit("game_results_updated", { gameState: lessonSessionService.getGameStatePayload(activeSession) });
        }
        return;
      }
      broadcastSession(sessionId, "game_results_updated", { gameState: ended.gameState });
      broadcastSession(sessionId, "all_answered_broadcast", {
        totalParticipants: ended.session.participants.size,
      });
      logger.info(
        `[Socket] Tutor ended the game in session ${sessionId} with ${Object.keys(ended.gameState.results).length}/${ended.session.participants.size} results`,
      );
    });

    socket.on("sync_active_sentence", ({ sessionId, index }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, activeSession)) {
        rejectForbidden("sync_active_sentence");
        return;
      }

      const session = lessonSessionService.syncActiveSentence(sessionId, index);
      if (session) {
        broadcastSession(sessionId, "active_sentence_synced", {
          activeSentenceIndex: index,
        });
      }
    });

    socket.on("end_question", ({ sessionId }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, activeSession)) {
        rejectForbidden("end_question");
        return;
      }

      const result = lessonSessionService.endQuestion(sessionId);
      if (result) {
        broadcastToTutor(result.session, "question_ended", {
          answers: result.answers,
          totalAnswered: result.answers.length,
          totalParticipants: result.session.participants.size,
        });
        broadcastSession(sessionId, "all_answered_broadcast", {
          totalParticipants: result.session.participants.size,
        });
        logger.info(
          `[Socket] Tutor ended question in session ${sessionId} phase ${result.session.currentPhase} with ${result.answers.length}/${result.session.participants.size} answers`,
        );
      }
    });

    // Student submits answer
    socket.on("submit_answer", async ({ sessionId, answer, question, expectedAnswer }) => {
      const authorizedSession = lessonSessionService.getSession(sessionId);
      if (!isStudentSessionParticipant(actor, authorizedSession)) {
        socket.emit("answer_received", { success: false, code: "SESSION_ACCESS_LOST" });
        rejectForbidden("submit_answer");
        return;
      }

      // The phase is changing on this instance: memory already holds the next
      // phase while the phone still shows this one, so it would be graded against
      // the wrong question. The phone shows a retry message.
      if (phaseChangesInFlight.has(sessionId)) {
        socket.emit("answer_received", { success: false, code: "PHASE_CHANGING" });
        return;
      }

      const studentId = actor.userId;
      let aiSlotAcquired = false;
      let aiRequestKey: string | undefined;
      let answerCommitted = false;
      try {
      if (authorizedSession?.participants.get(studentId)?.hasAnsweredCurrentPhase) {
        socket.emit("answer_received", {
          success: false,
          code: "ANSWER_ALREADY_SUBMITTED",
        });
        return;
      }
      const session = lessonSessionService.getSession(sessionId);
      if (!session) {
        socket.emit("answer_received", { success: false, code: "SESSION_NOT_FOUND" });
        return;
      }

      // AI-evaluated phases: 8=Guided Response, 13=Guided Writing,
      // 15=teacher-mediated language questions. Validate and reserve the
      // answer before any provider call so duplicate socket events cannot fan
      // out into duplicate Gemini requests.
      const isAiPhase = session.currentPhase === GUIDED_RESPONSE_PHASE || session.currentPhase === GUIDED_WRITING_PHASE || session.currentPhase === LANGUAGE_QUESTIONS_PHASE;
      let evaluatedAnswer = answer;
      let result: ReturnType<typeof lessonSessionService.submitAnswer>;

      if (isAiPhase) {
        if (typeof answer !== "string") {
          socket.emit("answer_received", { success: false, code: "INVALID_ANSWER" });
          return;
        }

        const maxAnswerLength = session.currentPhase === GUIDED_WRITING_PHASE ? 8000 : 4000;
        const questionText = typeof question === "string" ? question : "";
        const expectedText = typeof expectedAnswer === "string" ? expectedAnswer : "";
        if (
          answer.length > maxAnswerLength ||
          questionText.length > 4000 ||
          expectedText.length > 4000
        ) {
          socket.emit("answer_received", { success: false, code: "ANSWER_TOO_LONG" });
          return;
        }

        const shouldCallProvider = session.currentPhase !== LANGUAGE_QUESTIONS_PHASE || answer.trim().length > 0;
        aiRequestKey = `${studentId}:${sessionId}:${session.currentPhase}`;
        if (shouldCallProvider) {
          const slot = acquireAiSlot(studentId, aiRequestKey);
          if (!slot.ok) {
            socket.emit("answer_received", { success: false, code: slot.code });
            return;
          }
          aiSlotAcquired = true;
        }

        const reservation = lessonSessionService.reserveAnswer(sessionId, studentId);
        if (!reservation || !reservation.accepted) {
          if (shouldCallProvider && aiRequestKey) releaseAiSlot(studentId, aiRequestKey);
          socket.emit("answer_received", {
            success: false,
            code: "ANSWER_ALREADY_SUBMITTED",
          });
          return;
        }

        try {
          if (session.currentPhase === GUIDED_RESPONSE_PHASE || session.currentPhase === GUIDED_WRITING_PHASE) {
            const aiResult = session.currentPhase === GUIDED_WRITING_PHASE
              ? await evaluateWriting(questionText, answer, buildWritingArticleContext(session.articleData))
              : await evaluateShortAnswer(questionText, expectedText, answer);
            evaluatedAnswer = {
              text: answer,
              aiScore: aiResult.score,
              aiFeedback: aiResult.feedback,
              aiVerified: aiResult.verified,
            };
            socket.emit("ai_evaluation_result", evaluatedAnswer);
          } else {
            const text = answer.trim();
            if (!text) {
              evaluatedAnswer = { text: "", languageAnswer: "" };
            } else {
              const ai = await answerLanguageQuestion(text, buildArticleContext(session.articleData));
              evaluatedAnswer = { text: answer, languageAnswer: ai.answer };
              socket.emit("language_answer_result", { question: answer, answer: ai.answer });
            }
          }
        } catch (error) {
          // Provider wrappers normally fail closed themselves, but the socket
          // path must also preserve the reservation if a wrapper throws.
          logger.error("[Socket] AI answer evaluation failed:", error);
          evaluatedAnswer = {
            text: answer,
            aiScore: 0,
            aiFeedback: "ยังยืนยันคะแนนไม่ได้ เนื่องจากระบบตรวจอัตโนมัติขัดข้องชั่วคราว",
            aiVerified: false,
          };
        } finally {
          if (aiSlotAcquired && aiRequestKey) {
            releaseAiSlot(studentId, aiRequestKey);
            aiSlotAcquired = false;
          }
        }

        result = lessonSessionService.completeReservedAnswer(sessionId, studentId, evaluatedAnswer);
      } else {
        result = lessonSessionService.submitAnswer(sessionId, studentId, evaluatedAnswer);
      }

      if (!result) {
        lessonSessionService.releaseReservedAnswer(sessionId, studentId);
        socket.emit("answer_received", { success: false, code: "SESSION_STATE_LOST" });
        return;
      }

      if (result) {
        if (!result.accepted) {
          socket.emit("answer_received", {
            success: false,
            code: "ANSWER_ALREADY_SUBMITTED",
          });
          return;
        }
        answerCommitted = true;
        // Update participant's total score
        const participant = result.session.participants.get(studentId);
        if (participant) {
          if (result.session.currentPhase === GUIDED_RESPONSE_PHASE || result.session.currentPhase === GUIDED_WRITING_PHASE) {
            // Guided Response (8) / Guided Writing (13) with AI score
            participant.score = (participant.score || 0) + (evaluatedAnswer.aiScore || 0);
            participant.scoreAt = Date.now();

            // --- PERSIST DB ANSWER (AI-SCORED) ---
            dbWriter.persistAnswer({
              sessionId: result.session.currentDbSessionId || sessionId,
              studentId,
              phase: result.session.currentPhase,
              answerText: String(answer),
              isCorrect: evaluatedAnswer.aiVerified === true && (evaluatedAnswer.aiScore || 0) > 0,
              score: evaluatedAnswer.aiScore || 0,
              aiFeedback: evaluatedAnswer.aiFeedback,
              questionText: question,
              correctAnswer: expectedAnswer
            });
          } else if (result.session.currentPhase === LANGUAGE_QUESTIONS_PHASE) {
            // Language Questions: participation point, store question + AI answer
            participant.score = (participant.score || 0) + 1;
            participant.scoreAt = Date.now();

            dbWriter.persistAnswer({
              sessionId: result.session.currentDbSessionId || sessionId,
              studentId,
              phase: result.session.currentPhase,
              answerText: String(answer),
              isCorrect: true,
              score: 1,
              aiFeedback: evaluatedAnswer.languageAnswer,
              questionText: "Language question",
              correctAnswer: ""
            });
          } else if (result.session.currentPhase === REFLECTION_PHASE) {
            // Lesson Reflection: store ratings, no competitive score
            dbWriter.persistAnswer({
              sessionId: result.session.currentDbSessionId || sessionId,
              studentId,
              phase: result.session.currentPhase,
              answerText: String(answer),
              isCorrect: true,
              score: 0,
              questionText: "Lesson reflection",
              correctAnswer: ""
            });
          } else {
            let correctLabel = "";
            let resolvedAnswerText = String(answer);
            const choiceIdx = String(answer).trim().toUpperCase().charCodeAt(0) - 65; // A=0, B=1, C=2, D=3

            if (result.session.currentPhase === FLASHCARD_PHASE) {
              // Vocabulary Flashcards: the student submits after rating every card.
              const payload = typeof answer === "string" ? answer : JSON.stringify(answer);
              resolvedAnswerText = payload;
              correctLabel = "FLASHCARD_COMPLETE";
            } else if (result.session.currentPhase === COMPREHENSION_PHASE) {
              // Comprehension Check / MCQ (Phase 7)
              const idx = result.session.phaseSelectedIndices?.[COMPREHENSION_PHASE] || 0;
              const mcqQuestion = result.session.articleData?.multipleChoiceQuestions?.[idx];
              if (mcqQuestion) {
                const rawAnswer = mcqQuestion.answer || '';
                const optionsData = mcqQuestion.options || {};
                const optionKeys = Object.keys(optionsData).sort();
                
                let answerIdx = -1;
                // Match logic mirroring frontend precisely
                optionKeys.forEach((k, i) => {
                  if (String(optionsData[k]) === String(rawAnswer)) {
                    answerIdx = i;
                  }
                });

                // Fallback: match keys themselves or index strings
                if (answerIdx === -1) {
                  const i = optionKeys.indexOf(rawAnswer);
                  if (i !== -1) {
                    answerIdx = i;
                  } else {
                    const labelIdx = String(rawAnswer).charCodeAt(0) - 65;
                    if (labelIdx >= 0 && labelIdx < optionKeys.length) {
                      answerIdx = labelIdx;
                    }
                  }
                }

                const rawOptions = optionKeys.map(key => optionsData[key]);
                const correctOptionText = answerIdx !== -1 ? rawOptions[answerIdx] : rawAnswer;

                // Apply matching deterministic shuffle derived from session + question
                const shuffledOptions = seededShuffle(rawOptions, sessionId + "_phase7_" + mcqQuestion.question);
                
                const newCorrectIdx = shuffledOptions.indexOf(correctOptionText);
                if (newCorrectIdx !== -1) {
                  correctLabel = String.fromCharCode(65 + newCorrectIdx);
                } else if (['A','B','C','D'].includes(String(rawAnswer).toUpperCase())) {
                  correctLabel = String(rawAnswer).toUpperCase(); // fallback
                }
                
                // Resolve chosen text value based on user's submitted index
                if (choiceIdx >= 0 && choiceIdx < shuffledOptions.length) {
                  resolvedAnswerText = shuffledOptions[choiceIdx] || String(answer);
                }
              }
            } else if (result.session.currentPhase === VOCABULARY_PRACTICE_PHASE) {
              // Vocabulary Practice (Phase 9)
              const words = result.session.articleData?.words || [];
              const idx = result.session.phaseSelectedIndices?.[VOCABULARY_PRACTICE_PHASE] || 0;
              const targetWord = words[idx] || words[0];
              if (targetWord) {
                const correctTranslation = targetWord.definition?.th || targetWord.translation || "ความหมายที่ถูกต้อง";
                const distractorWords = words.filter((_w: any, i: number) => i !== idx);

                const usedTranslations = new Set<string>([correctTranslation]);
                const optionsArray: string[] = [correctTranslation];

                distractorWords.forEach((w: any) => {
                  const trans = w?.definition?.th || w?.translation;
                  if (trans && !usedTranslations.has(trans) && optionsArray.length < 4) {
                    usedTranslations.add(trans);
                    optionsArray.push(trans);
                  }
                });

                let fillCounter = 1;
                while (optionsArray.length < 4) {
                  const fb = `ความหมายอื่น ${String.fromCharCode(65 + fillCounter)}`;
                  if (!usedTranslations.has(fb)) {
                    usedTranslations.add(fb);
                    optionsArray.push(fb);
                  }
                  fillCounter++;
                }

                const shuffledOptions = seededShuffle(optionsArray, sessionId + "_phase9_" + (targetWord.vocabulary || targetWord.word));

                const newCorrectIdx = shuffledOptions.indexOf(correctTranslation);
                if (newCorrectIdx !== -1) {
                  correctLabel = String.fromCharCode(65 + newCorrectIdx);
                }

                // Resolve chosen text value
                if (choiceIdx >= 0 && choiceIdx < shuffledOptions.length) {
                  resolvedAnswerText = shuffledOptions[choiceIdx];
                }
              }
            } else if (result.session.currentPhase === SENTENCE_PRACTICE_PHASE) {
              // Sentence Practice — fill in the blank (Phase 11)
              const sentences = result.session.articleData?.sentences || [];
              const idx = result.session.phaseSelectedIndices?.[SENTENCE_PRACTICE_PHASE] || 0;
              const targetSentence = typeof sentences[idx] === 'object' ? sentences[idx].sentences : sentences[idx];
              if (targetSentence) {
                const words = String(targetSentence).split(' ');
                const correctWord = words[words.length - 1].replace(/[.,!?]/g, '');
                const vocabWords = result.session.articleData?.words?.map((w: any) => w.vocabulary || w.word || w.text) || ["Apple", "Banana", "Cat"];
                const distractors = vocabWords.filter((w: string) => w.toLowerCase() !== correctWord.toLowerCase());
                
                const optionsArray = [correctWord, distractors[0] || "Word A", distractors[1] || "Word B", distractors[2] || "Word C"];
                
                const shuffledOptions = seededShuffle(optionsArray, sessionId + "_phase11_" + targetSentence);
                
                const newCorrectIdx = shuffledOptions.indexOf(correctWord);
                if (newCorrectIdx !== -1) {
                  correctLabel = String.fromCharCode(65 + newCorrectIdx);
                }

                // Resolve chosen text value
                if (choiceIdx >= 0 && choiceIdx < shuffledOptions.length) {
                  resolvedAnswerText = shuffledOptions[choiceIdx];
                }
              }
            } else if (result.session.currentPhase === SENTENCE_ORDER_PHASE) {
              // Sentence Practice — put words in order (Phase 12)
              const sentences = result.session.articleData?.sentences || [];
              const idx = result.session.phaseSelectedIndices?.[SENTENCE_ORDER_PHASE] || 0;
              const targetSentence = typeof sentences[idx] === 'object' ? sentences[idx].sentences : sentences[idx];
              if (targetSentence) {
                const words = String(targetSentence).split(' ').filter((w: any) => String(w).trim().length > 0);
                const optA = [...words]; optA.push(optA.shift()!);
                const optB = [...words]; optB.unshift(optB.pop()!);
                const optC = [...words].reverse();
                
                const optionsArray = [targetSentence, optA.join(' '), optB.join(' '), optC.join(' ')];
                
                const shuffledOptions = seededShuffle(optionsArray, sessionId + "_phase12b_" + targetSentence);
                
                const newCorrectIdx = shuffledOptions.indexOf(targetSentence);
                if (newCorrectIdx !== -1) {
                  correctLabel = String.fromCharCode(65 + newCorrectIdx);
                }

                // Resolve chosen text value
                if (choiceIdx >= 0 && choiceIdx < shuffledOptions.length) {
                  resolvedAnswerText = shuffledOptions[choiceIdx];
                }
              }
            }

            const isCorrect = result.session.currentPhase === FLASHCARD_PHASE
              ? true
              : String(answer).trim().toUpperCase() === correctLabel.trim().toUpperCase();
            if (isCorrect) {
              participant.score = (participant.score || 0) + 1;
              participant.scoreAt = Date.now();
            }

            // Add visual prefix indicator
            const finalStoredAnswer = `ตัวเลือก ${String(answer).toUpperCase()}: ${resolvedAnswerText}`;

            // --- PERSIST DB ANSWER (NON-SHORT ANSWER) ---
            dbWriter.persistAnswer({
              sessionId: result.session.currentDbSessionId || sessionId,
              studentId,
              phase: result.session.currentPhase,
              answerText: finalStoredAnswer,
              isCorrect: isCorrect,
              score: isCorrect ? 1 : 0,
              questionText: question,
              correctAnswer: expectedAnswer // Received in event params
            });
          }
        }

        // Confirm submission to the student
        socket.emit("answer_received", { success: true });

        // Broadcast the participants' updated scores to everyone instantly
        broadcastSession(result.session.sessionId, "participants_updated", {
          participants: Array.from(result.session.participants.values())
        });

        // Update Tutor with the answer
        broadcastToTutor(result.session, "participant_answered", {
          studentId,
          totalAnswered: Array.from(result.session.participants.values()).filter(p => p.hasAnsweredCurrentPhase).length,
          totalParticipants: result.session.participants.size
        });

        // Check if all answered
        if (result.allAnswered) {
          const answers = Array.from(result.session.participants.values()).map(p => ({
            studentId: p.studentId,
            answer: p.latestAnswer
          }));

          // Notify Tutor with details
          broadcastToTutor(result.session, "all_answered", { answers });

          // Notify Everyone that "All Answered"
          broadcastSession(sessionId, "all_answered_broadcast", {
            totalParticipants: result.session.participants.size 
          });

          logger.info(`[Socket] All participants answered in session ${sessionId} phase ${result.session.currentPhase}`);
        }
      }
      } catch (error) {
        if (aiSlotAcquired && aiRequestKey) {
          releaseAiSlot(studentId, aiRequestKey);
        }
        if (!answerCommitted) {
          lessonSessionService.releaseReservedAnswer(sessionId, studentId);
        }
        logger.error(`[Socket] Failed to process answer in session ${sessionId}:`, error);
        socket.emit("answer_received", { success: false, code: "ANSWER_PROCESSING_FAILED" });
      }
    });

    // Student toggles a sentence flag during Phase 3 (Read the Article) to ask the tutor about pronunciation
    socket.on("flag_sentence", ({ sessionId, sentenceIndex }) => {
      const activeSession = lessonSessionService.getSession(sessionId);
      if (!isStudentSessionParticipant(actor, activeSession)) {
        rejectForbidden("flag_sentence");
        return;
      }

      const studentId = actor.userId;
      const result = lessonSessionService.toggleSentenceFlag(sessionId, studentId, sentenceIndex);
      if (result) {
        const flagCounts = lessonSessionService.getFlagCounts(result.session);
        // Broadcast updated counts to the whole room (tutor highlights, students sync their own state)
        broadcastSession(result.session.sessionId, "flags_updated", { flagCounts });
      }
    });

    // Tutor nudges a student to get ready
    socket.on("nudge_student", ({ sessionId, studentId }) => {
      const session = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, session)) {
        rejectForbidden("nudge_student");
        return;
      }

      if (session) {
        const participant = session.participants.get(studentId);
        if (participant) {
          io.to(participant.socketId).emit("nudge_received", { message: "คุณครูกำลังรอคุณอยู่... กด Ready หน่อยครับ!" });
          logger.info(`Tutor nudged student ${studentId}`);
        }
      }
    });

    // Tutor kicks a student
    socket.on("kick_student", ({ sessionId, studentId }) => {
      const session = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, session)) {
        rejectForbidden("kick_student");
        return;
      }

      const kicked = typeof studentId === "string"
        ? lessonSessionService.kickParticipant(sessionId, studentId)
        : undefined;
      if (!kicked) return;

      // Tell every socket of the student (this instance and, through the bus,
      // others) to leave. They can rejoin on their own with a fresh join_class.
      const kickedPayload = { studentId, message: "คุณครูนำคุณออกจากห้องชั่วคราว" };
      for (const studentSocket of io.sockets.sockets.values()) {
        if (studentSocket.data.actor?.userId !== studentId) continue;
        studentSocket.emit("kicked", kickedPayload);
        studentSocket.leave(sessionId);
      }
      publishLessonEvent(sessionId, "kicked", kickedPayload, studentId);
      // Instances that rebuild this room from the database later never saw the kick.
      void dbWriter.markParticipantRemoved([session?.currentDbSessionId, sessionId], studentId);

      const { session: updatedSession, gameCompleted, allAnswered, flagsChanged, votesChanged } = kicked;
      const remaining = Array.from(updatedSession.participants.values());
      broadcastSession(sessionId, "participants_updated", { participants: remaining });
      if (votesChanged) {
        broadcastSession(sessionId, "game_votes_updated", {
          gameState: lessonSessionService.getGameStatePayload(updatedSession),
        });
      }
      if (flagsChanged) {
        broadcastSession(sessionId, "flags_updated", {
          flagCounts: lessonSessionService.getFlagCounts(updatedSession),
        });
      }

      // The class may have been waiting only for this student.
      if (gameCompleted) {
        broadcastSession(sessionId, "game_results_updated", {
          gameState: lessonSessionService.getGameStatePayload(updatedSession),
        });
        broadcastSession(sessionId, "all_answered_broadcast", { totalParticipants: remaining.length });
      }
      if (!updatedSession.gameState) {
        // Recount so the tutor's answered counter no longer includes this student.
        broadcastToTutor(updatedSession, "participant_answered", {
          studentId,
          totalAnswered: remaining.filter((p) => p.hasAnsweredCurrentPhase).length,
          totalParticipants: remaining.length,
        });
      }
      if (allAnswered) {
        broadcastToTutor(updatedSession, "all_answered", {
          answers: remaining.map((p) => ({ studentId: p.studentId, answer: p.latestAnswer })),
        });
        broadcastSession(sessionId, "all_answered_broadcast", { totalParticipants: remaining.length });
      }
      logger.info(
        `[Socket] Tutor kicked student ${studentId} from session ${sessionId}` +
          (gameCompleted ? " (game completed)" : allAnswered ? " (all answered)" : ""),
      );
    });

    // Tutor deletes session
    socket.on("delete_session", async ({ sessionId }) => {
      const session = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, session)) {
        rejectForbidden("delete_session");
        return;
      }

      if (session) {
        broadcastSession(sessionId, "session_deleted", { message: "เซสชันถูกยกเลิกโดยคุณครู", reason: "cancelled" });
        stopSessionHeartbeat(sessionId);
        cancelTutorAbsence(sessionId);
        stopTutorlessRoomWatch(sessionId);
        await dbWriter.releaseActiveSession(session.classId, sessionId);
        const status = session.isDemo ? null : getRoundEndStatus(session, "CANCELLED");
        if (status) await dbWriter.updateSessionStatus(session.currentDbSessionId || sessionId, status);
        lessonSessionService.deleteSession(sessionId);
        logger.info(`[Socket] Session ${sessionId} deleted by tutor`);
      }
    });

    // Tutor finishes the lesson and leaves the teaching screen. This is
    // intentionally separate from delete_session: closing/cancelling a room
    // must not mark its DB history as completed, while a completed lesson
    // should remain visible in student history even after the live session is
    // removed from memory.
    socket.on("finish_session", async ({ sessionId }, acknowledge?: (result: { ok: boolean }) => void) => {
      const session = lessonSessionService.getSession(sessionId);
      if (!isTutorSessionOwner(actor, socket.id, session)) {
        rejectForbidden("finish_session");
        acknowledge?.({ ok: false });
        return;
      }

      if (!session) {
        acknowledge?.({ ok: false });
        return;
      }

      if (!session.isDemo) {
        await dbWriter.updateSessionStatus(session.currentDbSessionId || sessionId, "FINISHED");
      }

      broadcastSession(sessionId, "session_deleted", { message: LESSON_FINISHED_MESSAGE, reason: "finished" });
      stopSessionHeartbeat(sessionId);
      cancelTutorAbsence(sessionId);
      stopTutorlessRoomWatch(sessionId);
      await dbWriter.releaseActiveSession(session.classId, sessionId);
      lessonSessionService.deleteSession(sessionId);
      acknowledge?.({ ok: true });
      logger.info(`[Socket] Session ${sessionId} finished by tutor`);
    });

    socket.on("disconnect", () => {
      const tutorSession = lessonSessionService.getSessionByTutorSocketId(socket.id);

      if (tutorSession) {
        const { sessionId } = tutorSession;
        stopSessionHeartbeat(sessionId);
        logger.info(`[Socket] Tutor disconnect detected for: ${socket.id}. Session ${sessionId} stays open for the tutor to return.`);
        beginTutorAbsence(tutorSession, socket.id);
        return;
      }

      logger.info(`[Socket] Disconnect detected for: ${socket.id}. Session state is preserved for auto-recovery.`);

      const student = lessonSessionService.findParticipantBySocketId(socket.id);
      if (student) {
        const offlineTimer = setTimeout(() => {
          const session = lessonSessionService.markParticipantOffline(student.sessionId, student.studentId, socket.id);
          if (session) {
            broadcastSession(student.sessionId, "participants_updated", {
              participants: Array.from(session.participants.values()),
            });
          }
        }, STUDENT_OFFLINE_NOTICE_MS);
        if (typeof offlineTimer.unref === "function") offlineTimer.unref();
      }
    });
  });
};
