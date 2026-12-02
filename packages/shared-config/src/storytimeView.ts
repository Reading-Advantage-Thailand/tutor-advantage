export type StorytimePart = "book" | "decodable" | "song";

export type StorytimeWeek = {
  week: number;
  title: string;
  kind: "teach" | "review";
  launchable: boolean;
  taughtDays: number[];
  completedParts: StorytimePart[];
  reviewWeeks: number[];
};

export type StorytimeOutline = {
  classId: string;
  cycleId: string;
  role: "student" | "tutor";
  /** Class calendar week, or the last week the tutor taught when dates are unavailable. */
  currentWeek?: number | null;
  weeks: StorytimeWeek[];
  learners?: Array<{
    userId: string;
    displayName: string;
    weeks: Array<{ week: number; completedParts: StorytimePart[] }>;
  }>;
};

export const storytimeParts: Record<StorytimePart, string> = {
  book: "ฟังนิทาน", decodable: "ฝึกผสมเสียง", song: "ร้องเพลง",
};
