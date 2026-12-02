import { STORYTIME_UNIT } from "@tutor-advantage/shared-config";
import { isMeetingDate, isMeetingTime, listScheduledOccurrences } from "./attendance";
import { addDays, bangkokDateKey } from "./bangkokTime";

type BookCalendar = {
  base: boolean;
  openedAt: Date;
  closedAt: Date | null;
  startsAt: Date | null;
  endsAt: Date | null;
  scheduleData: unknown;
};

/** Week 1 begins on the book's first teaching date in Bangkok. Old book cycles
 * stop advancing at closure. Opening a book for sale alone is not a teaching date. */
export function scheduledStorytimeWeek(calendar: BookCalendar, today: Date): number | null {
  const { base, openedAt, closedAt, startsAt, endsAt, scheduleData } = calendar;
  const opened = base ? "" : bangkokDateKey(openedAt);
  const last = [endsAt, closedAt].filter((date): date is Date => !!date).map(bangkokDateKey).sort()[0];
  const classStart = startsAt ? bangkokDateKey(startsAt) : "";
  const eligible = (date: string) => date >= opened && (!last || date <= last);
  const classAnchor = classStart && eligible(classStart) ? classStart : "";
  const from = classAnchor || opened;

  // Weekly legacy schedules repeat within seven days of the start. Explicit
  // dated schedules can have a longer break before a new book's first class.
  const dated = Array.isArray(scheduleData) ? scheduleData
    .filter(slot => slot && isMeetingDate(slot.date) && isMeetingTime(slot.start ?? slot.startTime))
    .map(slot => slot.date as string)
    .filter(date => eligible(date) && date >= from)
    .sort()[0] : undefined;
  const firstWeek = from ? listScheduledOccurrences(scheduleData, startsAt, endsAt,
    { from, to: addDays(from, 6) }).find(slot => eligible(slot.date)) : undefined;
  const anchor = firstWeek?.date ?? dated ?? classAnchor;
  if (!anchor) return null;

  const day = bangkokDateKey(today);
  const asOf = last && last < day ? last : day;
  const elapsedWeeks = Math.floor((Date.parse(asOf) - Date.parse(anchor)) / (7 * 86400000));
  return Math.max(STORYTIME_UNIT.firstWeek, Math.min(STORYTIME_UNIT.lastWeek, elapsedWeeks + 1));
}
