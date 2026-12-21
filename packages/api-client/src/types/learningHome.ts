/**
 * Shared TypeScript contracts mirroring GET /v1/student/learning-home
 * in packages/contracts/openapi/learning.v1.yaml.
 */

export type StorytimePart = "book" | "decodable" | "song";

export type AdventurePathNodeKind = "article" | "storytime_week" | "storytime_review";

export type AdventurePathNodeState = "done" | "current" | "available" | "locked";

export type StudentBadgeCode =
  | "FIRST_STEP"
  | "VOICE_BUDDY"
  | "LIVE_STAR"
  | "TRIO_WEEK"
  | "HALFWAY_EXPLORER"
  | "BOOK_FINISHER"
  | "STEADY_READER"
  | "WEEK8_REVIEWER";

export interface LearningHomeCycleItem {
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
}

export interface LearningHomeClassSummary {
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
  cycles: LearningHomeCycleItem[];
}

export interface LearningHomePendingPayment {
  classId: string;
  cycleId?: string | null;
  name: string;
  status: string;
  tutorName: string;
  nextSession: string;
  bookName: string | null;
  bookCode: string | null;
  seriesCefr: string;
  priceThb: number;
  paymentExpiresAt?: string | null;
}

export interface AdventurePathStorytimePart {
  part: StorytimePart;
  completed: boolean;
}

export interface AdventurePathNode {
  nodeId: string;
  kind: AdventurePathNodeKind;
  order: number;
  title: string;
  state: AdventurePathNodeState;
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
  storytimeParts?: AdventurePathStorytimePart[];
}

export interface AdventurePath {
  classId: string | null;
  cycleId: string | null;
  bookTitle: string | null;
  bookCode: string | null;
  isStorytime: boolean;
  completedCount: number;
  totalCount: number;
  percent: number;
  nodes: AdventurePathNode[];
}

export interface StudentVoiceActiveSession {
  sessionId: string;
  expiresAt: string;
  articleId: string;
  classBookCycleId: string;
}

export interface StudentVoiceSummary {
  enabled: boolean;
  cycleId: string | null;
  totalSeconds: number;
  unlockedSeconds: number;
  usedSeconds: number;
  remainingSeconds: number;
  completedArticles: number;
  completedSessionsCount: number;
  activeSession: StudentVoiceActiveSession | null;
}

export interface StudentWeeklyActivityDay {
  day: string;
  minutes: number;
  active: boolean;
}

export interface StudentBadge {
  code: StudentBadgeCode;
  unlockedAt: string | null;
}

export interface StudentRewardsSummary {
  stars: number;
  starsBreakdown: {
    articles: number;
    storytimeParts: number;
    liveSessions: number;
    voiceSessions: number;
  };
  weekStreak: number;
  weeklyActivity: StudentWeeklyActivityDay[];
  badges: StudentBadge[];
}

export interface StudentLearningHome {
  generatedAt: string;
  activeEnrollments: number;
  selectedClassId: string | null;
  selectedCycleId: string | null;
  primaryClass: LearningHomeClassSummary | null;
  classes: LearningHomeClassSummary[];
  pendingPayments: LearningHomePendingPayment[];
  adventurePath: AdventurePath;
  voice: StudentVoiceSummary;
  rewards: StudentRewardsSummary;
  unreadMessages: number;
  todayHistory: Array<Record<string, unknown>>;
}

export interface StudentLearningHomeParams {
  classId?: string;
  cycleId?: string;
  historyFrom?: string;
  historyTo?: string;
}
