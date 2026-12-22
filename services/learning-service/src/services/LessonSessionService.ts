import { logger } from "@tutor-advantage/shared-config";
import { v4 as uuidv4 } from "uuid";

export interface SessionParticipant {
  studentId: string;
  resolvedUserId?: string;
  name: string;
  pictureUrl?: string;
  socketId: string;
  score: number;
  hasAnsweredCurrentPhase: boolean;
  latestAnswer?: any;
  isReady: boolean;
  // Set when this student's socket has been gone for a while (see
  // STUDENT_OFFLINE_NOTICE_MS in lessonHandler). Joining again clears it.
  offlineSince?: number;
  // When the current socket joined. Instances compare it to tell a student's
  // newest connection from one that dropped but is not timed out yet.
  connectedAt?: number;
  // When `score` last changed on purpose (an answer, a result, a reset, a
  // rewind). Instances take a student's score from another instance only when
  // it is newer, so one instance's stale view cannot wipe another's points.
  scoreAt?: number;
}

/**
 * Which connection of a student to keep when another instance reports one.
 * The newest join wins; without join times (an older instance), a socket
 * connected here wins over one reported from elsewhere. An offline mark belongs
 * to the connection it was made for, so it comes along with that connection.
 */
function pickParticipantConnection(
  existing: SessionParticipant | undefined,
  raw: Record<string, unknown>,
  isLocalSocket?: (socketId: string) => boolean,
): { socketId: string; connectedAt?: number; offlineSince?: number } {
  const studentId = String(raw.studentId);
  const remoteSocketId = typeof raw.socketId === "string" ? raw.socketId : undefined;
  const remoteConnectedAt = typeof raw.connectedAt === "number" ? raw.connectedAt : undefined;
  const remoteOfflineSince = typeof raw.offlineSince === "number" ? raw.offlineSince : undefined;
  const remote = {
    socketId: remoteSocketId ?? "restored:" + studentId,
    connectedAt: remoteConnectedAt,
    offlineSince: remoteOfflineSince,
  };
  if (!existing?.socketId) return remote;
  if (!remoteSocketId || remoteSocketId === existing.socketId) {
    // The same connection, or a list without sockets: the sender's offline mark applies.
    return {
      socketId: existing.socketId,
      connectedAt: existing.connectedAt ?? remoteConnectedAt,
      offlineSince: remoteOfflineSince,
    };
  }
  // The sender knows this student only from the database, so it knows nothing
  // about their connection. Keep ours, offline mark included.
  if (remoteSocketId.startsWith("restored:")) {
    return { socketId: existing.socketId, connectedAt: existing.connectedAt, offlineSince: existing.offlineSince };
  }
  // A real connection elsewhere beats a database placeholder here.
  if (existing.socketId.startsWith("restored:")) return remote;
  const remoteIsNewer = remoteConnectedAt !== undefined && existing.connectedAt !== undefined
    ? remoteConnectedAt > existing.connectedAt
    : Boolean(isLocalSocket) && !isLocalSocket!(existing.socketId);
  if (remoteIsNewer) return remote;
  return { socketId: existing.socketId, connectedAt: existing.connectedAt, offlineSince: existing.offlineSince };
}

/**
 * Whose score to keep when another instance reports a student. A score with a
 * newer change time wins; without one on either side the sender's value is
 * taken, as before. A list built from the database carries no time, so it never
 * replaces points a live instance has counted.
 */
function pickParticipantScore(
  existing: SessionParticipant | undefined,
  raw: Record<string, unknown>,
): { score: number; scoreAt?: number } {
  const remoteScore = typeof raw.score === "number" ? raw.score : undefined;
  const remoteScoreAt = typeof raw.scoreAt === "number" ? raw.scoreAt : undefined;
  if (remoteScore === undefined) return { score: existing?.score || 0, scoreAt: existing?.scoreAt };
  if (!existing) return { score: remoteScore, scoreAt: remoteScoreAt };
  const takeRemote = remoteScoreAt !== undefined
    ? existing.scoreAt === undefined || remoteScoreAt > existing.scoreAt
    : existing.scoreAt === undefined;
  return takeRemote
    ? { score: remoteScore, scoreAt: remoteScoreAt ?? existing.scoreAt }
    : { score: existing.score || 0, scoreAt: existing.scoreAt };
}

/**
 * Which answer state to keep when another instance reports a student. A roster
 * sent for another phase (one that arrives just after a phase change) says
 * nothing about this phase. Within the same phase, an answer this instance has
 * saved is never undone by a roster that has not caught up with it; a reserved
 * answer (flag set, no answer yet) can still be released. A roster without a
 * phase (an older revision) is taken as before.
 */
function pickParticipantAnswer(
  existing: SessionParticipant | undefined,
  raw: Record<string, unknown>,
  rosterPhaseVersion: number | undefined,
  phaseVersion: number,
  isLocalSocket?: (socketId: string) => boolean,
): { hasAnsweredCurrentPhase: boolean; latestAnswer: unknown } {
  const reportsFlag = Object.prototype.hasOwnProperty.call(raw, "hasAnsweredCurrentPhase");
  const reportsAnswer = Object.prototype.hasOwnProperty.call(raw, "latestAnswer");
  const remote = {
    hasAnsweredCurrentPhase: reportsFlag ? raw.hasAnsweredCurrentPhase === true : existing?.hasAnsweredCurrentPhase === true,
    latestAnswer: reportsAnswer ? raw.latestAnswer : existing?.latestAnswer,
  };
  if (rosterPhaseVersion === undefined || !existing) return remote;
  const local = { hasAnsweredCurrentPhase: existing.hasAnsweredCurrentPhase === true, latestAnswer: existing.latestAnswer };
  if (rosterPhaseVersion !== phaseVersion) return local;
  if (local.hasAnsweredCurrentPhase && local.latestAnswer !== undefined) return local;
  // A reservation this instance holds (its student is connected here, the AI is
  // still grading) is released here, never by another instance's copy.
  if (local.hasAnsweredCurrentPhase && isLocalSocket?.(existing.socketId)) return local;
  return remote;
}

/** A new lesson cycle starts removed students at 0 too, so a rejoin does not bring old points back. */
function resetKickedScores(session: LessonSession, resetAt: number): void {
  for (const kicked of session.kickedParticipants?.values() || []) {
    kicked.participant.score = 0;
    kicked.participant.scoreAt = resetAt;
    kicked.participant.hasAnsweredCurrentPhase = false;
    kicked.participant.latestAnswer = undefined;
  }
}

/** A kicked student counts as back only through a real connection made after the kick. */
function rejoinedAfterKick(raw: Record<string, unknown>, kicked: KickedParticipant): boolean {
  const socketId = typeof raw.socketId === "string" ? raw.socketId : undefined;
  if (!socketId || socketId.startsWith("restored:") || socketId === kicked.participant.socketId) return false;
  const connectedAt = typeof raw.connectedAt === "number" ? raw.connectedAt : undefined;
  if (connectedAt !== undefined && kicked.kickedAt !== undefined) return connectedAt > kicked.kickedAt;
  return true;
}

/**
 * Puts a saved roster back without losing what happened since it was saved:
 * live connections stay, students who joined meanwhile stay (with no answer in
 * the restored phase), and removed students stay out. The saved scores become
 * the current ones.
 */
function mergeLiveParticipants(
  saved: SessionParticipant[],
  live: Map<string, SessionParticipant>,
  kicked: Map<string, KickedParticipant> | undefined,
  transition: {
    scoreStamp?: number;
    wasRewind: boolean;
    savedKicked?: Map<string, KickedParticipant>;
    savedPhaseVersion?: number;
    answersElsewhere?: Map<string, unknown>;
  },
): Map<string, SessionParticipant> {
  const merged = new Map<string, SessionParticipant>();
  const restoredAt = Date.now();
  for (const participant of saved) {
    if (kicked?.has(participant.studentId)) continue;
    const current = live.get(participant.studentId);
    // The failed transition's own reset or rewind is undone, stamped as newest so
    // any copy that already went out is undone too. Points counted meanwhile on
    // another instance carry their own, newer time and stay.
    const resetByTransition = current?.scoreAt !== undefined && current.scoreAt === transition.scoreStamp;
    const scoredMeanwhile = !resetByTransition && current?.scoreAt !== undefined &&
      (participant.scoreAt === undefined || current.scoreAt > participant.scoreAt);
    // A forward move cleared every answer, so an answer here came in meanwhile,
    // for the phase being restored. A rewind brought back another phase's answers.
    // A forward move cleared every answer here, so one found now was given meanwhile
    // for the restored phase. A rewind brought back another phase's answers, so
    // only answers other instances reported for the restored phase count.
    const answeredMeanwhile = !transition.wasRewind && current?.hasAnsweredCurrentPhase === true;
    const elsewhere = transition.answersElsewhere?.has(participant.studentId);
    merged.set(participant.studentId, {
      ...cloneJson(participant),
      socketId: current?.socketId || participant.socketId,
      connectedAt: current?.connectedAt ?? participant.connectedAt,
      offlineSince: current ? current.offlineSince : participant.offlineSince,
      name: current?.name ?? participant.name,
      pictureUrl: current?.pictureUrl ?? participant.pictureUrl,
      resolvedUserId: current?.resolvedUserId ?? participant.resolvedUserId,
      score: scoredMeanwhile ? current!.score : participant.score,
      scoreAt: scoredMeanwhile ? current!.scoreAt : resetByTransition ? restoredAt : participant.scoreAt,
      hasAnsweredCurrentPhase: elsewhere || answeredMeanwhile || participant.hasAnsweredCurrentPhase,
      latestAnswer: elsewhere
        ? transition.answersElsewhere!.get(participant.studentId)
        : answeredMeanwhile ? current!.latestAnswer : participant.latestAnswer,
    });
  }
  for (const [studentId, participant] of live.entries()) {
    if (merged.has(studentId) || kicked?.has(studentId)) continue;
    // Back from a removal while the failed reset was saving: their points as they were.
    const before = participant.scoreAt !== undefined && participant.scoreAt === transition.scoreStamp
      ? transition.savedKicked?.get(studentId)?.participant
      : undefined;
    // A forward move cleared every answer, so an answer here is for the restored
    // phase. A student removed in this phase and back during the wait was checked
    // against the uncommitted phase, so take the answer their removal kept.
    const keptAnswer = !transition.wasRewind && participant.hasAnsweredCurrentPhase;
    const removal = transition.savedKicked?.get(studentId);
    const answerFromRemoval = removal && removal.phaseVersion === transition.savedPhaseVersion
      ? removal.participant
      : undefined;
    const elsewhere = transition.answersElsewhere?.has(studentId);
    merged.set(studentId, {
      ...participant,
      ...(before ? { score: before.score, scoreAt: before.scoreAt } : {}),
      hasAnsweredCurrentPhase: elsewhere || keptAnswer || answerFromRemoval?.hasAnsweredCurrentPhase === true,
      latestAnswer: elsewhere
        ? transition.answersElsewhere!.get(studentId)
        : keptAnswer ? participant.latestAnswer : answerFromRemoval?.latestAnswer,
    });
  }
  return merged;
}

