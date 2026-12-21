import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CheckoutStepper } from "./CheckoutStepper";
import { buildEnrollmentSuccessAction, isStorytimeLabel } from "./checkoutHelpers";

describe("CheckoutStepper", () => {
  it("marks step 1 as current on /enroll with both Thai labels", () => {
    const html = renderToStaticMarkup(<CheckoutStepper currentStep={1} />);
    expect(html).toContain('aria-label="ขั้นตอนการสมัครเรียน"');
    expect(html).toContain('aria-current="step"');
    expect(html).toContain("ตรวจสอบคลาส &amp; โค้ดส่วนลด");
    expect(html).toContain("PromptPay QR / บัตร");
    expect(html).toContain("ขั้นตอนปัจจุบัน:");
    expect(html).toContain("ขั้นตอนถัดไป:");
  });

  it("marks step 1 done and step 2 current on /payment with optional sub-step caption", () => {
    const html = renderToStaticMarkup(<CheckoutStepper currentStep={2} subStepLabel="สแกน PromptPay QR" />);
    expect(html).toContain("ผ่านแล้ว:");
    expect(html).toContain("ขั้นตอนปัจจุบัน:");
    expect(html).toContain("สแกน PromptPay QR");
  });

  it("marks both steps done and hides sub-step caption when completed", () => {
    const html = renderToStaticMarkup(
      <CheckoutStepper currentStep={2} completed subStepLabel="ไม่ควรแสดง" />,
    );
    expect(html).not.toContain('aria-current="step"');
    expect(html).not.toContain("ไม่ควรแสดง");
    expect(html.match(/ผ่านแล้ว:/g)).toHaveLength(2);
  });
});

describe("buildEnrollmentSuccessAction", () => {
  it("detects Storytime books by canonical code or label", () => {
    expect(isStorytimeLabel("Storytime Level 2 Unit 1")).toBe(true);
    expect(isStorytimeLabel("Storytime L2 U1")).toBe(true);
    expect(isStorytimeLabel("Primary Origins 3.1")).toBe(false);
    expect(isStorytimeLabel(null)).toBe(false);
  });

  it("routes Storytime classes directly to #storytime-activities preserving cycleId", () => {
    expect(
      buildEnrollmentSuccessAction({
        classId: "cls 1",
        cycleId: "cy/2",
        bookLabel: "Storytime Level 2 Unit 1",
        classTitle: "Kids Reading",
      }),
    ).toEqual({
      href: "/classes/cls%201?cycleId=cy%2F2#storytime-activities",
      label: "เริ่มฟังนิทานสัปดาห์ที่ 1",
      isStorytime: true,
    });
  });

  it("routes regular RA classes to the lesson lobby and handles missing classId", () => {
    expect(
      buildEnrollmentSuccessAction({
        classId: "c1",
        bookLabel: "Primary Origins 1.1",
        classTitle: "Reading A1",
      }),
    ).toEqual({
      href: "/lesson/c1",
      label: "เริ่มบทเรียนแรก",
      isStorytime: false,
    });
    expect(buildEnrollmentSuccessAction({ classId: null })).toBeNull();
  });
});
