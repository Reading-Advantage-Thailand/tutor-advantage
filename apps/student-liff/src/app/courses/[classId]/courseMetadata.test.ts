import { describe, expect, it } from "vitest";
import { buildCourseMetadata } from "./courseMetadata";
import type { PublicCourse } from "../../../lib/publicCourses";

const sampleCourse: PublicCourse = {
  id: "cls-1",
  name: "English Reading เสาร์เช้า",
  bookId: "book-1",
  bookCode: "RA-3.1",
  book: "Reading Advantage 3.1",
  program: "Reading Advantage",
  cefr: "A1",
  articleCount: 14,
  lessonTitles: [],
  tutor: "ครูมิน",
  packagePriceSatang: 300000,
  currency: "THB",
  schedule: "เสาร์ 10:00–12:00",
  startsAt: null,
  endsAt: null,
  full: false,
};

describe("buildCourseMetadata", () => {
  it("builds rich Thai OpenGraph and Twitter metadata for an open course", () => {
    const meta = buildCourseMetadata(sampleCourse);
    expect(meta.title).toBe("English Reading เสาร์เช้า — Reading Advantage 3.1 | Tutor Advantage");
    expect(meta.description).toContain("Reading Advantage (A1)");
    expect(meta.description).toContain("สอนโดย ครูมิน");
    expect(meta.description).toContain("เสาร์ 10:00–12:00");
    expect(meta.description).toContain("฿3,000");
    expect(meta.openGraph?.title).toBe(meta.title);
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", title: meta.title });
  });

  it("marks full classes clearly instead of advertising open seats", () => {
    const meta = buildCourseMetadata({ ...sampleCourse, full: true });
    expect(meta.description).toContain("ที่นั่งเต็มแล้ว");
    expect(meta.description).not.toContain("เปิดรับสมัครผ่าน LINE");
  });

  it("falls back cleanly when course data is unavailable", () => {
    const meta = buildCourseMetadata(null);
    expect(meta.title).toContain("Tutor Advantage");
    expect(meta.openGraph?.siteName).toBe("Tutor Advantage");
  });
});
