/**
 * Shared TypeScript contracts mirroring GET /v1/tutor/cockpit
 * in packages/contracts/openapi/learning.v1.yaml.
 */

export interface TutorCockpitStorytimeProgress {
  cycleId: string;
  currentWeek: number | null;
  taughtDaysCount: number;
  totalDailyPlans: 40;
  lastTaughtAt: string | null;
}

export interface TutorCockpitClass {
  id: string;
  classId: string;
  name: string;
  book: string;
  bookTitle: string;
  bookId: string;
  bookCode: string | null;
  cefrLevel: string | null;
  status: string;
  students: number;
  enrolledCount: number;
  capacity: number;
  maxStudents: number;
  /** Integer amount in Satang (THB * 100). */
  packagePriceSatang: number;
  nextSession: string;
  scheduleData: unknown[] | Record<string, unknown> | null;
  startsAt: string | null;
  endsAt: string | null;
  isDemo: boolean;
  expiresAt: string | null;
  referralToken: string | null;
  setupRequired: boolean;
  isLive: boolean;
  isStorytime: boolean;
  storytime: TutorCockpitStorytimeProgress | null;
}

export interface TutorClassNeedingSetup {
  classId: string;
  title: string;
  bookTitle: string | null;
  activeStudents: number;
  setupRequiredAt: string;
}

export interface TutorCockpitSummary {
  openClasses: number;
  totalStudents: number;
  openSeats: number;
  classesThisWeek: number;
  unreadMessages: number;
}

export interface TutorCockpitStorytimeTotals {
  activeClasses: number;
  totalTaughtDays: number;
  totalPossibleDays: number;
}

export interface TutorCockpit {
  generatedAt: string;
  summary: TutorCockpitSummary;
  classes: TutorCockpitClass[];
  classesNeedingSetup: TutorClassNeedingSetup[];
  storytimeTotals: TutorCockpitStorytimeTotals;
}
