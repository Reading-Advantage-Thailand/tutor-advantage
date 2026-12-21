import { describe, expect, it } from "vitest";
import { buildPublicCourseUrl, buildSalesTemplates, computeSeatAvailability, type SalesKitClassInfo } from "./salesKit";

const sampleInfo: SalesKitClassInfo = {
  classId: "cls-123",
  name: "English Reading เสาร์เช้า",
  book: "Reading Advantage 3.1",
  cefr: "A1",
  schedule: "เสาร์ 10:00–12:00",
  price: 3000,
  students: 4,
  maxStudents: 6,
  tutorName: "ครูมิน",
};

describe("salesKit", () => {
  it("builds a clean public course preview URL without trailing slashes", () => {
    expect(buildPublicCourseUrl("cls-123", "https://student-liff.example.app/")).toBe(
      "https://student-liff.example.app/courses/cls-123",
    );
  });

  it("computes seat availability, almost-full scarcity (<=2), and full states", () => {
    expect(computeSeatAvailability(4, 6)).toEqual({
      filled: 4,
      max: 6,
      remaining: 2,
      isAlmostFull: true,
      isFull: false,
    });
    expect(computeSeatAvailability(1, 6)).toEqual({
      filled: 1,
      max: 6,
      remaining: 5,
      isAlmostFull: false,
      isFull: false,
    });
    expect(computeSeatAvailability(6, 6)).toEqual({
      filled: 6,
      max: 6,
      remaining: 0,
      isAlmostFull: false,
      isFull: true,
    });
  });

  it("generates 3 pre-filled Thai templates pointing to the chosen URL", () => {
    const url = "https://student-liff.example.app/courses/cls-123";
    const templates = buildSalesTemplates(sampleInfo, url);
    expect(templates).toHaveLength(3);
    expect(templates.map((t) => t.id)).toEqual(["parent", "short", "urgency"]);
    for (const tpl of templates) {
      expect(tpl.text).toContain(url);
      expect(tpl.text).toContain("฿3,000");
      expect(tpl.text).toContain("2");
    }
    expect(templates[0].text).toContain("ครูมิน");
    expect(templates[1].text).toContain("ว่างอีก 2 ที่นั่ง");
    expect(templates[2].text).toContain("เหลือเพียง 2 ที่นั่งสุดท้าย");
  });
});
