import { describe, expect, it } from "vitest";
import { buildLineInviteMessage } from "./lineInvite";

describe("buildLineInviteMessage", () => {
  it("formats baht price from integer satang and includes the referral URL", () => {
    const msg = buildLineInviteMessage({
      className: "Origins A1 รอบเย็น",
      bookTitle: "Origins A1 Book 1",
      schedule: "จ/พ/ศ 18:00-20:00",
      priceSatang: 300000,
      referralLink: "https://liff.line.me/123/enroll?classId=c1",
    });
    expect(msg).toContain("Origins A1 รอบเย็น");
    expect(msg).toContain("Origins A1 Book 1");
    expect(msg).toContain("฿3,000");
    expect(msg).toContain("https://liff.line.me/123/enroll?classId=c1");
  });

  it("shows free coupon copy when a teaching coupon is applied", () => {
    const msg = buildLineInviteMessage({
      className: "Storytime Trial",
      bookTitle: "Storytime L2 U1",
      schedule: "จ–ศ 18:00-18:30",
      priceSatang: 0,
      isFreeCoupon: true,
    });
    expect(msg).toContain("ฟรี");
    expect(msg).not.toContain("฿");
  });
});
