// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import {
  ADMIN_THAI_PHRASES,
  COMMON_THAI_PHRASES,
  NBSP,
  STUDENT_THAI_PHRASES,
  STUDENT_TUTOR_SHARED_PHRASES,
  TUTOR_THAI_PHRASES,
  UI_THAI_PHRASES,
  bilingualCopy,
  createThaiTextFormatter,
  keepThaiWords,
  keepTimesTogether,
  noOrphan,
  thaiCopy,
  thaiLabel,
} from "./thaiText";

afterEach(cleanup);

describe("thaiText helpers", () => {
  it("keeps short trailing words attached with NBSP in noOrphan()", () => {
    expect(noOrphan("เรียนภาษาอังกฤษ นะ")).toBe(`เรียนภาษาอังกฤษ${NBSP}นะ`);
    expect(noOrphan("คำยาวเกินกำหนด ทดสอบ")).toBe("คำยาวเกินกำหนด ทดสอบ");
    expect(noOrphan(null)).toBe("");
  });

  it("keeps time ranges and Thai time suffix on one line", () => {
    expect(keepTimesTogether("จันทร์ 18:00 - 19:30 น.")).toBe(
      `จันทร์ 18:00${NBSP}-${NBSP}19:30${NBSP}น.`,
    );
  });

  it("wraps protected Thai compounds inside whitespace-nowrap spans", () => {
    const { container } = render(<p>{keepThaiWords("แจ้งผู้ปกครองให้ชำระเงินภายใน 7 วันทำการ")}</p>);
    const nowrap = Array.from(container.querySelectorAll(".whitespace-nowrap")).map((el) => el.textContent);
    expect(nowrap).toContain("ผู้ปกครอง");
    expect(nowrap).toContain("ชำระเงิน");
    expect(nowrap).toContain("7 วันทำการ");
  });

  it("preserves exact accessible text in thaiLabel() without inserting NBSP", () => {
    const raw = "เข้าสู่ระบบ LINE นะ";
    const { container } = render(<span>{thaiLabel(raw)}</span>);
    expect(container.textContent).toBe(raw);
    expect(container.textContent).not.toContain(NBSP);
  });

  it("glues repeat mark ๆ in thaiCopy()", () => {
    const { container } = render(<p>{thaiCopy("เก่งมาก ๆ เลย")}</p>);
    expect(container.textContent).toContain(`มาก${NBSP}ๆ`);
  });

  it("splits bilingual copy into independent language blocks", () => {
    const { container } = render(<p>{bilingualCopy("ฟังนิทาน · Read Along")}</p>);
    const blocks = container.querySelectorAll(".inline-block");
    expect(blocks.length).toBe(2);
    expect(blocks[0].textContent).toBe("ฟังนิทาน");
    expect(blocks[1].textContent).toBe("· Read Along");
  });

  it("creates isolated formatters with createThaiTextFormatter() and handles empty phrase lists", () => {
    const custom = createThaiTextFormatter(["ผู้ปกครอง", "คำเฉพาะ", "คำเฉพาะ"]);
    const { container } = render(<p>{custom.keepThaiWords("แจ้งคำเฉพาะให้ผู้ปกครอง")}</p>);
    const nowrap = Array.from(container.querySelectorAll(".whitespace-nowrap")).map((el) => el.textContent);
    expect(nowrap).toEqual(["คำเฉพาะ", "ผู้ปกครอง"]);

    const empty = createThaiTextFormatter([]);
    expect(empty.keepThaiWords("ข้อความปกติ")).toBe("ข้อความปกติ");
    expect(empty.thaiCopy("เรียนภาษาอังกฤษ นะ")).toBe(`เรียนภาษาอังกฤษ${NBSP}นะ`);
    expect(empty.thaiLabel("เรียนภาษาอังกฤษ นะ")).toBe("เรียนภาษาอังกฤษ นะ");
  });

  it("preserves domain-specific dictionary isolation across student, tutor, admin, and UI sets", () => {
    expect(COMMON_THAI_PHRASES).toContain("ของตัวเอง");
    expect(STUDENT_TUTOR_SHARED_PHRASES).toContain("แชทกลุ่ม");
    expect(STUDENT_THAI_PHRASES).not.toContain("ของคลาส");
    expect(TUTOR_THAI_PHRASES).toContain("ของคลาส");
    expect(STUDENT_THAI_PHRASES).not.toContain("หมดเวลา");
    expect(ADMIN_THAI_PHRASES).toContain("หมดเวลา");
    expect(UI_THAI_PHRASES).toContain("ของตัวเอง");
    expect(UI_THAI_PHRASES).toContain("Storytime Advantage");
    expect(UI_THAI_PHRASES).toContain("ฟังนิทาน");

    // Verify student and tutor formatters diverge cleanly on domain-specific phrases.
    const student = createThaiTextFormatter(STUDENT_THAI_PHRASES);
    const tutor = createThaiTextFormatter(TUTOR_THAI_PHRASES);
    const sRes = render(<p>{student.keepThaiWords("แชทกลุ่มของคลาส")}</p>);
    expect(
      Array.from(sRes.container.querySelectorAll(".whitespace-nowrap")).map((el) => el.textContent),
    ).toEqual(["แชทกลุ่ม"]);
    cleanup();

    const tRes = render(<p>{tutor.keepThaiWords("แชทกลุ่มของคลาส")}</p>);
    expect(
      Array.from(tRes.container.querySelectorAll(".whitespace-nowrap")).map((el) => el.textContent),
    ).toEqual(["แชทกลุ่ม", "ของคลาส"]);
  });
});
