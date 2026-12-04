import { loadWeek } from "./content";
import { isWeekReady } from "./readiness";
import type { TutorAccess } from "./tutor-access";

/** Loads only released content belonging to the current Tutor unit and week grant. */
export async function tutorWeek(access: TutorAccess, week: number) {
  if (!access.weeks.includes(week)) return null;
  const result = await loadWeek(access.level, week);
  if (result.kind !== "ok") return null;
  const data = result.week;
  return data.meta.level === access.level && data.meta.unit === access.unit &&
    data.meta.week === week && isWeekReady(data) ? data : null;
}
