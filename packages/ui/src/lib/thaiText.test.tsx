// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import {
  NBSP,
  bilingualCopy,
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
});