export interface PhaseSnapshot {
  currentPhase: number;
  status: LessonSession["status"];
  participants: SessionParticipant[];
  activeSentenceIndex?: number;
  phaseSelectedIndices?: Record<number, number>;
  sentenceFlags: Array<[number, string[]]>;
  pairs?: { pairNumber: number; studentIds: string[] }[];
  gameState?: GamePhaseState;
  currentDbSessionId?: string;
}

export interface LessonSessionTransitionSnapshot {
  currentPhase: number;
  phaseVersion: number;
  phaseChangeId: string;
  phaseRestored?: boolean;
  resumePhase?: number;
  status: LessonSession["status"];
  participants: SessionParticipant[];
  activeSentenceIndex?: number;
  phaseSelectedIndices?: Record<number, number>;
  sentenceFlags: Array<[number, string[]]>;
  pairs?: { pairNumber: number; studentIds: string[] }[];
  gameState?: GamePhaseState;
  currentDbSessionId?: string;
  finalNotificationSent?: boolean;
  phaseSnapshots: Array<[number, PhaseSnapshot]>;
  scoreResetAt?: number;
  kickedParticipants: Array<[string, KickedParticipant]>;
}

export type GameCategory = "vocabulary" | "sentence";
export type GamePhaseStatus =
  | "voting"
  | "ready"
  | "teacher_demo"
  | "tutorial"
  | "countdown"
  | "playing"
  | "results";

export interface PotionRushResult {
  served: number;
  serviceMs: number | null;
}

export interface GamePhaseResult {
  studentId: string;
  name: string;
  gameId: string;
  score: number;
  correct?: number;
  total?: number;
  durationMs?: number;
  potionRush?: PotionRushResult;
  /** Calculated for the current results payload. */
  potionRushRank?: number;
  submittedAt: number;
}

export interface GamePhaseState {
  phase: number;
  category: GameCategory;
  status: GamePhaseStatus;
  votes: Record<string, string>;
  selectedGameId?: string;
  tutorialEnabled?: boolean;
  teacherDemoEnabled?: boolean;
  countdownEndsAt?: number;
  results: Record<string, GamePhaseResult>;
  voteFirstSeen: Record<string, number>;
  // Server time when play began. A phone that joins a running round uses it to
  // play the time that is left instead of a fresh round.
  playingStartedAt?: number;
  // Who was in the room when play began. Only these students are waited for, so
  // a late joiner can play and submit without holding up the class.
  expectedStudentIds?: string[];
  // Payload only: the game that would win if the vote closed now.
  leadingGameId?: string;
  // Payload only: lets a phone with a wrong clock read the server's timestamps.
  serverNow?: number;
}

export interface LessonSession {
  sessionId: string;
  classId?: string; // Added classId
  classBookCycleId?: string;
  bookId?: string;
  tutorId: string;
  tutorSocketId: string;
  // Changes on every tutor reconnect so a stale socket can be revoked across
  // learning-service instances through the lesson event bus.
  tutorOwnerVersion: number;
  articleId: string;
  articleData: any;
  currentPhase: number;
  // Monotonically increases for every phase transition, including reopening
  // the same phase. It lets every service instance reject stale events.
  phaseVersion: number;
  // Unique identity for each phase transition, including reopening the same
  // phase. Clients use it to ignore duplicate bus/socket deliveries.
  phaseChangeId: string;
  // True when the tutor navigated back to a previously completed phase.
  // The client uses this to render the phase as review-only.
  phaseRestored?: boolean;
  // The phase to resume after review. This prevents interactive phases from
  // being replayed and scored a second time.
  resumePhase?: number;
  participants: Map<string, SessionParticipant>;
  status: 'LOBBY' | 'ACTIVE' | 'FINISHED';
  activeSentenceIndex?: number;
  phaseSelectedIndices?: Record<number, number>;
  // Step 3 (Read the Article) Sentence Flags: sentenceIndex -> set of studentIds who flagged it
  sentenceFlags?: Map<number, Set<string>>;
  // Pair Conversation: random pairs, regenerated every time phase 17 starts
  pairs?: { pairNumber: number; studentIds: string[] }[];
  gameState?: GamePhaseState;
  currentDbSessionId?: string; // Track active DB ID for dynamic restarting
  finalNotificationSent?: boolean;
  // Set while the tutor's connection is gone. Students keep working and the
  // tutor can take the room back at the same phase.
  tutorAwaySince?: number;
  // Demo sessions are ephemeral previews: never persisted, never AI-scored, no class.
  isDemo?: boolean;
  // In-memory checkpoints for safe tutor-only phase rewind. These are scoped
  // to the live session and are discarded with the session.
  phaseSnapshots: Map<number, PhaseSnapshot>;
  // Students the tutor removed from the room (e.g. a frozen phone). They are
  // kept aside so a DB/snapshot restore cannot bring them back as a ghost the
  // class waits for, and so their score resumes when they rejoin themselves.
  kickedParticipants?: Map<string, KickedParticipant>;
  // The score time a cycle reset or rewind stamped on everyone, so rolling a
  // failed transition back can tell its own change from points scored elsewhere.
  scoreResetAt?: number;
  // Answers other instances reported for a phase this instance had already left
  // (a phase change was still saving here). A rollback to that phase uses them.
  answersFromOtherPhases?: Map<string, { phaseVersion: number; latestAnswer: unknown }>;
}

export interface KickedParticipant {
  participant: SessionParticipant;
  phaseVersion: number;
  // Only a connection made after this counts as the student rejoining elsewhere.
  kickedAt?: number;
}

export interface KickParticipantResult {
  session: LessonSession;
  participant: SessionParticipant;
  /** The game moved to results because the kicked student was the last one playing. */
  gameCompleted: boolean;
  /** Every remaining student has answered the current question. */
  allAnswered: boolean;
  flagsChanged: boolean;
  /** The kicked student's vote was removed from a running vote. */
  votesChanged: boolean;
}

export interface RestoredLiveSessionState {
  currentPhase?: number;
  activeSentenceIndex?: number | null;
  phaseSelectedIndices?: Record<number, number> | null;
  currentDbSessionId?: string | null;
  phaseVersion?: number | null;
  phaseChangeId?: string | null;
  status?: LessonSession["status"];
}

export interface PairMember {
  studentId: string;
  name: string;
  pictureUrl?: string;
}

export interface PairPayload {
  pairNumber: number;
  members: PairMember[];
}

function getRandomLongSentenceIndex(sentences: any[]): number {
  if (!sentences?.length) return 0;
  const validIndices = sentences
    .map((s, i) => {
      const txt = typeof s === 'object' ? s.sentences : s;
      const wordCount = String(txt || "").trim().split(/\s+/).length;
      return wordCount >= 4 ? i : -1;
    })
    .filter(idx => idx !== -1);
  
  const source = validIndices.length > 0 ? validIndices : sentences.map((_, i) => i);
  return source[Math.floor(Math.random() * source.length)];
}

