/**
 * Pure routing/labeling helpers for enrollment & payment success screens.
 * Zero "@/" imports so root vitest can load them cleanly.
 */

const STORYTIME_BOOK_CODE = "Storytime Level 2 Unit 1";

export function isStorytimeLabel(value: string | null | undefined): boolean {
  if (!value) return false;
  return value === STORYTIME_BOOK_CODE || /\bstorytime\b/i.test(value);
}

export interface EnrollmentSuccessAction {
  href: string;
  label: string;
  isStorytime: boolean;
}

/**
 * Guides learners straight from checkout/free-demo success into Lesson 1
 * (RA live classroom lobby) or Storytime Week 1 activities, matching
 * docs/design/v2-reedy-universe/flows.md §3.1.
 */
export function buildEnrollmentSuccessAction({
  classId,
  cycleId,
  bookLabel,
  classTitle,
}: {
  classId: string | null | undefined;
  cycleId?: string | null;
  bookLabel?: string | null;
  classTitle?: string | null;
}): EnrollmentSuccessAction | null {
  if (!classId) return null;
  const encodedClassId = encodeURIComponent(classId);
  if (isStorytimeLabel(bookLabel) || isStorytimeLabel(classTitle)) {
    const query = cycleId ? `?cycleId=${encodeURIComponent(cycleId)}` : "";
    return {
      href: `/classes/${encodedClassId}${query}#storytime-activities`,
      label: "เริ่มฟังนิทานสัปดาห์ที่ 1",
      isStorytime: true,
    };
  }
  return {
    href: `/lesson/${encodedClassId}`,
    label: "เริ่มบทเรียนแรก",
    isStorytime: false,
  };
}
