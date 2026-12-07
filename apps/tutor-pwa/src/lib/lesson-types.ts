export interface Participant {
  studentId: string;
  name: string;
  pictureUrl?: string;
  score: number;
  /** Set when the student's phone has been disconnected for a while. */
  offlineSince?: number;
  [key: string]: any;
}

export interface VocabularyWord {
  vocabulary?: string;
  word?: string;
  text?: string;
  translation?: string;
  meaning?: string;
  [key: string]: any;
}

export interface Sentence {
  text: string;
  translation?: string;
  [key: string]: any;
}

export interface Question {
  question: string;
  options: string[];
  correctAnswerIndex: number;
  [key: string]: any;
}

export interface ArticleData {
  id: string;
  title: string;
  imageUrl?: string;
  summary?: string;
  cefrLevel?: string;
  isCompleted?: boolean;
  content: {
    words: VocabularyWord[];
    sentences: Sentence[];
    comprehensionQuestions: Question[];
    [key: string]: any;
  };
  [key: string]: any;
}

export interface LessonPair {
  pairNumber: number;
  members: { studentId: string; name: string; pictureUrl?: string }[];
}

export type GameCategory = "vocabulary" | "sentence";
export type GamePhaseStatus = "voting" | "ready" | "teacher_demo" | "tutorial" | "countdown" | "playing" | "results";

export interface GamePhaseResult {
  studentId: string;
  name: string;
  gameId: string;
  score: number;
  correct?: number;
  total?: number;
  durationMs?: number;
  potionRush?: { served: number; serviceMs: number | null };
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
  /** Server time when play began. */
  playingStartedAt?: number;
  /** Who the class waits for: students in the room when play began. */
  expectedStudentIds?: string[];
  /** The game that would win if the vote closed now (server's tie rule). */
  leadingGameId?: string;
  /** Server time when this state was sent, for a device with a wrong clock. */
  serverNow?: number;
}

export interface TutorSessionData {
  sessionId: string;
  currentPhase: number;
  phaseVersion?: number;
  phaseChangeId?: string;
  phaseRestored?: boolean;
  resumePhase?: number;
  activeSentenceIndex?: number;
  flagCounts?: Record<number, number>;
  articleData?: ArticleData;
  phaseSelectedIndices?: Record<number, number>;
  pairs?: LessonPair[] | null;
  gameState?: GamePhaseState | null;
  [key: string]: any;
}

export interface AnswerData {
  studentId: string;
  name: string;
  [key: string]: any;
}