function getRandomIndex(count: number, excludedIndex?: number): number {
  if (count <= 0) return 0;
  if (count === 1 || excludedIndex === undefined || excludedIndex < 0 || excludedIndex >= count) {
    return Math.floor(Math.random() * count);
  }

  const candidates = Array.from({ length: count }, (_, index) => index).filter((index) => index !== excludedIndex);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export const LIVE_LESSON_TOTAL_PHASES = 18;
export const FLASHCARD_PHASE = 2;
export const READ_ARTICLE_PHASE = 3;
export const VOCABULARY_CONTEXT_PHASE = 4;
export const DEEP_READING_PHASE = 5;
export const KEY_SENTENCES_PHASE = 6;
export const COMPREHENSION_PHASE = 7;
export const GUIDED_RESPONSE_PHASE = 8;
export const VOCABULARY_PRACTICE_PHASE = 9;
export const VOCABULARY_GAME_PHASE = 10;
export const SENTENCE_PRACTICE_PHASE = 11;
export const SENTENCE_ORDER_PHASE = 12;
export const GUIDED_WRITING_PHASE = 13;
export const SENTENCE_GAME_PHASE = 14;
export const LANGUAGE_QUESTIONS_PHASE = 15;
export const REFLECTION_PHASE = 16;
export const PAIR_CONVERSATION_PHASE = 17;
export const FINAL_LEADERBOARD_PHASE = 18;

const ENABLED_GAME_BY_CATEGORY: Record<GameCategory, Set<string>> = {
  vocabulary: new Set([
    "dragon-flight",
    "wizard-vs-zombie",
    "enchanted-library",
    "rune-match",
  ]),
  sentence: new Set(["castle-defense", "potion-rush", "rune-forge-chamber"]),
};

const DEFAULT_GAME_BY_CATEGORY: Partial<Record<GameCategory, string>> = {
  vocabulary: "dragon-flight",
  sentence: "castle-defense",
};

// Clients should already stay at 10 per game; the extra room covers one that does
// not. Game scores are client-reported and only count as lesson points.
export const MAX_GAME_SCORE = 30;
const MAX_POTION_RUSH_SCORE = 10;
const MAX_POTION_RUSH_SERVES = 100;
const POTION_RUSH_ROUND_MS = 60_000;

// How long a lesson waits for its tutor to reconnect before the room closes.
export const TUTOR_RECONNECT_GRACE_MS = 10 * 60_000;
// A lobby has nothing to lose, and a tutor who leaves it to pick another article
// must not find the old article still holding the room.
export const TUTOR_LOBBY_GRACE_MS = 15_000;

/** The tutor's grace period for this room. */
export function getTutorGraceMs(session: Pick<LessonSession, "isDemo" | "currentPhase">): number {
  return session.isDemo || session.currentPhase <= 0 ? TUTOR_LOBBY_GRACE_MS : TUTOR_RECONNECT_GRACE_MS;
}

function isEnabledGameForCategory(category: GameCategory, gameId?: string | null): boolean {
  return !!gameId && ENABLED_GAME_BY_CATEGORY[category].has(gameId);
}

function getDefaultGameForCategory(category: GameCategory): string | undefined {
  const defaultGameId = DEFAULT_GAME_BY_CATEGORY[category];
  return isEnabledGameForCategory(category, defaultGameId) ? defaultGameId : undefined;
}

function cloneJson<T>(value: T): T {
  if (value === undefined || value === null) return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null;
}

function readPotionRushResult(value: unknown): PotionRushResult | undefined {
  if (!isRecord(value) || Array.isArray(value)) return undefined;
  const { served, serviceMs } = value;
  if (!Number.isInteger(served) || served < 0 || served > MAX_POTION_RUSH_SERVES) return undefined;
  if (served === 0) return serviceMs === null ? { served, serviceMs } : undefined;
  if (!Number.isInteger(serviceMs) || serviceMs < 0 || serviceMs > POTION_RUSH_ROUND_MS) return undefined;
  return { served, serviceMs };
}

function getRankedPotionRushResults(results: GamePhaseState["results"]): GamePhaseState["results"] {
  const payload: GamePhaseState["results"] = Object.fromEntries(
    Object.entries(results).map(([id, { potionRush, potionRushRank: _previousRank, ...result }]) => {
      const stats = result.gameId === "potion-rush" ? readPotionRushResult(potionRush) : undefined;
      return [id, stats ? { ...result, potionRush: stats } : result];
    }),
  );

  const measured = Object.entries(payload).flatMap(([id, result]) => {
    const stats = result.potionRush;
    return stats?.serviceMs != null ? [{ id, served: stats.served, serviceMs: stats.serviceMs }] : [];
  });
  measured.sort((left, right) => right.served - left.served || left.serviceMs - right.serviceMs);

  let rank = 0;
  for (const [index, entry] of measured.entries()) {
    const previous = measured[index - 1];
    if (!previous || entry.served !== previous.served || entry.serviceMs !== previous.serviceMs) {
      rank = index + 1;
    }
    payload[entry.id].potionRushRank = rank;
  }
  return payload;
}

function toNonNegativeInteger(value: unknown): number | undefined {
  const numberValue = Number(value);
  return Number.isInteger(numberValue) && numberValue >= 0 ? numberValue : undefined;
}

export function getGameCategoryForPhase(phase: number): GameCategory | null {
  if (phase === VOCABULARY_GAME_PHASE) return "vocabulary";
  if (phase === SENTENCE_GAME_PHASE) return "sentence";
  return null;
}

class LessonSessionService {
  private sessions: Map<string, LessonSession> = new Map();
  private classToSessionId: Map<string, string> = new Map(); // Map classId to active session

  resetForTest() {
    if (process.env.NODE_ENV === "production") return;
    this.sessions.clear();
    this.classToSessionId.clear();
  }

  createSession(
    tutorId: string,
    tutorSocketId: string,
    articleId: string,
    articleData: any,
    classId?: string,
    classBookCycleId?: string,
    bookId?: string,
    isDemo?: boolean,
    sessionIdOverride?: string,
    restoredState?: RestoredLiveSessionState,
  ): LessonSession {
    // ATTEMPT RECOVERY: If an active session already exists for this class, REUSE it!
    if (classId) {
      const existingSessionId = this.classToSessionId.get(classId);
      if (existingSessionId) {
        const existing = this.sessions.get(existingSessionId);
        if (existing && existing.status !== 'FINISHED') {
          logger.info(`[Service] Recovered existing session ${existingSessionId} for class ${classId}`);
          existing.tutorSocketId = tutorSocketId;
          existing.tutorOwnerVersion = Math.max(
            Date.now(),
            existing.tutorOwnerVersion + 1,
          );
          return existing;
        }
      }
    }

    if (articleData) {
      if (!articleData.multipleChoiceQuestions) {
        articleData.multipleChoiceQuestions = [];
      }
      if (articleData.multipleChoiceQuestions.length <= 1) {
        articleData.multipleChoiceQuestions.push(
          {
            id: "mcq-fb-1",
            question: "What is he doing in the library?",
            options: { option1: "Reading a book", option2: "Sleeping", option3: "Playing games", option4: "Singing" },
            answer: "Reading a book"
          },
          {
            id: "mcq-fb-2",
            question: "Where is he?",
            options: { option1: "In the library", option2: "In the park", option3: "At school", option4: "At home" },
            answer: "In the library"
          },
          {
            id: "mcq-fb-3",
            question: "Is the library big or small?",
            options: { option1: "It is big", option2: "It is small", option3: "It is empty", option4: "It is dark" },
            answer: "It is big"
          }
        );
      }

      if (!articleData.shortAnswerQuestions) {
        articleData.shortAnswerQuestions = [];
      }
      if (articleData.shortAnswerQuestions.length <= 1) {
        articleData.shortAnswerQuestions.push(
          { id: "saq-fb-1", question: "Describe the library from the article.", answer: "The library is big." },
          { id: "saq-fb-2", question: "What are the benefits of reading in a library?", answer: "It is quiet and has many books." },
          { id: "saq-fb-3", question: "Why do you think he goes to the library?", answer: "To study and read in silence." }
        );
      }
    }

    // 18-phase map. Phase 2 is the vocabulary flashcard mission.
    // Interactive index slots:
    //   7=Comprehension(MCQ) 8=GuidedResponse(ShortAnswer) 9=VocabPractice
    //   11=SentencePractice(fill) 12=SentencePractice(order) 13=GuidedWriting(prompt)
    const phaseSelectedIndices: Record<number, number> = {};
    if (articleData?.multipleChoiceQuestions?.length) {
      phaseSelectedIndices[COMPREHENSION_PHASE] = Math.floor(Math.random() * articleData.multipleChoiceQuestions.length);
    }
    if (articleData?.shortAnswerQuestions?.length) {
      const count = articleData.shortAnswerQuestions.length;
      phaseSelectedIndices[GUIDED_RESPONSE_PHASE] = getRandomIndex(count);
      phaseSelectedIndices[GUIDED_WRITING_PHASE] = getRandomIndex(count);
    }
    if (articleData?.words?.length) {
      phaseSelectedIndices[VOCABULARY_PRACTICE_PHASE] = Math.floor(Math.random() * articleData.words.length);
    }
    if (articleData?.sentences?.length) {
      phaseSelectedIndices[SENTENCE_PRACTICE_PHASE] = getRandomLongSentenceIndex(articleData.sentences);
      phaseSelectedIndices[SENTENCE_ORDER_PHASE] = getRandomLongSentenceIndex(articleData.sentences);
    }

    logger.info(`[Service] Available MCQ questions (Phase ${COMPREHENSION_PHASE}):`, articleData?.multipleChoiceQuestions?.map((q: any) => q.question));
    logger.info(`[Service] Available Short Answer questions (Phase ${GUIDED_RESPONSE_PHASE}):`, articleData?.shortAnswerQuestions?.map((q: any) => q.question));

    // Force fresh UUID session instantiation every time to ensure unique, separated histories
    const sessionId = sessionIdOverride || uuidv4();
    const session: LessonSession = {
      sessionId,
      classId,
      classBookCycleId,
      bookId,
      tutorId,
      tutorSocketId,
      tutorOwnerVersion: Date.now(),
      articleId,
      articleData,
      currentPhase: restoredState?.currentPhase ?? 0,
      phaseVersion: restoredState?.phaseVersion ?? 0,
      phaseChangeId: restoredState?.phaseChangeId || uuidv4(),
      phaseRestored: false,
      resumePhase: undefined,
      participants: new Map(),
      status: restoredState?.status ?? 'LOBBY',
      activeSentenceIndex: restoredState?.activeSentenceIndex ?? -1,
      phaseSelectedIndices: restoredState?.phaseSelectedIndices || phaseSelectedIndices,
      currentDbSessionId: restoredState?.currentDbSessionId ?? undefined,
      sentenceFlags: new Map(),
      isDemo: isDemo ?? false,
      phaseSnapshots: new Map(),
      finalNotificationSent: false,
    };

    this.sessions.set(sessionId, session);
    // Demo sessions are not tracked by class so concurrent demos never collide.
    if (classId && !isDemo) {
      this.classToSessionId.set(classId, sessionId);
    }

    logger.info(`[Service] Created NEW session ${sessionId} for class ${classId}`);
    return session;
  }

  getSessionByClassId(classId: string): LessonSession | undefined {
    const sessionId = this.classToSessionId.get(classId);
    if (!sessionId) return undefined;
    return this.sessions.get(sessionId);
  }

  getSession(sessionId: string): LessonSession | undefined {
    return this.sessions.get(sessionId);
  }

  /** Capture all mutable state touched by a phase transition. */
  captureTransitionState(sessionId: string): LessonSessionTransitionSnapshot | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;

    return {
      currentPhase: session.currentPhase,
      phaseVersion: session.phaseVersion,
      phaseChangeId: session.phaseChangeId,
      phaseRestored: session.phaseRestored,
      resumePhase: session.resumePhase,
      status: session.status,
      participants: Array.from(session.participants.values()).map((participant) => cloneJson(participant)),
      activeSentenceIndex: session.activeSentenceIndex,
      phaseSelectedIndices: cloneJson(session.phaseSelectedIndices),
      sentenceFlags: Array.from(session.sentenceFlags?.entries() || []).map(([index, studentIds]) => [
        index,
        Array.from(studentIds),
      ]),
      pairs: cloneJson(session.pairs),
      gameState: cloneJson(session.gameState),
      currentDbSessionId: session.currentDbSessionId,
      finalNotificationSent: session.finalNotificationSent,
      phaseSnapshots: Array.from(session.phaseSnapshots.entries()).map(([phase, snapshot]) => [
        phase,
        cloneJson(snapshot),
      ]),
      scoreResetAt: session.scoreResetAt,
      kickedParticipants: Array.from(session.kickedParticipants?.entries() || []).map(([studentId, kicked]) => [
        studentId,
        cloneJson(kicked),
      ]),
    };
  }

  /** Restore a transition snapshot after a failed database commit. */
  restoreTransitionState(
    sessionId: string,
    snapshot: LessonSessionTransitionSnapshot,
  ): LessonSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;

    // What the failed transition did, read before anything is put back. Only a
    // rewind sets phaseRestored; a forward move or a move to the lobby clears it.
    const savedKicked = new Map(snapshot.kickedParticipants || []);
    // Answers other instances gave to the restored phase while this one waited.
    const answersElsewhere = new Map<string, unknown>();
    for (const [studentId, reported] of session.answersFromOtherPhases || []) {
      if (reported.phaseVersion !== snapshot.phaseVersion) continue;
      answersElsewhere.set(studentId, reported.latestAnswer);
      session.answersFromOtherPhases?.delete(studentId);
    }
    const transition = {
      scoreStamp: session.scoreResetAt !== snapshot.scoreResetAt ? session.scoreResetAt : undefined,
      wasRewind: session.phaseRestored === true,
      savedKicked,
      savedPhaseVersion: snapshot.phaseVersion,
      answersElsewhere,
    };
    session.currentPhase = snapshot.currentPhase;
    session.phaseVersion = snapshot.phaseVersion;
    session.phaseChangeId = snapshot.phaseChangeId;
    session.phaseRestored = snapshot.phaseRestored;
    session.resumePhase = snapshot.resumePhase;
    session.status = snapshot.status;
    session.participants = mergeLiveParticipants(
      snapshot.participants,
      session.participants,
      session.kickedParticipants,
      transition,
    );
    session.scoreResetAt = snapshot.scoreResetAt;
    // A cycle reset also cleared the points kept for removed students, including
    // anyone removed while it was saving. Put back what they had before it.
    if (transition.scoreStamp !== undefined) {
      const savedParticipants = new Map(snapshot.participants.map((participant) => [participant.studentId, participant]));
      for (const [studentId, kicked] of session.kickedParticipants || []) {
        if (kicked.participant.scoreAt !== transition.scoreStamp) continue;
        const saved = savedKicked.get(studentId)?.participant ?? savedParticipants.get(studentId);
        if (!saved) continue;
        kicked.participant.score = saved.score;
        kicked.participant.scoreAt = saved.scoreAt;
        kicked.participant.hasAnsweredCurrentPhase = saved.hasAnsweredCurrentPhase;
        kicked.participant.latestAnswer = saved.latestAnswer;
      }
    }
    session.activeSentenceIndex = snapshot.activeSentenceIndex;
    session.phaseSelectedIndices = cloneJson(snapshot.phaseSelectedIndices);
    session.sentenceFlags = new Map(
      snapshot.sentenceFlags.map(([index, studentIds]) => [index, new Set(studentIds)]),
    );
    session.pairs = cloneJson(snapshot.pairs);
    session.gameState = cloneJson(snapshot.gameState);
    session.currentDbSessionId = snapshot.currentDbSessionId;
    session.finalNotificationSent = snapshot.finalNotificationSent;
    session.phaseSnapshots = new Map(
      snapshot.phaseSnapshots.map(([phase, phaseSnapshot]) => [phase, cloneJson(phaseSnapshot)]),
    );

    return session;
  }

  /**
   * Reconcile an existing in-memory projection with the authoritative state
   * loaded from the database during a reconnect. A local session may already
   * exist when a client reconnects to a different Cloud Run instance, so this
   * must be callable even when createSession() would reuse that object.
   */
  reconcileRestoredState(
    sessionId: string,
    restoredState: RestoredLiveSessionState,
  ): LessonSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;

    const restoredPhase = restoredState.currentPhase === null || restoredState.currentPhase === undefined
      ? undefined
      : toNonNegativeInteger(restoredState.currentPhase);
    const restoredVersion = restoredState.phaseVersion === null || restoredState.phaseVersion === undefined
      ? undefined
      : toNonNegativeInteger(restoredState.phaseVersion);

    // Never let an older database read regress a projection that has already
    // received a newer phase event from the active tutor instance.
    if (restoredVersion !== undefined && restoredVersion < session.phaseVersion) {
      return session;
    }

    // Once versioning is active, a same-version phase mismatch can only come
    // from an old writer that does not know how to update phaseVersion. Keep
    // the already ordered in-memory state instead of accepting that legacy
    // overwrite. Version-zero rows remain recoverable for pre-migration live
    // sessions.
    if (
      restoredVersion !== undefined &&
      restoredVersion === session.phaseVersion &&
      restoredVersion > 0 &&
      restoredPhase !== undefined &&
      restoredPhase !== session.currentPhase
    ) {
      return session;
    }

    const phaseChanged =
      (restoredPhase !== undefined && restoredPhase !== session.currentPhase) ||
      (restoredVersion !== undefined && restoredVersion > session.phaseVersion);

    if (restoredPhase !== undefined) session.currentPhase = restoredPhase;
    if (restoredVersion !== undefined) session.phaseVersion = Math.max(session.phaseVersion, restoredVersion);
    if (typeof restoredState.phaseChangeId === "string" && restoredState.phaseChangeId) {
      session.phaseChangeId = restoredState.phaseChangeId;
    } else if (phaseChanged) {
      session.phaseChangeId = uuidv4();
    }
    if (restoredState.activeSentenceIndex !== undefined) {
      session.activeSentenceIndex = restoredState.activeSentenceIndex ?? undefined;
    }
    if (restoredState.phaseSelectedIndices !== undefined && restoredState.phaseSelectedIndices !== null) {
      session.phaseSelectedIndices = cloneJson(restoredState.phaseSelectedIndices);
    }
    if (restoredState.currentDbSessionId !== undefined) {
      session.currentDbSessionId = restoredState.currentDbSessionId ?? undefined;
    }
    if (restoredState.status) {
      session.status = restoredState.status;
    } else if (restoredPhase !== undefined) {
      session.status = restoredPhase > 0 ? "ACTIVE" : "LOBBY";
    }

    if (phaseChanged) {
      for (const participant of session.participants.values()) {
        participant.hasAnsweredCurrentPhase = false;
        participant.latestAnswer = undefined;
      }
      session.gameState = undefined;
      session.pairs = undefined;
      if (session.currentPhase === 1) session.sentenceFlags = new Map();
    }

    return session;
  }

  getSessionByTutorSocketId(socketId: string): LessonSession | undefined {
    for (const session of this.sessions.values()) {
      if (session.tutorSocketId === socketId) {
        return session;
      }
    }
    return undefined;
  }

  joinSessionByClassId(classId: string, studentId: string, name: string, socketId: string, pictureUrl?: string, resolvedUserId?: string): LessonSession | undefined {
    const session = this.getSessionByClassId(classId);
    if (!session) return undefined;

    const existing = session.participants.get(studentId);
    // A kicked student rejoining resumes their score; their answer only counts
    // if the class is still on the phase they were removed from.
    const kicked = existing ? undefined : session.kickedParticipants?.get(studentId);
    session.kickedParticipants?.delete(studentId);
    const previous = existing ?? kicked?.participant;
    const samePhase = !kicked || kicked.phaseVersion === session.phaseVersion;
    session.participants.set(studentId, {
      studentId,
      resolvedUserId: resolvedUserId ?? previous?.resolvedUserId,
      name,
      pictureUrl,
      socketId,
      score: previous ? previous.score : 0,
      scoreAt: previous?.scoreAt,
      hasAnsweredCurrentPhase: previous && samePhase ? previous.hasAnsweredCurrentPhase : false,
      latestAnswer: previous && samePhase ? previous.latestAnswer : undefined,
      isReady: previous ? previous.isReady : false,
      // A "restored:" id is a student known only from the database, not a connection.
      connectedAt: socketId.startsWith("restored:") ? undefined : Date.now(),
    });

    return session;
  }

  /** Merge a persisted participant without replacing a live socket identity. */
  mergePersistedParticipant(
    sessionId: string,
    studentId: string,
    name: string,
    pictureUrl: string | undefined,
    score: number,
    options: { keepLiveScore?: boolean } = {},
  ): LessonSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;

    const existing = session.participants.get(studentId);
    if (!existing) {
      if (session.kickedParticipants?.has(studentId)) return session;
      const joined = this.joinSessionByClassId(
        session.classId || "",
        studentId,
        name,
        `restored:${studentId}`,
        pictureUrl,
        studentId,
      );
      const restored = joined?.participants.get(studentId);
      if (restored) {
        restored.score = score;
        restored.scoreAt = undefined;
      }
      return joined;
    }

    existing.resolvedUserId = existing.resolvedUserId || studentId;
    if (name) existing.name = name;
    if (pictureUrl) existing.pictureUrl = pictureUrl;
    // A room alive in memory knows the score better than the database, whose
    // writes run behind it. Overwriting here made scores jump on any reconnect.
    if (!options.keepLiveScore) {
      existing.score = score;
      // Read from the database, so it carries no change time of its own.
      existing.scoreAt = undefined;
    }
    return session;
  }

  /**
   * A student the tutor removed, read back from the database by an instance
   * that is rebuilding the room. They stay out of the room, as a kick record
   * holding their points, so joining again resumes those points.
   */
  restoreRemovedParticipant(
    sessionId: string,
    studentId: string,
    name: string,
    pictureUrl: string | undefined,
    score: number,
    removedAt: number,
  ): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.participants.has(studentId) || session.kickedParticipants?.has(studentId)) return;
    if (!session.kickedParticipants) session.kickedParticipants = new Map();
    session.kickedParticipants.set(studentId, {
      participant: {
        studentId,
        resolvedUserId: studentId,
        name,
        pictureUrl,
        socketId: `restored:${studentId}`,
        score,
        hasAnsweredCurrentPhase: false,
        isReady: false,
      },
      // Never this phase's version: a rejoin does not bring back an answer.
      phaseVersion: -1,
      kickedAt: removedAt,
    });
  }

  /**
   * A removed student answered this phase before being removed: keep that, so
   * joining again does not open the question a second time.
   */
  markRemovedParticipantAnswered(sessionId: string, studentId: string, latestAnswer: unknown): void {
    const session = this.sessions.get(sessionId);
    const kicked = session?.kickedParticipants?.get(studentId);
    if (!session || !kicked) return;
    kicked.participant.hasAnsweredCurrentPhase = true;
    kicked.participant.latestAnswer = latestAnswer;
    kicked.phaseVersion = session.phaseVersion;
  }

  /** The student whose current socket this is, if any. */
  findParticipantBySocketId(socketId: string): { sessionId: string; studentId: string } | null {
    for (const [sessionId, session] of this.sessions.entries()) {
      for (const [studentId, participant] of session.participants.entries()) {
        if (participant.socketId === socketId) return { sessionId, studentId };
      }
    }
    return null;
  }

  /**
   * Marks a student offline unless they rejoined on a newer socket meanwhile.
   * Returns the session only when the roster changed.
   */
  markParticipantOffline(sessionId: string, studentId: string, socketId: string): LessonSession | undefined {
    const session = this.sessions.get(sessionId);
    const participant = session?.participants.get(studentId);
    if (!session || !participant || participant.socketId !== socketId || participant.offlineSince) return undefined;
    participant.offlineSince = Date.now();
    return session;
  }

  markTutorAway(sessionId: string, since = Date.now()): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || session.tutorAwaySince) return false;
    session.tutorAwaySince = since;
    return true;
  }

  clearTutorAway(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session?.tutorAwaySince) return false;
    session.tutorAwaySince = undefined;
    return true;
  }

  toggleReady(sessionId: string, studentId: string): LessonSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored) return undefined;

    const participant = session.participants.get(studentId);
    if (participant) {
      participant.isReady = !participant.isReady;
    }
    return session;
  }

  /**
   * Remove a student the tutor kicked so the rest of the class stops waiting
   * for them. A slow phone that never finishes a game would otherwise block
   * the whole room, because games and questions wait for every participant.
   */
  kickParticipant(sessionId: string, studentId: string): KickParticipantResult | undefined {
    const session = this.sessions.get(sessionId);
    const participant = session?.participants.get(studentId);
    if (!session || !participant) return undefined;

    session.participants.delete(studentId);
    if (!session.kickedParticipants) session.kickedParticipants = new Map();
    session.kickedParticipants.set(studentId, {
      participant: cloneJson(participant),
      phaseVersion: session.phaseVersion,
      kickedAt: Date.now(),
    });

    let flagsChanged = false;
    for (const [index, voters] of session.sentenceFlags?.entries() || []) {
      if (!voters.delete(studentId)) continue;
      flagsChanged = true;
      if (voters.size === 0) session.sentenceFlags?.delete(index);
    }

    const gameState = session.gameState;
    let votesChanged = false;
    // A kicked student no longer counts: not in a running vote, and not as
    // someone the class waits for if they rejoin mid-game.
    if (gameState?.status === "voting" && gameState.votes[studentId]) {
      delete gameState.votes[studentId];
      this.pruneVoteFirstSeen(gameState);
      votesChanged = true;
    }
    if (gameState?.expectedStudentIds) {
      gameState.expectedStudentIds = gameState.expectedStudentIds.filter((id) => id !== studentId);
    }
    let gameCompleted = false;
    let allAnswered = false;
    if (!session.phaseRestored) {
      if (
        gameState?.status === "playing" &&
        !gameState.results[studentId] &&
        this.hasEveryParticipantSubmittedGame(session, gameState)
      ) {
        gameState.status = "results";
        gameCompleted = true;
      } else if (!gameState && !participant.hasAnsweredCurrentPhase && session.participants.size > 0) {
        allAnswered = Array.from(session.participants.values()).every((p) => p.hasAnsweredCurrentPhase);
      }
    }

    return { session, participant, gameCompleted, allAnswered, flagsChanged, votesChanged };
  }

  private hasEveryParticipantSubmittedGame(session: LessonSession, gameState: GamePhaseState): boolean {
    const expected = gameState.expectedStudentIds;
    for (const studentId of session.participants.keys()) {
      // A student who joined after play began may play but is never waited for.
      if (expected && !expected.includes(studentId)) continue;
      if (!gameState.results[studentId]) return false;
    }
    return true;
  }

  removeParticipantBySocketId(socketId: string) {
    for (const [sessionId, session] of this.sessions.entries()) {
      for (const [studentId, participant] of session.participants.entries()) {
        if (participant.socketId === socketId) {
          session.participants.delete(studentId);
          return { sessionId, studentId };
        }
      }
    }
    return null;
  }

  setPhase(sessionId: string, phase: number): LessonSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;

    // Starting a new lesson cycle must not be able to rewind into the prior
    // cycle's checkpoints. Keep the existing cycle behavior intact while
    // clearing only the in-memory rewind history.
    if (phase === 1 && session.currentPhase === FINAL_LEADERBOARD_PHASE) {
      session.phaseSnapshots.clear();
      session.finalNotificationSent = false;
    } else {
      this.savePhaseSnapshot(session);
    }

    session.currentPhase = phase;
    session.phaseVersion += 1;
    session.phaseChangeId = uuidv4();
    session.phaseRestored = false;
    session.resumePhase = undefined;
    const resetAt = Date.now();
    for (const participant of session.participants.values()) {
      participant.hasAnsweredCurrentPhase = false;
      participant.latestAnswer = undefined;
      if (phase === 1) {
        participant.score = 0;
        participant.scoreAt = resetAt;
      }
    }
    if (phase === 1) {
      resetKickedScores(session, resetAt);
      session.scoreResetAt = resetAt;
    }
    session.gameState = undefined;

    // Reset sentence flags at the start of a fresh instructional cycle
    if (phase === 1) {
      session.sentenceFlags = new Map();
    }

    if (!session.phaseSelectedIndices) {
      session.phaseSelectedIndices = {};
    }

    // Force re-randomize every time we enter the phase
    // 7=MCQ 8=ShortAnswer 9=VocabPractice 11/12=SentencePractice 13=GuidedWriting prompt
    if (phase === COMPREHENSION_PHASE) {
      const count = session.articleData?.multipleChoiceQuestions?.length || 1;
      session.phaseSelectedIndices[COMPREHENSION_PHASE] = Math.floor(Math.random() * count);
    } else if (phase === GUIDED_RESPONSE_PHASE || phase === GUIDED_WRITING_PHASE) {
      const count = session.articleData?.shortAnswerQuestions?.length || 1;
      session.phaseSelectedIndices[phase] = getRandomIndex(count);
    } else if (phase === VOCABULARY_PRACTICE_PHASE) {
      const count = session.articleData?.words?.length || 1;
      session.phaseSelectedIndices[VOCABULARY_PRACTICE_PHASE] = Math.floor(Math.random() * count);
    } else if (phase === SENTENCE_PRACTICE_PHASE || phase === SENTENCE_ORDER_PHASE) {
      session.phaseSelectedIndices[phase] = getRandomLongSentenceIndex(session.articleData?.sentences || []);
    }

    const gameCategory = getGameCategoryForPhase(phase);
    if (gameCategory) {
      session.gameState = {
        phase,
        category: gameCategory,
        status: "voting",
        votes: {},
        results: {},
        voteFirstSeen: {},
      };
    }

    // Pair Conversation: shuffle students into fresh pairs every entry
    if (phase === PAIR_CONVERSATION_PHASE) {
      this.generatePairs(session);
    }

    if (phase > 0) {
      session.status = 'ACTIVE';
    }

    logger.info(`[Service] Session phase changed to: ${phase}`);
    if ([COMPREHENSION_PHASE, GUIDED_RESPONSE_PHASE, VOCABULARY_PRACTICE_PHASE, SENTENCE_PRACTICE_PHASE, SENTENCE_ORDER_PHASE, GUIDED_WRITING_PHASE].includes(phase)) {
       const idx = session.phaseSelectedIndices?.[phase] || 0;
       logger.info(`[Service] Selected Question Index for Phase ${phase}:`, idx);
    }

    return session;
  }

  rewindPhase(sessionId: string, phase: number): LessonSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session || phase >= session.currentPhase || phase < 1) return undefined;

    const snapshot = session.phaseSnapshots.get(phase);
    if (!snapshot) return undefined;

    const currentParticipants = session.participants;
    const restoredParticipants = new Map<string, SessionParticipant>();
    const rewoundAt = Date.now();

    for (const saved of snapshot.participants) {
      if (session.kickedParticipants?.has(saved.studentId)) continue;
      const liveParticipant = currentParticipants.get(saved.studentId);
      restoredParticipants.set(saved.studentId, {
        ...cloneJson(saved),
        // A participant may have reconnected since this checkpoint was made;
        // never restore an obsolete socket id or connection state.
        socketId: liveParticipant?.socketId || saved.socketId,
        offlineSince: liveParticipant?.offlineSince,
        connectedAt: liveParticipant?.connectedAt,
        // The checkpoint's score is now the current one everywhere.
        scoreAt: rewoundAt,
      });
    }
    session.scoreResetAt = rewoundAt;

    // Keep students who joined after the checkpoint in the room. They remain
    // eligible for the live session but have not answered the restored phase.
    for (const [studentId, participant] of currentParticipants.entries()) {
      if (restoredParticipants.has(studentId)) continue;
      restoredParticipants.set(studentId, {
        ...participant,
        hasAnsweredCurrentPhase: false,
        latestAnswer: undefined,
      });
    }

    const resumePhase = session.phaseRestored && session.resumePhase !== undefined
      ? session.resumePhase
      : session.currentPhase;

    session.currentPhase = snapshot.currentPhase;
    session.phaseVersion += 1;
    session.phaseChangeId = uuidv4();
    session.phaseRestored = true;
    session.resumePhase = resumePhase;
    session.status = snapshot.status === "LOBBY" ? "ACTIVE" : snapshot.status;
    session.participants = restoredParticipants;
    session.activeSentenceIndex = snapshot.activeSentenceIndex;
    session.phaseSelectedIndices = cloneJson(snapshot.phaseSelectedIndices);
    session.sentenceFlags = new Map(
      snapshot.sentenceFlags.map(([index, studentIds]) => [index, new Set(studentIds)]),
    );
    session.pairs = cloneJson(snapshot.pairs);
    session.gameState = cloneJson(snapshot.gameState);
    // A game left mid-round cannot resume in a review-only phase, so show it as
    // ended. Otherwise phones mount the game and then never send a score.
    if (session.gameState && ["countdown", "playing"].includes(session.gameState.status)) {
      session.gameState.status = "results";
    }
    session.currentDbSessionId = snapshot.currentDbSessionId;

    logger.info(`[Service] Rewound session ${sessionId} to phase ${phase}`);
    return session;
  }

  private savePhaseSnapshot(session: LessonSession) {
    // Phase 0 is a lobby and is not a valid target for the tutor's Previous
    // action, so it does not need a checkpoint.
    if (session.currentPhase < 1) return;

    session.phaseSnapshots.set(session.currentPhase, {
      currentPhase: session.currentPhase,
      status: session.status,
      participants: Array.from(session.participants.values()).map((participant) => cloneJson(participant)),
      activeSentenceIndex: session.activeSentenceIndex,
      phaseSelectedIndices: cloneJson(session.phaseSelectedIndices),
      sentenceFlags: Array.from(session.sentenceFlags?.entries() || []).map(([index, studentIds]) => [
        index,
        Array.from(studentIds),
      ]),
      pairs: cloneJson(session.pairs),
      gameState: cloneJson(session.gameState),
      currentDbSessionId: session.currentDbSessionId,
    });
  }

  getGameStatePayload(session?: LessonSession): GamePhaseState | null {
    if (!session?.gameState) return null;
    return {
      ...session.gameState,
      votes: { ...session.gameState.votes },
      // Rank the merged results every time. Bus messages and checkpoints can
      // contain an earlier ranking from before other students submitted.
      results: session.gameState.selectedGameId === "potion-rush"
        ? getRankedPotionRushResults(session.gameState.results ?? {})
        : { ...session.gameState.results },
      voteFirstSeen: { ...session.gameState.voteFirstSeen },
      leadingGameId: session.gameState.status === "voting"
        ? this.pickVoteWinner(session.gameState)
        : session.gameState.selectedGameId,
      serverNow: Date.now(),
    };
  }

  /**
   * The one rule for who wins a vote: most votes, then the game voted for first,
   * then the category's default game when nobody voted.
   */
  private pickVoteWinner(gameState: GamePhaseState): string | undefined {
    const counts = new Map<string, number>();
    for (const gameId of Object.values(gameState.votes)) {
      counts.set(gameId, (counts.get(gameId) || 0) + 1);
    }
    let selectedGameId = getDefaultGameForCategory(gameState.category);
    let selectedCount = -1;
    let selectedFirstSeen = Number.POSITIVE_INFINITY;
    for (const [gameId, count] of counts.entries()) {
      if (!isEnabledGameForCategory(gameState.category, gameId)) continue;
      const firstSeen = gameState.voteFirstSeen[gameId] || Number.POSITIVE_INFINITY;
      if (count > selectedCount || (count === selectedCount && firstSeen < selectedFirstSeen)) {
        selectedGameId = gameId;
        selectedCount = count;
        selectedFirstSeen = firstSeen;
      }
    }
    return selectedGameId;
  }

  /** A game nobody votes for any more gives up its first-vote priority. */
  private pruneVoteFirstSeen(gameState: GamePhaseState): void {
    const stillVoted = new Set(Object.values(gameState.votes));
    for (const gameId of Object.keys(gameState.voteFirstSeen)) {
      if (!stillVoted.has(gameId)) delete gameState.voteFirstSeen[gameId];
    }
  }

  startGameVote(sessionId: string, phase: number): GamePhaseState | null {
    const session = this.sessions.get(sessionId);
    const category = getGameCategoryForPhase(phase);
    if (!session || session.phaseRestored || !category) return null;
    session.gameState = {
      phase,
      category,
      status: "voting",
      votes: {},
      results: {},
      voteFirstSeen: {},
    };
    return this.getGameStatePayload(session);
  }

  submitGameVote(sessionId: string, studentId: string, gameId: string): GamePhaseState | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored || !session.gameState || session.gameState.status !== "voting") return null;
    if (!isEnabledGameForCategory(session.gameState.category, gameId)) return null;
    session.gameState.votes[studentId] = gameId;
    this.pruneVoteFirstSeen(session.gameState);
    if (!session.gameState.voteFirstSeen[gameId]) {
      session.gameState.voteFirstSeen[gameId] = Date.now();
    }
    return this.getGameStatePayload(session);
  }

  lockGameVote(sessionId: string): GamePhaseState | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored || !session.gameState) return null;
    const selectedGameId = this.pickVoteWinner(session.gameState);
    if (selectedGameId) {
      session.gameState.selectedGameId = selectedGameId;
      session.gameState.status = "ready";
      session.gameState.tutorialEnabled = true;
      session.gameState.teacherDemoEnabled = false;
    } else {
      delete session.gameState.selectedGameId;
    }
    return this.getGameStatePayload(session);
  }

  startGameIntro(
    sessionId: string,
    options: { tutorialEnabled?: boolean; teacherDemoEnabled?: boolean } = {},
  ): GamePhaseState | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored || !session.gameState || session.gameState.status !== "ready") return null;

    session.gameState.tutorialEnabled = options.tutorialEnabled !== false;
    session.gameState.teacherDemoEnabled = options.teacherDemoEnabled === true;
    if (session.gameState.teacherDemoEnabled) {
      session.gameState.status = "teacher_demo";
    } else if (session.gameState.tutorialEnabled) {
      session.gameState.status = "tutorial";
    } else {
      return this.startGameCountdown(sessionId);
    }

    return this.getGameStatePayload(session);
  }

  advanceGameIntro(sessionId: string, durationMs = 5000): GamePhaseState | null {
    const session = this.sessions.get(sessionId);
    const gameState = session?.gameState;
    if (!session || session.phaseRestored || !gameState) return null;

    if (gameState.status === "teacher_demo" && gameState.tutorialEnabled) {
      gameState.status = "tutorial";
      return this.getGameStatePayload(session);
    }

    if (["ready", "teacher_demo", "tutorial"].includes(gameState.status)) {
      return this.startGameCountdown(sessionId, durationMs);
    }

    return null;
  }

  startGameCountdown(sessionId: string, durationMs = 5000): GamePhaseState | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored || !session.gameState) return null;
    if (!session.gameState.selectedGameId) {
      this.lockGameVote(sessionId);
    }
    if (!session.gameState.selectedGameId) return null;
    session.gameState.status = "countdown";
    session.gameState.countdownEndsAt = Date.now() + durationMs;
    return this.getGameStatePayload(session);
  }

  markGamePlaying(sessionId: string, expectedCountdownEndsAt?: number): GamePhaseState | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored || !session.gameState) return null;
    if (
      expectedCountdownEndsAt !== undefined &&
      (session.gameState.status !== "countdown" ||
        session.gameState.countdownEndsAt !== expectedCountdownEndsAt)
    ) {
      return null;
    }
    session.gameState.status = "playing";
    session.gameState.playingStartedAt = Date.now();
    session.gameState.expectedStudentIds = Array.from(session.participants.keys());
    return this.getGameStatePayload(session);
  }

  /**
   * The tutor closes a running game. Anyone without a result simply has none,
   * which is already what "did not play" means. A late result is still accepted.
   */
  endGame(sessionId: string): { session: LessonSession; gameState: GamePhaseState } | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored || session.gameState?.status !== "playing") return null;
    session.gameState.status = "results";
    return { session, gameState: this.getGameStatePayload(session)! };
  }

  submitGameResult(
    sessionId: string,
    studentId: string,
    result: { gameId?: string; score?: number; correct?: number; total?: number; durationMs?: number; potionRush?: unknown },
  ): { session: LessonSession; gameState: GamePhaseState; accepted: boolean; allSubmitted: boolean } | null {
    const session = this.sessions.get(sessionId);
    const gameState = session?.gameState;
    if (!session || session.phaseRestored || !gameState || !["playing", "results"].includes(gameState.status)) return null;
    // A game left over from an earlier phase takes no more results.
    if (gameState.phase !== session.currentPhase) return null;
    if (gameState.results[studentId]) {
      return {
        session,
        gameState: this.getGameStatePayload(session)!,
        accepted: false,
        allSubmitted: this.hasEveryParticipantSubmittedGame(session, gameState),
      };
    }
    const participant = session.participants.get(studentId);
    if (!participant) return null;
    const gameId = gameState.selectedGameId;
    if (!gameId || !isEnabledGameForCategory(gameState.category, gameId)) return null;
    if (result.gameId && result.gameId !== gameId) return null;

    const isBoundedInteger = (value: unknown, max: number) =>
      value === undefined ||
      (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max);
    // An older client can report more attempts than this. Cap the counts rather
    // than drop the result: a dropped result leaves the whole class waiting.
    const MAX_RESULT_COUNT = 100;
    const capCount = (value: number | undefined) =>
      value === undefined ? undefined : Math.min(value, MAX_RESULT_COUNT);
    const correct = capCount(result.correct);
    const total = capCount(result.total);
    if (
      !isBoundedInteger(result.score, Number.MAX_SAFE_INTEGER) ||
      !isBoundedInteger(result.correct, Number.MAX_SAFE_INTEGER) ||
      !isBoundedInteger(result.total, Number.MAX_SAFE_INTEGER) ||
      !isBoundedInteger(result.durationMs, 30 * 60 * 1000) ||
      (correct !== undefined && total !== undefined && correct > total)
    ) {
      return null;
    }

    // Game results are client-reported, so validate them above and cap the score
    // rather than reject it: a dropped result leaves the student shown as still
    // playing. Game points are only lesson points, not money-bearing metrics.
    // Keep this value in the participant tally so student and tutor views agree.
    const isPotionRush = gameId === "potion-rush";
    const score = Math.min(result.score ?? 0, isPotionRush ? MAX_POTION_RUSH_SCORE : MAX_GAME_SCORE);
    const potionRush = isPotionRush ? readPotionRushResult(result.potionRush) : undefined;
    const durationMs = result.durationMs;
    participant.score = (participant.score || 0) + score;
    participant.scoreAt = Date.now();
    participant.hasAnsweredCurrentPhase = true;
    participant.latestAnswer = { gameId, score, correct, total };
    gameState.results[studentId] = {
      studentId,
      name: participant.name,
      gameId,
      score,
      correct,
      total,
      durationMs,
      ...(potionRush ? { potionRush } : {}),
      submittedAt: Date.now(),
    };
    // Keep the game mounted for students who have not submitted yet. The
    // tutor can still monitor partial results, while the shared results view
    // only becomes final once every current participant has submitted.
    // Count current participants only: a kicked student's earlier result
    // stays on the board but must not stand in for someone still playing.
    const allSubmitted = this.hasEveryParticipantSubmittedGame(session, gameState);
    // A late result after the tutor ended the game must not reopen it.
    if (gameState.status !== "results") {
      gameState.status = allSubmitted ? "results" : "playing";
    }
    return {
      session,
      gameState: this.getGameStatePayload(session)!,
      accepted: true,
      allSubmitted,
    };
  }

  // Pair Conversation: randomly pair up everyone in the room.
  // An odd student out joins the last pair as a group of three.
  private generatePairs(session: LessonSession) {
    const ids = Array.from(session.participants.keys());
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }

    const pairs: { pairNumber: number; studentIds: string[] }[] = [];
    for (let i = 0; i + 1 < ids.length; i += 2) {
      pairs.push({ pairNumber: pairs.length + 1, studentIds: [ids[i], ids[i + 1]] });
    }
    if (ids.length % 2 === 1) {
      const leftover = ids[ids.length - 1];
      if (pairs.length > 0) {
        pairs[pairs.length - 1].studentIds.push(leftover);
      } else {
        pairs.push({ pairNumber: 1, studentIds: [leftover] });
        if (process.env.NODE_ENV !== "production") {
          pairs[0].studentIds.push("mock-student-dev");
        }
      }
    }

    session.pairs = pairs;
    logger.info(`[Service] Generated ${pairs.length} conversation pair(s) for session ${session.sessionId}`);
  }

  // Serialize pairs with display info for broadcast to tutor + students
  getPairsPayload(session: LessonSession): PairPayload[] {
    return (session.pairs ?? []).map((pair) => ({
      pairNumber: pair.pairNumber,
      members: pair.studentIds.map((studentId) => {
        const participant = session.participants.get(studentId);
        return {
          studentId,
          name: participant?.name || (studentId.startsWith('mock') ? 'เพื่อนสมมติ (Dev)' : '?'),
          pictureUrl: participant?.pictureUrl,
        };
      }),
    }));
  }

  /**
   * Keep the local in-memory projection current when a student socket is
   * connected to a different learning-service instance than the tutor. The
   * PostgreSQL bus already mirrors the UI event; applying the same event here
   * prevents a later answer/reconnect from being evaluated against an old
   * phase on that instance.
   */
  /**
   * Applies an event another service instance published. `isLocalSocket` tells
   * whether a socket id is connected to this instance.
   */
  applyRemoteEvent(
    sessionId: string,
    event: string,
    payload: unknown,
    options: {
      isLocalSocket?: (socketId: string) => boolean;
      // The sender stamps score changes. Without it (an older revision during a
      // deploy) the sender's scores are taken as before.
      scoreClock?: boolean;
    } = {},
  ): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    if (event === "session_deleted") {
      this.deleteSession(sessionId);
      return;
    }

    if (event === "tutor_away") {
      const since = isRecord(payload) ? Number(payload.since) : NaN;
      session.tutorAwaySince = session.tutorAwaySince || (Number.isFinite(since) ? since : Date.now());
      return;
    }

    if (event === "tutor_back") {
      session.tutorAwaySince = undefined;
      return;
    }

    if (event === "tutor_owner_changed") {
      if (!isRecord(payload) || typeof payload.tutorSocketId !== "string") return;
      const ownerVersion = Number(payload.tutorOwnerVersion);
      if (
        Number.isFinite(ownerVersion) &&
        ownerVersion < session.tutorOwnerVersion
      ) {
        return;
      }
      session.tutorSocketId = payload.tutorSocketId;
      if (Number.isFinite(ownerVersion)) {
        session.tutorOwnerVersion = ownerVersion;
      }
      return;
    }

    if (event === "phase_changed") {
      this.applyRemotePhase(session, payload);
      return;
    }

    if (event === "kicked") {
      if (isRecord(payload) && typeof payload.studentId === "string") {
        this.kickParticipant(sessionId, payload.studentId);
      }
      return;
    }

    if (event === "participants_updated" || event === "participant_joined" || event === "participant_left") {
      if (!isRecord(payload) || !Array.isArray(payload.participants)) return;
      const rosterPhaseVersion = typeof payload.phaseVersion === "number" ? payload.phaseVersion : undefined;
      for (const raw of payload.participants) {
        if (!isRecord(raw) || typeof raw.studentId !== "string") continue;
        const kicked = session.kickedParticipants?.get(raw.studentId);
        if (kicked) {
          // Only a real connection made after the kick means the student rejoined
          // on another instance. The same socket is a list sent before the kick
          // arrived, and a "restored:" placeholder is an instance that rebuilt
          // the room from the database and never saw the kick.
          if (!rejoinedAfterKick(raw, kicked)) continue;
          session.kickedParticipants?.delete(raw.studentId);
        }
        // A student back from a kick keeps the points they had, and their answer
        // only if the class is still on the phase they were removed in.
        const fromKick = kicked && !session.participants.has(raw.studentId)
          ? kicked.phaseVersion === session.phaseVersion
            ? kicked.participant
            : { ...kicked.participant, hasAnsweredCurrentPhase: false, latestAnswer: undefined }
          : undefined;
        const existing = session.participants.get(raw.studentId) ?? fromKick;
        if (
          rosterPhaseVersion !== undefined &&
          rosterPhaseVersion !== session.phaseVersion &&
          raw.hasAnsweredCurrentPhase === true &&
          Object.prototype.hasOwnProperty.call(raw, "latestAnswer")
        ) {
          if (!session.answersFromOtherPhases) session.answersFromOtherPhases = new Map();
          session.answersFromOtherPhases.set(raw.studentId, { phaseVersion: rosterPhaseVersion, latestAnswer: raw.latestAnswer });
        }
        const score = options.scoreClock
          ? pickParticipantScore(existing, raw)
          : {
            score: typeof raw.score === "number" ? raw.score : existing?.score || 0,
            scoreAt: typeof raw.score === "number" ? undefined : existing?.scoreAt,
          };
        const connection = pickParticipantConnection(existing, raw, options.isLocalSocket);
        const answer = pickParticipantAnswer(existing, raw, rosterPhaseVersion, session.phaseVersion, options.isLocalSocket);
        session.participants.set(raw.studentId, {
          studentId: raw.studentId,
          resolvedUserId: typeof raw.resolvedUserId === "string"
            ? raw.resolvedUserId
            : existing?.resolvedUserId,
          name: typeof raw.name === "string" ? raw.name : existing?.name || "Student",
          pictureUrl: typeof raw.pictureUrl === "string"
            ? raw.pictureUrl
            : existing?.pictureUrl,
          socketId: connection.socketId,
          connectedAt: connection.connectedAt,
          score: score.score,
          scoreAt: score.scoreAt,
          hasAnsweredCurrentPhase: answer.hasAnsweredCurrentPhase,
          latestAnswer: answer.latestAnswer,
          isReady: typeof raw.isReady === "boolean"
            ? raw.isReady
            : existing?.isReady === true,
          offlineSince: connection.offlineSince,
        });
      }
      return;
    }

    if (event === "active_sentence_synced" && isRecord(payload)) {
      const index = Number(payload.activeSentenceIndex);
      if (Number.isInteger(index)) session.activeSentenceIndex = index;
      return;
    }

    if (
      (event === "game_state_changed" || event === "game_votes_updated" || event === "game_results_updated")
      && isRecord(payload)
    ) {
      const incoming = isRecord(payload.gameState)
        ? cloneJson(payload.gameState as GamePhaseState)
        : undefined;
      // A result accepted elsewhere just before the class moved on belongs to the
      // phase that is over. Events arrive in order, so a current one is never
      // behind its own phase change.
      if (incoming && incoming.phase !== session.currentPhase) return;
      const current = session.gameState;
      const sameRound = Boolean(
        incoming && current &&
        incoming.phase === current.phase &&
        incoming.selectedGameId === current.selectedGameId &&
        incoming.playingStartedAt !== undefined &&
        incoming.playingStartedAt === current.playingStartedAt,
      );
      if (incoming && current && sameRound) {
        // Another instance may publish what it saw just before the tutor ended
        // the game here, or before a result arrived here. Within one round,
        // results only grow and a closed game stays closed.
        incoming.results = { ...current.results, ...incoming.results };
        if (current.status === "results" && incoming.status === "playing") incoming.status = "results";
        // Two last results can land on two instances at once, each missing the
        // other's. With both merged, the round is over.
        if (
          incoming.status === "playing" &&
          session.participants.size > 0 &&
          this.hasEveryParticipantSubmittedGame(session, incoming)
        ) {
          incoming.status = "results";
        }
      }
      session.gameState = incoming;
    }
  }

  private applyRemotePhase(session: LessonSession, payload: unknown): void {
    if (!isRecord(payload)) return;
    const phase = Number(payload.phase);
    if (!Number.isInteger(phase) || phase < 0 || phase > FINAL_LEADERBOARD_PHASE) return;

    const phaseVersion = payload.phaseVersion === null || payload.phaseVersion === undefined
      ? undefined
      : toNonNegativeInteger(payload.phaseVersion);
    const phaseChangeId = typeof payload.phaseChangeId === "string"
      ? payload.phaseChangeId
      : undefined;
    if (phaseVersion !== undefined) {
      // A phase transition is uniquely identified by its version. Equal and
      // older events are duplicates/stale deliveries and must not overwrite
      // the current projection.
      // Version zero is reserved for legacy rows created before the versioned
      // protocol. Allow one phase snapshot at that version when its transition
      // id differs so those rows can still be repaired across instances.
      if (
        phaseVersion < session.phaseVersion ||
        (phaseVersion === session.phaseVersion && phaseVersion > 0)
      ) return;
    } else if (session.phaseVersion > 0) {
      // Legacy unversioned events cannot be ordered safely once this session
      // has entered the versioned protocol.
      return;
    }
    if (phaseChangeId && phaseChangeId === session.phaseChangeId) return;

    const phaseChanged =
      phase !== session.currentPhase ||
      phaseVersion !== undefined ||
      (phaseChangeId !== undefined && phaseChangeId !== session.phaseChangeId);
    session.currentPhase = phase;
    if (phaseVersion !== undefined) session.phaseVersion = phaseVersion;
    if (phaseChangeId) session.phaseChangeId = phaseChangeId;
    else if (phaseChanged) session.phaseChangeId = uuidv4();
    session.phaseRestored = payload.phaseRestored === true;
    session.resumePhase = typeof payload.resumePhase === "number"
      ? payload.resumePhase
      : undefined;
    session.activeSentenceIndex = typeof payload.activeSentenceIndex === "number"
      ? payload.activeSentenceIndex
      : undefined;
    if (isRecord(payload.phaseSelectedIndices)) {
      session.phaseSelectedIndices = cloneJson(payload.phaseSelectedIndices as Record<number, number>);
    }
    if (Object.prototype.hasOwnProperty.call(payload, "currentDbSessionId")) {
      session.currentDbSessionId = typeof payload.currentDbSessionId === "string"
        ? payload.currentDbSessionId
        : undefined;
    }
    session.gameState = isRecord(payload.gameState)
      ? cloneJson(payload.gameState as GamePhaseState)
      : undefined;

    if (phase === PAIR_CONVERSATION_PHASE && Array.isArray(payload.pairs)) {
      session.pairs = payload.pairs
        .filter(isRecord)
        .map((pair, index) => {
          const memberIds = Array.isArray(pair.studentIds)
            ? pair.studentIds.filter((studentId): studentId is string => typeof studentId === "string")
            : Array.isArray(pair.members)
              ? pair.members
                .filter(isRecord)
                .map((member) => member.studentId)
                .filter((studentId): studentId is string => typeof studentId === "string")
              : [];
          return {
            pairNumber: Number.isInteger(Number(pair.pairNumber))
              ? Number(pair.pairNumber)
              : index + 1,
            studentIds: memberIds,
          };
        });
    } else {
      session.pairs = undefined;
    }

    session.status = phase > 0 ? "ACTIVE" : "LOBBY";
    if (phaseChanged) {
      const resetAt = Date.now();
      // A new cycle starts at phase 1; a tutor going back to phase 1 does not.
      const newCycle = phase === 1 && payload.phaseRestored !== true;
      for (const participant of session.participants.values()) {
        participant.hasAnsweredCurrentPhase = false;
        participant.latestAnswer = undefined;
        if (newCycle) {
          participant.score = 0;
          // Newer than any list sent before the reset, so none can undo it.
          participant.scoreAt = resetAt;
        }
      }
      if (newCycle) resetKickedScores(session, resetAt);
      if (phase === 1) session.sentenceFlags = new Map();
    }
  }

  syncActiveSentence(sessionId: string, index: number): LessonSession | null {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.activeSentenceIndex = index;
    }
    return session || null;
  }

  submitAnswer(sessionId: string, studentId: string, answer: any): { session: LessonSession, allAnswered: boolean, accepted: boolean } | undefined {
    const reservation = this.reserveAnswer(sessionId, studentId);
    if (!reservation || !reservation.accepted) return reservation;
    return this.completeReservedAnswer(sessionId, studentId, answer);
  }

  /**
   * Atomically reserve the student's one submission for the current phase.
   * Call this before starting any external/slow work such as an AI request.
   */
  reserveAnswer(sessionId: string, studentId: string): { session: LessonSession, allAnswered: boolean, accepted: boolean } | undefined {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored) return undefined;

    const participant = session.participants.get(studentId);
    if (!participant) return undefined;

    if (participant.hasAnsweredCurrentPhase) {
      return { session, allAnswered: false, accepted: false };
    }

    participant.hasAnsweredCurrentPhase = true;
    return { session, allAnswered: false, accepted: true };
  }

  /** Complete an earlier reservation after the provider result is available. */
  completeReservedAnswer(sessionId: string, studentId: string, answer: any): { session: LessonSession, allAnswered: boolean, accepted: boolean } | undefined {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored) return undefined;
    const participant = session.participants.get(studentId);
    if (!participant || !participant.hasAnsweredCurrentPhase) return undefined;

    // Normalize answer (trim whitespace, convert to string if MCQ).
    participant.latestAnswer = typeof answer === 'string' ? answer.trim() : answer;

    let allAnswered = true;
    if (session.participants.size === 0) {
      allAnswered = false;
    } else {
      for (const p of session.participants.values()) {
        if (!p.hasAnsweredCurrentPhase) {
          allAnswered = false;
          break;
        }
      }
    }

    return { session, allAnswered, accepted: true };
  }

  /**
   * Release a reservation when the socket handler fails before it can commit
   * the answer. Without this rollback, a transient exception would leave the
   * student permanently marked as answered for the phase and unable to retry.
   */
  releaseReservedAnswer(sessionId: string, studentId: string): boolean {
    const session = this.sessions.get(sessionId);
    const participant = session?.participants.get(studentId);
    if (!participant || !participant.hasAnsweredCurrentPhase || participant.latestAnswer !== undefined) {
      return false;
    }

    participant.hasAnsweredCurrentPhase = false;
    return true;
  }

  endQuestion(sessionId: string): { session: LessonSession; answers: Array<{ studentId: string; answer: any }> } | undefined {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored) return undefined;

    const answers = Array.from(session.participants.values())
      .filter((participant) => participant.hasAnsweredCurrentPhase)
      .map((participant) => ({
        studentId: participant.studentId,
        answer: participant.latestAnswer,
      }));

    return { session, answers };
  }

  // Toggle a student's flag on a sentence (Phase 3 Reading). Returns updated count for that sentence.
  toggleSentenceFlag(sessionId: string, studentId: string, sentenceIndex: number):
    { session: LessonSession; sentenceIndex: number; count: number; flagged: boolean } | undefined {
    const session = this.sessions.get(sessionId);
    if (!session || session.phaseRestored) return undefined;

    if (!session.sentenceFlags) session.sentenceFlags = new Map();

    let voters = session.sentenceFlags.get(sentenceIndex);
    if (!voters) {
      voters = new Set();
      session.sentenceFlags.set(sentenceIndex, voters);
    }

    let flagged: boolean;
    if (voters.has(studentId)) {
      voters.delete(studentId);
      flagged = false;
    } else {
      voters.add(studentId);
      flagged = true;
    }

    if (voters.size === 0) session.sentenceFlags.delete(sentenceIndex);

    return { session, sentenceIndex, count: voters.size, flagged };
  }

  // Serialize all flag counts for broadcast: { sentenceIndex: count }
  getFlagCounts(session: LessonSession): Record<number, number> {
    const result: Record<number, number> = {};
    if (!session.sentenceFlags) return result;
    for (const [idx, voters] of session.sentenceFlags.entries()) {
      if (voters.size > 0) result[idx] = voters.size;
    }
    return result;
  }

  deleteSession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    
    this.sessions.delete(sessionId);
    if (session.classId) {
      this.classToSessionId.delete(session.classId);
    }
    return true;
  }
}

export const lessonSessionService = new LessonSessionService();
