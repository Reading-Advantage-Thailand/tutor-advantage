// Bangkok wall-clock helpers shared by reminders and attendance. No I/O.

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000; // Thailand has no DST
const DAY_MS = 24 * 60 * 60 * 1000;

/** yyyy-MM-dd of the Bangkok calendar day that contains `instant`. */
export function bangkokDateKey(instant: Date): string {
  return new Date(instant.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/** The instant of a Bangkok date + HH:mm, or null for an impossible date. */
export function bangkokInstant(date: string, time: string): Date | null {
  const instant = new Date(`${date}T${time}:00+07:00`);
  if (Number.isNaN(instant.getTime())) return null;
  // Reject impossible dates such as 2026-02-31, which Date rolls over.
  return bangkokDateKey(instant) === date ? instant : null;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Monday .. 6 = Sunday for the Bangkok calendar day containing `instant`. */
export function bangkokWeekdayIndex(instant: Date): number {
  const dateKey = bangkokDateKey(instant);
  const utcDay = new Date(`${dateKey}T00:00:00Z`).getUTCDay(); // 0 = Sun, 1 = Mon .. 6 = Sat
  return (utcDay + 6) % 7;
}

/** yyyy-MM-dd of Monday for the Bangkok week containing `instant`. */
export function bangkokWeekStartKey(instant: Date): string {
  return addDays(bangkokDateKey(instant), -bangkokWeekdayIndex(instant));
}

export interface WeeklyPracticeGrid {
  weekDays: boolean[];
  todayIndex: number;
  activeDaysThisWeek: number;
  practicedToday: boolean;
}

/**
 * Builds a Monday–Sunday practice grid in Bangkok time from persisted timestamps.
 * Never punishes missed days; counts distinct calendar days active in the current week.
 */
export function buildWeeklyPracticeGrid(activityDates: Date[], now = new Date()): WeeklyPracticeGrid {
  const todayKey = bangkokDateKey(now);
  const todayIndex = bangkokWeekdayIndex(now);
  const mondayKey = addDays(todayKey, -todayIndex);
  const weekKeys = Array.from({ length: 7 }, (_, i) => addDays(mondayKey, i));
  const activeKeySet = new Set(
    activityDates
      .filter((d) => !Number.isNaN(d.getTime()))
      .map((d) => bangkokDateKey(d)),
  );
  const weekDays = weekKeys.map((key) => activeKeySet.has(key));
  const activeDaysThisWeek = weekDays.filter(Boolean).length;
  return {
    weekDays,
    todayIndex,
    activeDaysThisWeek,
    practicedToday: activeKeySet.has(todayKey),
  };
}
