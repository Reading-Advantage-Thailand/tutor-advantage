import { describe, expect, it } from "vitest";
import { scheduledStorytimeWeek } from "./storytimeWeek";

const instant = (day: string) => new Date(day + "T00:00:00+07:00");
const slot = (date: string) => ({ date, start: "16:00", end: "16:30" });
const calendar = {
  base: true, openedAt: instant("2026-11-01"), closedAt: null,
  startsAt: null, endsAt: null,
  scheduleData: [slot("2026-12-02"), slot("2026-11-30")],
};

describe("Storytime book week", () => {
  it("starts at the first class day, not the enrolment opening, and rolls over at Bangkok midnight", () => {
    expect(scheduledStorytimeWeek(calendar, instant("2026-11-05"))).toBe(1);
    expect(scheduledStorytimeWeek(calendar, new Date("2026-12-06T16:59:59Z"))).toBe(1);
    expect(scheduledStorytimeWeek(calendar, new Date("2026-12-06T17:00:00Z"))).toBe(2);
    expect(scheduledStorytimeWeek(calendar, instant("2027-04-01"))).toBe(8);
  });

  it("ignores previous books' dates, including when the new book was opened well in advance", () => {
    const newBook = { ...calendar, base: false, openedAt: instant("2026-11-10"),
      startsAt: instant("2026-10-01"), scheduleData: [slot("2026-10-01"), ...calendar.scheduleData] };
    expect(scheduledStorytimeWeek(newBook, instant("2026-12-07"))).toBe(2);
    expect(scheduledStorytimeWeek({ ...newBook, scheduleData: [slot("2026-10-01")] }, instant("2026-12-07"))).toBeNull();
  });

  it("uses the first meeting in a legacy recurring timetable and stops at cycle closure", () => {
    const recurring = { ...calendar, startsAt: instant("2026-11-28"), scheduleData: [{ day: "MON", startTime: "15:00" }],
      closedAt: instant("2026-12-08") };
    expect(scheduledStorytimeWeek(recurring, instant("2026-12-06"))).toBe(1);
    expect(scheduledStorytimeWeek(recurring, instant("2026-12-30"))).toBe(2);
  });

  it("uses a valid class start without a schedule, and leaves undated cycles for the teaching fallback", () => {
    const undated = { ...calendar, scheduleData: [null, slot("2026-02-31"), { day: "MON", start: "09:00" }] };
    expect(scheduledStorytimeWeek(undated, instant("2026-12-20"))).toBeNull();
    expect(scheduledStorytimeWeek({ ...undated, startsAt: instant("2026-11-30"), scheduleData: null }, instant("2026-12-14"))).toBe(3);
  });
});
